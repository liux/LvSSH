const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const path = require('path');
const { SSHService } = require('./ssh-service');
const { Store } = require('./store');
const { v4: uuidv4 } = require('uuid');

const isDev = process.env.NODE_ENV === 'development';

let mainWindow;
const sshServices = new Map();    // sessionId -> SSHService
const activeTransfers = new Map(); // transferId -> { cancel, pause, resume }
const store = new Store();

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'My SSH Tool',
    icon: path.join(__dirname, '..', 'resources', 'icon.ico'),
    frame: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '..', 'dist', 'renderer', 'index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // Notify renderer when maximize state changes
  mainWindow.on('maximize', () => mainWindow?.webContents.send('window:maximized', true));
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('window:maximized', false));
}

/* ── Window Controls ── */
ipcMain.on('window:minimize', () => mainWindow?.minimize());
ipcMain.on('window:maximize', () => {
  if (mainWindow?.isMaximized()) {
    mainWindow.unmaximize();
  } else {
    mainWindow?.maximize();
  }
});
ipcMain.on('window:close', () => mainWindow?.close());

/* ── IPC Handlers ── */

// Session management
ipcMain.handle('session:list', async () => {
  return store.getSessions();
});

ipcMain.handle('session:save', async (_event, session) => {
  if (!session.id) session.id = uuidv4();
  session.updatedAt = new Date().toISOString();
  store.saveSession(session);
  return session;
});

ipcMain.handle('session:delete', async (_event, id) => {
  store.deleteSession(id);
  return true;
});

// SSH connect
ipcMain.handle('ssh:connect', async (_event, { sessionId, config }) => {
  if (sshServices.has(sessionId)) {
    await sshServices.get(sessionId).disconnect();
    sshServices.delete(sessionId);
  }

  const service = new SSHService();
  sshServices.set(sessionId, service);

  service.on('data', (data) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ssh:data', sessionId, data);
    }
  });

  service.on('error', (err) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ssh:error', sessionId, err.message);
    }
  });

  service.on('close', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ssh:closed', sessionId);
    }
    sshServices.delete(sessionId);
  });

  try {
    await service.connect(config);
    return { success: true };
  } catch (err) {
    sshServices.delete(sessionId);
    throw err;
  }
});

// SSH write (terminal input)
ipcMain.on('ssh:write', (_event, sessionId, data) => {
  const service = sshServices.get(sessionId);
  if (service) service.write(data);
});

// SSH shell spawn
ipcMain.handle('ssh:shell', async (_event, sessionId, cols, rows) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  await service.spawnShell(cols || 80, rows || 24);
  return true;
});

// SSH resize
ipcMain.on('ssh:resize', (_event, sessionId, cols, rows) => {
  const service = sshServices.get(sessionId);
  if (service) service.resize(cols, rows);
});

// SSH disconnect
ipcMain.handle('ssh:disconnect', async (_event, sessionId) => {
  const service = sshServices.get(sessionId);
  if (service) await service.disconnect();
  sshServices.delete(sessionId);
  return true;
});

/* ── SFTP ── */

ipcMain.handle('sftp:list', async (_event, sessionId, remotePath) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  return service.sftpList(remotePath || '/');
});

ipcMain.handle('sftp:download', async (event, sessionId, remotePath, transferId) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  const result = await dialog.showSaveDialog(mainWindow, {
    defaultPath: path.basename(remotePath),
  });
  if (result.canceled) return { canceled: true };

  const ctrl = await service.sftpDownload(remotePath, result.filePath, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      event.sender.send('sftp:download-progress', {
        transferId: transferId || '',
        sessionId,
        remotePath,
        localPath: result.filePath,
        ...progress,
      });
    }
  });

  if (transferId) activeTransfers.set(transferId, ctrl);
  await ctrl.promise;
  if (transferId) activeTransfers.delete(transferId);

  if (ctrl.cancelled) return { canceled: true };
  return { canceled: false, localPath: result.filePath };
});

ipcMain.handle('sftp:upload', async (event, sessionId, remoteDir, transferId) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile'],
  });
  if (result.canceled) return { canceled: true };
  const localPath = result.filePaths[0];
  const remotePath = remoteDir + '/' + path.basename(localPath);

  const ctrl = await service.sftpUpload(localPath, remotePath, (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      event.sender.send('sftp:download-progress', {
        transferId: transferId || '',
        sessionId,
        remotePath,
        localPath,
        ...progress,
      });
    }
  });

  if (transferId) activeTransfers.set(transferId, ctrl);
  await ctrl.promise;
  if (transferId) activeTransfers.delete(transferId);

  if (ctrl.cancelled) return { canceled: true };
  return { canceled: false, remotePath };
});

ipcMain.handle('sftp:mkdir', async (_event, sessionId, remotePath) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  await service.sftpMkdir(remotePath);
  return true;
});

ipcMain.handle('sftp:delete', async (_event, sessionId, remotePath, isDir) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  if (isDir) {
    await service.sftpRmdirRecursive(remotePath);
  } else {
    await service.sftpDelete(remotePath);
  }
  return true;
});

ipcMain.handle('sftp:readFile', async (_event, sessionId, remotePath) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  return service.sftpReadFile(remotePath);
});

ipcMain.handle('sftp:writeFile', async (_event, sessionId, remotePath, content) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  await service.sftpWriteFile(remotePath, content);
  return true;
});

ipcMain.handle('sftp:rename', async (_event, sessionId, oldPath, newPath) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  await service.sftpRename(oldPath, newPath);
  return true;
});

ipcMain.handle('sftp:chmod', async (_event, sessionId, remotePath, mode) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  await service.sftpChmod(remotePath, mode);
  return true;
});

/* ── Transfer control ── */

ipcMain.on('sftp:transfer-cancel', (_event, transferId) => {
  const ctrl = activeTransfers.get(transferId);
  if (ctrl) ctrl.cancel();
});

ipcMain.on('sftp:transfer-pause', (_event, transferId) => {
  const ctrl = activeTransfers.get(transferId);
  if (ctrl) ctrl.pause();
});

ipcMain.on('sftp:transfer-resume', (_event, transferId) => {
  const ctrl = activeTransfers.get(transferId);
  if (ctrl) ctrl.resume();
});

ipcMain.handle('shell:openFolder', async (_event, filePath) => {
  shell.showItemInFolder(filePath);
});

/* ── Command Execution ── */

ipcMain.handle('ssh:exec', async (_event, sessionId, command) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  return service.execCommand(command);
});

/* ── Port Forwarding ── */

ipcMain.handle('forward:start', async (_event, sessionId, forwardConfig) => {
  const service = sshServices.get(sessionId);
  if (!service) throw new Error('No session');
  return service.startForward(forwardConfig);
});

ipcMain.handle('forward:stop', async (_event, sessionId, forwardId) => {
  const service = sshServices.get(sessionId);
  if (!service) return false;
  service.stopForward(forwardId);
  return true;
});

/* ── Key Generation ── */

const { generateKeyPairSync } = require('crypto');
ipcMain.handle('key:generate', async (_event, { type, passphrase, comment }) => {
  return new Promise((resolve, reject) => {
    const result = dialog.showSaveDialogSync(mainWindow, {
      defaultPath: type === 'rsa' ? 'id_rsa' : 'id_ed25519',
      filters: [{ name: 'Private Key', extensions: [''] }],
    });
    if (!result) return resolve({ canceled: true });

    try {
      const { publicKey, privateKey } = generateKeyPairSync(type === 'rsa' ? 'rsa' : 'ed25519', {
        modulusLength: type === 'rsa' ? 4096 : undefined,
        publicKeyEncoding: { type: 'spki', format: 'pem' },
        privateKeyEncoding: {
          type: 'pkcs8',
          format: 'pem',
          cipher: passphrase ? 'aes-256-cbc' : undefined,
          passphrase: passphrase || undefined,
        },
      });
      const fs = require('fs');
      const privPath = result;
      const pubPath = result + '.pub';
      fs.writeFileSync(privPath, privateKey, { mode: 0o600 });
      fs.writeFileSync(pubPath, (comment ? comment + ' ' : '') + publicKey);
      resolve({ canceled: false, privateKeyPath: privPath, publicKeyPath: pubPath });
    } catch (err) {
      reject(err);
    }
  });
});

/* ── App menu ── */

const menuTemplate = [
  {
    label: '连接',
    submenu: [
      { label: '新建连接', accelerator: 'CmdOrCtrl+N', click: () => { mainWindow?.webContents.send('menu:new-connection'); } },
      { label: '断开当前', accelerator: 'CmdOrCtrl+D', click: () => { mainWindow?.webContents.send('menu:disconnect'); } },
      { type: 'separator' },
      { label: '退出', accelerator: 'CmdOrCtrl+Q', role: 'quit' },
    ],
  },
  {
    label: 'Tab',
    submenu: [
      { label: '关闭 Tab', accelerator: 'CmdOrCtrl+W', click: () => { mainWindow?.webContents.send('menu:close-tab'); } },
      { label: '下一个 Tab', accelerator: 'CmdOrCtrl+Tab', click: () => { mainWindow?.webContents.send('menu:next-tab'); } },
      { label: '上一个 Tab', accelerator: 'CmdOrCtrl+Shift+Tab', click: () => { mainWindow?.webContents.send('menu:prev-tab'); } },
    ],
  },
  {
    label: '工具',
    submenu: [
      { label: '密钥管理', click: () => { mainWindow?.webContents.send('menu:key-manager'); } },
      { type: 'separator' },
      { label: '开发者工具', accelerator: 'F12', click: () => { mainWindow?.webContents.toggleDevTools(); } },
    ],
  },
  {
    label: '帮助',
    submenu: [
      { label: '关于 LvSSH', click: () => { mainWindow?.webContents.send('menu:about'); } },
    ],
  },
];

Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));

/* ── App lifecycle ── */

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  for (const [, service] of sshServices) {
    service.disconnect().catch(() => {});
  }
  sshServices.clear();
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});