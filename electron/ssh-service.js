const { Client } = require('ssh2');
const EventEmitter = require('events');

class SSHService extends EventEmitter {
  constructor() {
    super();
    this.client = new Client();
    this.stream = null;
    this.sftpClient = null;
    this.forwardServers = new Map();
  }

  connect(config) {
    return new Promise((resolve, reject) => {
      const connectConfig = {
        host: config.host,
        port: config.port || 22,
        username: config.username,
        readyTimeout: 10000,
      };

      if (config.password) connectConfig.password = config.password;
      if (config.privateKey) connectConfig.privateKey = config.privateKey;
      if (config.passphrase) connectConfig.passphrase = config.passphrase;

      this.client.on('ready', () => {
        resolve();
      });

      this.client.on('error', (err) => {
        this.emit('error', err);
        reject(err);
      });

      this.client.on('close', () => {
        this.stream = null;
        this.sftpClient = null;
        this.emit('close');
      });

      this.client.connect(connectConfig);
    });
  }

  spawnShell(cols, rows) {
    return new Promise((resolve, reject) => {
      this.client.shell({ term: 'xterm-256color', cols, rows }, (err, stream) => {
        if (err) return reject(err);

        this.stream = stream;

        stream.on('data', (data) => {
          this.emit('data', data);
        });

        stream.on('close', () => {
          this.stream = null;
        });

        stream.stderr.on('data', (data) => {
          this.emit('data', data);
        });

        resolve();
      });
    });
  }

  write(data) {
    if (this.stream && this.stream.writable) {
      this.stream.write(data);
    }
  }

  resize(cols, rows) {
    if (this.stream && this.stream.writable) {
      this.stream.setWindow(rows, cols, 0, 0);
    }
  }

  disconnect() {
    return new Promise((resolve) => {
      for (const [id, server] of this.forwardServers) {
        try { server.close(); } catch {}
      }
      this.forwardServers.clear();

      if (this.sftpClient) {
        try { this.sftpClient.end(); } catch {}
        this.sftpClient = null;
      }

      if (this.client) {
        this.client.end();
        this.client.once('close', resolve);
        setTimeout(resolve, 3000);
      } else {
        resolve();
      }
    });
  }

  /* ── SFTP ── */

  _ensureSFTP() {
    return new Promise((resolve, reject) => {
      if (this.sftpClient) return resolve(this.sftpClient);
      this.client.sftp((err, sftp) => {
        if (err) return reject(err);
        this.sftpClient = sftp;
        resolve(sftp);
      });
    });
  }

  async sftpList(remotePath) {
    const sftp = await this._ensureSFTP();
    return new Promise((resolve, reject) => {
      sftp.readdir(remotePath, (err, list) => {
        if (err) return reject(err);
        resolve(list.map(f => ({
          filename: f.filename,
          longname: f.longname,
          attrs: f.attrs,
        })));
      });
    });
  }

  /** Read a remote file into memory (for editing). Limited to 2MB by default. */
  sftpReadFile(remotePath, maxBytes = 2 * 1024 * 1024) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.open(remotePath, 'r', (err, handle) => {
        if (err) return reject(err);
        const chunks = [];
        let total = 0;
        const buf = Buffer.alloc(65536);
        const readNext = () => {
          sftp.read(handle, buf, 0, buf.length, total, (err, bytesRead) => {
            if (err) {
              try { sftp.close(handle, () => {}); } catch {}
              return reject(err);
            }
            if (bytesRead === 0) {
              try { sftp.close(handle, () => {}); } catch {}
              resolve(Buffer.concat(chunks).toString('utf-8'));
              return;
            }
            total += bytesRead;
            if (total > maxBytes) {
              try { sftp.close(handle, () => {}); } catch {}
              return reject(new Error(`File too large (>${maxBytes / 1024 / 1024}MB)`));
            }
            chunks.push(buf.slice(0, bytesRead));
            readNext();
          });
        };
        readNext();
      });
    }));
  }

  /** Write content back to a remote file. */
  sftpWriteFile(remotePath, content) {
    const buf = Buffer.from(content, 'utf-8');
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.open(remotePath, 'w', (err, handle) => {
        if (err) return reject(err);
        sftp.write(handle, buf, 0, buf.length, 0, (err) => {
          try { sftp.close(handle, () => {}); } catch {}
          if (err) return reject(err);
          resolve();
        });
      });
    }));
  }

  /** Rename/move a file or directory on the remote server. */
  sftpRename(oldPath, newPath) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.rename(oldPath, newPath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    }));
  }

  /** Change permissions of a remote file/directory. */
  sftpChmod(remotePath, mode) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.chmod(remotePath, mode, (err) => {
        if (err) return reject(err);
        resolve();
      });
    }));
  }

  async sftpDownload(remotePath, localPath, onProgress) {
    const fs = require('fs');
    const sftp = await this._ensureSFTP();
    const total = await new Promise((resolve, reject) => {
      sftp.stat(remotePath, (err, stats) => { if (err) reject(err); else resolve(stats.size); });
    });

    let resolvePromise, rejectPromise;
    const promise = new Promise((res, rej) => { resolvePromise = res; rejectPromise = rej; });

    const readStream = sftp.createReadStream(remotePath);
    const writeStream = fs.createWriteStream(localPath);

    let transferred = 0;
    let lastTransferred = 0;
    let lastTime = Date.now();
    let cancelled = false;
    let paused = false;
    let finished = false;

    readStream.on('data', (chunk) => {
      transferred += chunk.length;
      if (onProgress && !cancelled) {
        const now = Date.now();
        const dt = (now - lastTime) / 1000;
        const speed = dt > 0 ? (transferred - lastTransferred) / dt : 0;
        lastTransferred = transferred;
        lastTime = now;
        onProgress({ transferred, total, speed });
      }
    });

    readStream.on('error', (err) => {
      if (cancelled || finished) return;
      finished = true;
      rejectPromise(err);
    });

    writeStream.on('error', (err) => {
      if (cancelled || finished) return;
      finished = true;
      rejectPromise(err);
    });

    writeStream.on('finish', () => {
      if (cancelled || finished) return;
      finished = true;
      resolvePromise();
    });

    readStream.pipe(writeStream);

    return {
      promise,
      cancelled: false,
      cancel() {
        if (cancelled || finished) return;
        cancelled = true;
        this.cancelled = true;
        readStream.destroy();
        writeStream.destroy();
        try { fs.unlinkSync(localPath); } catch {}
        finished = true;
        resolvePromise();
      },
      pause() {
        if (!paused && !cancelled && !finished) {
          paused = true;
          readStream.pause();
        }
      },
      resume() {
        if (paused && !cancelled && !finished) {
          paused = false;
          readStream.resume();
          lastTime = Date.now();
          lastTransferred = transferred;
        }
      },
    };
  }

  async sftpUpload(localPath, remotePath, onProgress) {
    const fs = require('fs');
    const sftp = await this._ensureSFTP();
    const total = fs.statSync(localPath).size;

    let resolvePromise, rejectPromise;
    const promise = new Promise((res, rej) => { resolvePromise = res; rejectPromise = rej; });

    const readStream = fs.createReadStream(localPath);
    const writeStream = sftp.createWriteStream(remotePath);

    let transferred = 0;
    let lastTransferred = 0;
    let lastTime = Date.now();
    let cancelled = false;
    let paused = false;
    let finished = false;

    readStream.on('data', (chunk) => {
      transferred += chunk.length;
      if (onProgress && !cancelled) {
        const now = Date.now();
        const dt = (now - lastTime) / 1000;
        const speed = dt > 0 ? (transferred - lastTransferred) / dt : 0;
        lastTransferred = transferred;
        lastTime = now;
        onProgress({ transferred, total, speed });
      }
    });

    readStream.on('error', (err) => {
      if (cancelled || finished) return;
      finished = true;
      rejectPromise(err);
    });

    writeStream.on('error', (err) => {
      if (cancelled || finished) return;
      finished = true;
      rejectPromise(err);
    });

    writeStream.on('finish', () => {
      if (cancelled || finished) return;
      finished = true;
      resolvePromise();
    });

    readStream.pipe(writeStream);

    return {
      promise,
      cancelled: false,
      cancel() {
        if (cancelled || finished) return;
        cancelled = true;
        this.cancelled = true;
        readStream.destroy();
        writeStream.destroy();
        finished = true;
        resolvePromise();
      },
      pause() {
        if (!paused && !cancelled && !finished) {
          paused = true;
          readStream.pause();
        }
      },
      resume() {
        if (paused && !cancelled && !finished) {
          paused = false;
          readStream.resume();
          lastTime = Date.now();
          lastTransferred = transferred;
        }
      },
    };
  }

  sftpMkdir(remotePath) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.mkdir(remotePath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    }));
  }

  sftpDelete(remotePath) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.unlink(remotePath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    }));
  }

  sftpRmdir(remotePath) {
    return this._ensureSFTP().then(sftp => new Promise((resolve, reject) => {
      sftp.rmdir(remotePath, (err) => {
        if (err) return reject(err);
        resolve();
      });
    }));
  }

  /** Recursively delete a directory and all its contents. */
  async sftpRmdirRecursive(remotePath) {
    const sftp = await this._ensureSFTP();
    // List directory contents
    const list = await new Promise((resolve, reject) => {
      sftp.readdir(remotePath, (err, list) => {
        if (err) return reject(err);
        resolve(list);
      });
    });
    // Delete children first
    for (const entry of list) {
      if (entry.filename === '.' || entry.filename === '..') continue;
      const childPath = remotePath.replace(/\/+$/, '') + '/' + entry.filename;
      const isChildDir = (entry.attrs.mode & 0o40000) !== 0
                      || (entry.longname && entry.longname.startsWith('d'));
      if (isChildDir) {
        await this.sftpRmdirRecursive(childPath);
      } else {
        await this.sftpDelete(childPath);
      }
    }
    // Finally delete the empty directory
    await this.sftpRmdir(remotePath);
  }

  /* ── Command Execution (for system monitor) ── */

  /** Run a command on the remote host and return stdout as a string. */
  execCommand(command) {
    return new Promise((resolve, reject) => {
      this.client.exec(command, (err, stream) => {
        if (err) return reject(err);
        let stdout = '';
        let stderr = '';
        stream.on('data', (data) => { stdout += data.toString(); });
        stream.stderr.on('data', (data) => { stderr += data.toString(); });
        stream.on('close', (code) => {
          if (code !== 0 && code !== null) {
            return reject(new Error(`exit ${code}: ${stderr || stdout}`));
          }
          resolve(stdout);
        });
        stream.on('error', reject);
      });
    });
  }

  /* ── Port Forwarding ── */

  startForward(config) {
    const id = require('uuid').v4();
    const net = require('net');

    return new Promise((resolve, reject) => {
      if (config.type === 'local') {
        const server = net.createServer((socket) => {
          this.client.forwardOut(
            config.bindHost || '127.0.0.1',
            config.bindPort,
            config.remoteHost,
            config.remotePort,
            (err, stream) => {
              if (err) {
                socket.end();
                return;
              }
              socket.pipe(stream).pipe(socket);
            }
          );
        });

        server.on('error', reject);
        server.listen(config.bindPort, config.bindHost || '127.0.0.1', () => {
          this.forwardServers.set(id, server);
          resolve({ id, port: config.bindPort });
        });
      } else if (config.type === 'remote') {
        this.client.forwardIn(
          config.bindHost || '0.0.0.0',
          config.bindPort,
          (err) => {
            if (err) return reject(err);
            // Remote forward accept
            const handle = { port: config.bindPort, host: config.bindHost };
            this.forwardServers.set(id, {
              close: () => {
                this.client.unforwardIn(config.bindHost || '0.0.0.0', config.bindPort, () => {});
              }
            });
            resolve({ id, port: config.bindPort });
          }
        );
      } else {
        reject(new Error('Unknown forward type: ' + config.type));
      }
    });
  }

  stopForward(id) {
    const server = this.forwardServers.get(id);
    if (server) {
      try { server.close(); } catch {}
      this.forwardServers.delete(id);
    }
  }
}

module.exports = { SSHService };