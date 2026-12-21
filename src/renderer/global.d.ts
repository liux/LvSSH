export {};

declare global {
  interface Window {
    sshAPI: {
      /* Session management */
      listSessions: () => Promise<SSHConfig[]>;
      saveSession: (session: SSHConfig) => Promise<SSHConfig>;
      deleteSession: (id: string) => Promise<boolean>;

      /* SSH connection */
      connect: (sessionId: string, config: SSHConfig) => Promise<{ success: boolean }>;
      disconnect: (sessionId: string) => Promise<boolean>;
      spawnShell: (sessionId: string, cols: number, rows: number) => Promise<boolean>;
      write: (sessionId: string, data: string) => void;
      resize: (sessionId: string, cols: number, rows: number) => void;

      /* SSH events */
      onData: (callback: (sessionId: string, data: Uint8Array) => void) => () => void;
      onError: (callback: (sessionId: string, message: string) => void) => () => void;
      onClosed: (callback: (sessionId: string) => void) => () => void;

      /* Download/upload progress */
      onDownloadProgress: (callback: (data: TransferProgress) => void) => () => void;

      /* Transfer control */
      cancelTransfer: (transferId: string) => void;
      pauseTransfer: (transferId: string) => void;
      resumeTransfer: (transferId: string) => void;

      /* Open folder */
      openFolder: (filePath: string) => Promise<void>;

      /* Command execution */
      execCommand: (sessionId: string, command: string) => Promise<string>;

      /* SFTP */
      sftpList: (sessionId: string, path: string) => Promise<FileEntry[]>;
      sftpDownload: (sessionId: string, remotePath: string, transferId?: string) => Promise<{ canceled: boolean; localPath?: string }>;
      sftpUpload: (sessionId: string, remoteDir: string, transferId?: string) => Promise<{ canceled: boolean; remotePath?: string }>;
      sftpReadFile: (sessionId: string, remotePath: string) => Promise<string>;
      sftpWriteFile: (sessionId: string, remotePath: string, content: string) => Promise<boolean>;
      sftpRename: (sessionId: string, oldPath: string, newPath: string) => Promise<boolean>;
      sftpChmod: (sessionId: string, remotePath: string, mode: number) => Promise<boolean>;
      sftpMkdir: (sessionId: string, remotePath: string) => Promise<boolean>;
      sftpDelete: (sessionId: string, remotePath: string, isDir: boolean) => Promise<boolean>;

      /* Port forwarding */
      startForward: (sessionId: string, config: ForwardConfig) => Promise<{ id: string; port: number }>;
      stopForward: (sessionId: string, forwardId: string) => Promise<boolean>;

      /* Key generation */
      generateKey: (options: KeyGenOptions) => Promise<KeyGenResult>;

      /* Menu events */
      onMenuEvent: (callback: (action: string) => void) => () => void;

      /* Window controls (frameless) */
      windowMinimize: () => void;
      windowMaximize: () => void;
      windowClose: () => void;
      onWindowMaximized: (callback: (maximized: boolean) => void) => () => void;
    };
  }
}

interface QuickCommand {
  name: string;
  command: string;
}

interface SSHConfig {
  id?: string;
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  name: string;
  group?: string;
  initialDirectory?: string;
  quickCommands?: QuickCommand[];
}

interface FileEntry {
  filename: string;
  longname: string;
  attrs: {
    size: number;
    mode: number;
    uid: number;
    gid: number;
    mtime: number;
  };
}

interface TransferProgress {
  transferId: string;
  sessionId: string;
  remotePath: string;
  localPath: string;
  transferred: number;
  total: number;
  speed: number;
}

interface ForwardConfig {
  type: 'local' | 'remote';
  bindHost: string;
  bindPort: number;
  remoteHost: string;
  remotePort: number;
}

interface KeyGenOptions {
  type: 'rsa' | 'ed25519';
  passphrase?: string;
  comment?: string;
}

interface KeyGenResult {
  canceled: boolean;
  privateKeyPath?: string;
  publicKeyPath?: string;
}

interface SystemInfo {
  os: {
    name: string;
    kernel: string;
    arch: string;
    uptime: string;
  };
  cpu: {
    model: string;
    cores: number;
    usage: number;
    loadAvg: string;
  };
  memory: {
    total: number;    // MB
    used: number;     // MB
    free: number;     // MB
    available: number;// MB
    swapTotal: number;
    swapUsed: number;
    percent: number;
  };
  disk: Array<{
    fs: string;
    size: string;
    used: string;
    avail: string;
    percent: string;
    mount: string;
  }>;
  network: Array<{
    iface: string;
    ip: string;
    rx: string;
    tx: string;
  }>;
  processes: Array<{
    pid: string;
    cpu: string;
    mem: string;
    rss: string;   // human-readable RSS e.g. "128 MB"
    user: string;
    command: string;
  }>;
}