const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('sshAPI', {
  // Session management
  listSessions: () => ipcRenderer.invoke('session:list'),
  saveSession: (session) => ipcRenderer.invoke('session:save', session),
  deleteSession: (id) => ipcRenderer.invoke('session:delete', id),

  // SSH connection
  connect: (sessionId, config) => ipcRenderer.invoke('ssh:connect', { sessionId, config }),
  disconnect: (sessionId) => ipcRenderer.invoke('ssh:disconnect', sessionId),
  spawnShell: (sessionId, cols, rows) => ipcRenderer.invoke('ssh:shell', sessionId, cols, rows),
  write: (sessionId, data) => ipcRenderer.send('ssh:write', sessionId, data),
  resize: (sessionId, cols, rows) => ipcRenderer.send('ssh:resize', sessionId, cols, rows),

  // SSH events (main -> renderer)
  onData: (callback) => {
    const handler = (_event, sessionId, data) => callback(sessionId, data);
    ipcRenderer.on('ssh:data', handler);
    return () => ipcRenderer.removeListener('ssh:data', handler);
  },
  onError: (callback) => {
    const handler = (_event, sessionId, msg) => callback(sessionId, msg);
    ipcRenderer.on('ssh:error', handler);
    return () => ipcRenderer.removeListener('ssh:error', handler);
  },
  onClosed: (callback) => {
    const handler = (_event, sessionId) => callback(sessionId);
    ipcRenderer.on('ssh:closed', handler);
    return () => ipcRenderer.removeListener('ssh:closed', handler);
  },

  // Download/upload progress
  onDownloadProgress: (callback) => {
    const handler = (_event, data) => callback(data);
    ipcRenderer.on('sftp:download-progress', handler);
    return () => ipcRenderer.removeListener('sftp:download-progress', handler);
  },

  // Transfer control
  cancelTransfer: (transferId) => ipcRenderer.send('sftp:transfer-cancel', transferId),
  pauseTransfer: (transferId) => ipcRenderer.send('sftp:transfer-pause', transferId),
  resumeTransfer: (transferId) => ipcRenderer.send('sftp:transfer-resume', transferId),

  // Open folder
  openFolder: (filePath) => ipcRenderer.invoke('shell:openFolder', filePath),

  // SFTP
  sftpList: (sessionId, path) => ipcRenderer.invoke('sftp:list', sessionId, path),
  sftpDownload: (sessionId, remotePath, transferId) => ipcRenderer.invoke('sftp:download', sessionId, remotePath, transferId),
  sftpUpload: (sessionId, remoteDir, transferId) => ipcRenderer.invoke('sftp:upload', sessionId, remoteDir, transferId),
  sftpReadFile: (sessionId, remotePath) => ipcRenderer.invoke('sftp:readFile', sessionId, remotePath),
  sftpWriteFile: (sessionId, remotePath, content) => ipcRenderer.invoke('sftp:writeFile', sessionId, remotePath, content),
  sftpRename: (sessionId, oldPath, newPath) => ipcRenderer.invoke('sftp:rename', sessionId, oldPath, newPath),
  sftpChmod: (sessionId, remotePath, mode) => ipcRenderer.invoke('sftp:chmod', sessionId, remotePath, mode),
  sftpMkdir: (sessionId, remotePath) => ipcRenderer.invoke('sftp:mkdir', sessionId, remotePath),
  sftpDelete: (sessionId, remotePath, isDir) => ipcRenderer.invoke('sftp:delete', sessionId, remotePath, isDir),

  // Port forwarding
  startForward: (sessionId, config) => ipcRenderer.invoke('forward:start', sessionId, config),
  stopForward: (sessionId, forwardId) => ipcRenderer.invoke('forward:stop', sessionId, forwardId),

  // Command execution (for system monitor)
  execCommand: (sessionId, command) => ipcRenderer.invoke('ssh:exec', sessionId, command),

  // Key generation
  generateKey: (options) => ipcRenderer.invoke('key:generate', options),

  // Menu events (main process → renderer)
  onMenuEvent: (callback) => {
    const handler = (_event, action) => callback(action);
    ipcRenderer.on('menu:new-connection', () => handler(null, 'new-connection'));
    ipcRenderer.on('menu:disconnect', () => handler(null, 'disconnect'));
    ipcRenderer.on('menu:close-tab', () => handler(null, 'close-tab'));
    ipcRenderer.on('menu:next-tab', () => handler(null, 'next-tab'));
    ipcRenderer.on('menu:prev-tab', () => handler(null, 'prev-tab'));
    ipcRenderer.on('menu:key-manager', () => handler(null, 'key-manager'));
    ipcRenderer.on('menu:about', () => handler(null, 'about'));
    return () => {
      ipcRenderer.removeAllListeners('menu:new-connection');
      ipcRenderer.removeAllListeners('menu:disconnect');
      ipcRenderer.removeAllListeners('menu:close-tab');
      ipcRenderer.removeAllListeners('menu:next-tab');
      ipcRenderer.removeAllListeners('menu:prev-tab');
      ipcRenderer.removeAllListeners('menu:key-manager');
      ipcRenderer.removeAllListeners('menu:about');
    };
  },

  // Dialog
  showOpenDialog: (options) => ipcRenderer.invoke('dialog:open', options),

  // Window controls (frameless)
  windowMinimize: () => ipcRenderer.send('window:minimize'),
  windowMaximize: () => ipcRenderer.send('window:maximize'),
  windowClose: () => ipcRenderer.send('window:close'),
  onWindowMaximized: (callback) => {
    const handler = (_event, maximized) => callback(maximized);
    ipcRenderer.on('window:maximized', handler);
    return () => ipcRenderer.removeListener('window:maximized', handler);
  },
});