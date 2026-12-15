import React, { createContext, useContext, useState, useCallback, useEffect } from 'react';

export type Lang = 'zh-CN' | 'en';

/* ── Translation map ── */
const dict: Record<Lang, Record<string, string>> = {
  'zh-CN': {
    'app.name': 'LvSSH',
    'app.subtitle': '全功能跨平台 SSH 客户端',
    'app.subtitle.en': 'Full-featured Cross-platform SSH Client',
    'app.empty': '点击 + 新建连接 或双击侧边栏会话开始',

    'titlebar.new': '+ 新建连接',
    'titlebar.keys': '🔑 密钥',
    'titlebar.lang': 'EN',

    'sidebar.sessions': '会话',
    'sidebar.files': '文件',

    'session.search': '搜索会话...',
    'session.empty': '暂无会话 · 点击上方按钮新建',
    'session.group.default': '默认',
    'session.group.prod': '生产环境',
    'session.group.test': '测试环境',
    'session.group.personal': '个人',

    'session.menu.connect': '连接',
    'session.menu.newTerminal': '新建终端',
    'session.menu.disconnect': '断开',
    'session.menu.sftp': '文件管理',
    'session.menu.monitor': '系统监控',
    'session.menu.duplicate': '复制会话',
    'session.menu.edit': '编辑',
    'session.menu.delete': '删除会话',

    'session.duplicate.suffix': '(副本)',

    'connect.title.new': '新建 SSH 连接',
    'connect.title.edit': '编辑 SSH 会话',
    'connect.tab.connect': '连接信息',
    'connect.tab.quick': '快捷命令',

    'connect.host': '主机地址',
    'connect.port': '端口',
    'connect.username': '用户名',
    'connect.auth.password': '密码',
    'connect.auth.key': '密钥',
    'connect.password': '密码',
    'connect.password.hint': '留空则连接时输入',
    'connect.privateKey': '私钥 (PEM 格式)',
    'connect.privateKey.hint': '粘贴私钥内容...',
    'connect.passphrase': '密钥密码 (如有)',
    'connect.name': '会话名称',
    'connect.group': '分组',
    'connect.initialDir': '初始目录 (可选)',
    'connect.initialDir.hint': '如 /var/log，留空则为 home 目录',
    'connect.pastSessions': '历史会话',
    'connect.pastSessions.expand': '展开',
    'connect.pastSessions.collapse': '收起',
    'connect.btn.cancel': '取消',
    'connect.btn.connect': '连接',
    'connect.btn.save': '保存',

    'quick.empty': '暂无快捷命令，下方添加',
    'quick.add': '添加快捷命令',
    'quick.edit': '编辑快捷命令',
    'quick.name.placeholder': '中文名称',
    'quick.cmd.placeholder': 'shell 命令',
    'quick.btn.add': '添加',
    'quick.btn.update': '更新',
    'quick.btn.cancel': '取消',
    'quick.btn.back': '返回连接信息',

    'terminal.disconnected': '未连接 · 双击侧边栏会话或新建连接',
    'terminal.error': '❌ 连接失败',
    'terminal.input.placeholder': '在此粘贴命令 · Enter 发送 · Shift+Enter 换行',
    'terminal.qc.direct': '直接执行',
    'terminal.qc.tooltip': '勾选=点击直接发送到Shell；不勾选=输入到下方命令框编辑',

    'filebrowser.refresh': '刷新',
    'filebrowser.parent': '上级目录',
    'filebrowser.upload': '上传',
    'filebrowser.newdir': '新建目录',
    'filebrowser.monitor': '系统监控',
    'filebrowser.disconnected': '未连接 · 先连接 SSH 会话',

    'file.col.name': '名称',
    'file.col.perms': '权限',
    'file.col.owner': '所有者',
    'file.col.size': '大小',
    'file.col.date': '修改时间',

    'file.menu.edit': '编辑',
    'file.menu.download': '下载',
    'file.menu.rename': '重命名',
    'file.menu.move': '移动',
    'file.menu.copypath': '复制路径',
    'file.menu.chmod': '权限',
    'file.menu.newfile': '新建文件',
    'file.menu.newdir': '新建目录',
    'file.menu.opendir': '打开目录',
    'file.menu.delete': '删除',
    'file.menu.bg.newfile': '新建文件',
    'file.menu.bg.newdir': '新建目录',
    'file.menu.bg.upload': '上传文件',
    'file.menu.bg.copypath': '复制当前路径',
    'file.menu.bg.refresh': '刷新',

    'file.prompt.newfile': '新建文件',
    'file.prompt.newdir': '新建目录',
    'file.prompt.rename': '重命名',
    'file.prompt.move': '移动到',
    'file.prompt.move.hint': '目标目录路径',
    'file.prompt.chmod': '权限 (当前',
    'file.prompt.chmod.hint': '八进制, 如 755',
    'file.prompt.filename': '文件名',
    'file.prompt.dirname': '目录名',
    'file.confirm.delete': '确定删除',
    'file.toast.createFail': '创建失败',
    'file.toast.deleteFail': '删除失败',
    'file.toast.renameFail': '重命名失败',
    'file.toast.moveFail': '移动失败',
    'file.toast.chmodFail': '改权限失败',
    'file.toast.chmodFormat': '权限格式错误，请输入 3 位八进制数字 (如 755, 644)',

    'editor.unsaved': '未保存',
    'editor.save': '保存',
    'editor.line': '行',
    'editor.saved': '已保存',

    'monitor.os': '操作系统',
    'monitor.kernel': '内核',
    'monitor.arch': '架构',
    'monitor.uptime': '运行时间',
    'monitor.cpu': 'CPU',
    'monitor.cpu.model': '型号',
    'monitor.cpu.cores': '核心',
    'monitor.cpu.usage': '使用率',
    'monitor.cpu.load': '负载',
    'monitor.memory': '内存',
    'monitor.memory.total': '总量',
    'monitor.memory.used': '已用',
    'monitor.memory.free': '空闲',
    'monitor.memory.available': '可用',
    'monitor.memory.swap': '交换',
    'monitor.memory.percent': '使用率',
    'monitor.disk': '磁盘',
    'monitor.disk.fs': '文件系统',
    'monitor.disk.size': '大小',
    'monitor.disk.used': '已用',
    'monitor.disk.avail': '可用',
    'monitor.disk.percent': '使用率',
    'monitor.disk.mount': '挂载点',
    'monitor.network': '网络',
    'monitor.network.iface': '网卡',
    'monitor.network.ip': 'IP',
    'monitor.network.rx': '接收',
    'monitor.network.tx': '发送',
    'monitor.processes': '进程',
    'monitor.processes.pid': 'PID',
    'monitor.processes.cpu': 'CPU%',
    'monitor.processes.mem': 'MEM%',
    'monitor.processes.rss': '内存',
    'monitor.processes.user': '用户',
    'monitor.processes.cmd': '命令',
    'monitor.bandwidth': '带宽',
    'monitor.btn.refresh': '刷新',

    'about.title': '关于',
    'about.btn.ok': '确定',
    'about.platform': '平台',
    'about.node': 'Node',

    'forward.local': '本地转发',
    'forward.remote': '远程转发',
    'forward.bindHost': '绑定地址',
    'forward.bindPort': '绑定端口',
    'forward.remoteHost': '远程地址',
    'forward.remotePort': '远程端口',
    'forward.add': '添加转发',
    'forward.stop': '停止',
    'forward.empty': '暂无转发规则',

    'key.title': '密钥管理',
    'key.generate': '生成密钥',
    'key.type': '密钥类型',
    'key.passphrase': '密码短语 (可选)',
    'key.comment': '注释',
    'key.btn.generate': '生成',
    'key.btn.close': '关闭',
    'key.saved': '密钥已保存到',
    'key.public': '公钥',

    'dialog.cancel': '取消',
    'dialog.confirm': '确定',
    'dialog.ok': '确定',
  },
  'en': {
    'app.name': 'LvSSH',
    'app.subtitle': 'Full-featured Cross-platform SSH Client',
    'app.subtitle.en': 'Full-featured Cross-platform SSH Client',
    'app.empty': 'Click + New Connection or double-click a session in sidebar',

    'titlebar.new': '+ New Connection',
    'titlebar.keys': '🔑 Keys',
    'titlebar.lang': '中文',

    'sidebar.sessions': 'Sessions',
    'sidebar.files': 'Files',

    'session.search': 'Search sessions...',
    'session.empty': 'No sessions · Click button above to create',
    'session.group.default': 'Default',
    'session.group.prod': 'Production',
    'session.group.test': 'Testing',
    'session.group.personal': 'Personal',

    'session.menu.connect': 'Connect',
    'session.menu.newTerminal': 'New Terminal',
    'session.menu.disconnect': 'Disconnect',
    'session.menu.sftp': 'File Manager',
    'session.menu.monitor': 'System Monitor',
    'session.menu.duplicate': 'Duplicate',
    'session.menu.edit': 'Edit',
    'session.menu.delete': 'Delete',

    'session.duplicate.suffix': '(Copy)',

    'connect.title.new': 'New SSH Connection',
    'connect.title.edit': 'Edit SSH Session',
    'connect.tab.connect': 'Connection',
    'connect.tab.quick': 'Quick Commands',

    'connect.host': 'Host',
    'connect.port': 'Port',
    'connect.username': 'Username',
    'connect.auth.password': 'Password',
    'connect.auth.key': 'Key',
    'connect.password': 'Password',
    'connect.password.hint': 'Leave blank to enter on connect',
    'connect.privateKey': 'Private Key (PEM)',
    'connect.privateKey.hint': 'Paste private key content...',
    'connect.passphrase': 'Passphrase (if any)',
    'connect.name': 'Session Name',
    'connect.group': 'Group',
    'connect.initialDir': 'Initial Directory (optional)',
    'connect.initialDir.hint': 'e.g. /var/log, defaults to home',
    'connect.pastSessions': 'Recent Sessions',
    'connect.pastSessions.expand': 'Expand',
    'connect.pastSessions.collapse': 'Collapse',
    'connect.btn.cancel': 'Cancel',
    'connect.btn.connect': 'Connect',
    'connect.btn.save': 'Save',

    'quick.empty': 'No quick commands yet, add below',
    'quick.add': 'Add Quick Command',
    'quick.edit': 'Edit Quick Command',
    'quick.name.placeholder': 'Display name',
    'quick.cmd.placeholder': 'shell command',
    'quick.btn.add': 'Add',
    'quick.btn.update': 'Update',
    'quick.btn.cancel': 'Cancel',
    'quick.btn.back': 'Back to Connection',

    'terminal.disconnected': 'Not connected · Double-click a session or create a new connection',
    'terminal.error': '❌ Connection Failed',
    'terminal.input.placeholder': 'Paste command here · Enter to send · Shift+Enter for newline',
    'terminal.qc.direct': 'Direct Exec',
    'terminal.qc.tooltip': 'Checked=click sends directly to Shell; Unchecked=fills command input for editing',

    'filebrowser.refresh': 'Refresh',
    'filebrowser.parent': 'Parent',
    'filebrowser.upload': 'Upload',
    'filebrowser.newdir': 'New Dir',
    'filebrowser.monitor': 'Monitor',
    'filebrowser.disconnected': 'Not connected · Connect an SSH session first',

    'file.col.name': 'Name',
    'file.col.perms': 'Permissions',
    'file.col.owner': 'Owner',
    'file.col.size': 'Size',
    'file.col.date': 'Modified',

    'file.menu.edit': 'Edit',
    'file.menu.download': 'Download',
    'file.menu.rename': 'Rename',
    'file.menu.move': 'Move',
    'file.menu.copypath': 'Copy Path',
    'file.menu.chmod': 'Permissions',
    'file.menu.newfile': 'New File',
    'file.menu.newdir': 'New Folder',
    'file.menu.opendir': 'Open Folder',
    'file.menu.delete': 'Delete',
    'file.menu.bg.newfile': 'New File',
    'file.menu.bg.newdir': 'New Folder',
    'file.menu.bg.upload': 'Upload File',
    'file.menu.bg.copypath': 'Copy Current Path',
    'file.menu.bg.refresh': 'Refresh',

    'file.prompt.newfile': 'New File',
    'file.prompt.newdir': 'New Folder',
    'file.prompt.rename': 'Rename',
    'file.prompt.move': 'Move to',
    'file.prompt.move.hint': 'Target directory path',
    'file.prompt.chmod': 'Permissions (current: ',
    'file.prompt.chmod.hint': 'Octal, e.g. 755',
    'file.prompt.filename': 'File name',
    'file.prompt.dirname': 'Folder name',
    'file.confirm.delete': 'Are you sure you want to delete',
    'file.toast.createFail': 'Create failed',
    'file.toast.deleteFail': 'Delete failed',
    'file.toast.renameFail': 'Rename failed',
    'file.toast.moveFail': 'Move failed',
    'file.toast.chmodFail': 'Chmod failed',
    'file.toast.chmodFormat': 'Invalid permission format, enter 3 octal digits (e.g. 755, 644)',

    'editor.unsaved': 'Unsaved',
    'editor.save': 'Save',
    'editor.line': 'Ln',
    'editor.saved': 'Saved',

    'monitor.os': 'OS',
    'monitor.kernel': 'Kernel',
    'monitor.arch': 'Arch',
    'monitor.uptime': 'Uptime',
    'monitor.cpu': 'CPU',
    'monitor.cpu.model': 'Model',
    'monitor.cpu.cores': 'Cores',
    'monitor.cpu.usage': 'Usage',
    'monitor.cpu.load': 'Load',
    'monitor.memory': 'Memory',
    'monitor.memory.total': 'Total',
    'monitor.memory.used': 'Used',
    'monitor.memory.free': 'Free',
    'monitor.memory.available': 'Available',
    'monitor.memory.swap': 'Swap',
    'monitor.memory.percent': 'Usage',
    'monitor.disk': 'Disk',
    'monitor.disk.fs': 'FS',
    'monitor.disk.size': 'Size',
    'monitor.disk.used': 'Used',
    'monitor.disk.avail': 'Avail',
    'monitor.disk.percent': 'Use%',
    'monitor.disk.mount': 'Mount',
    'monitor.network': 'Network',
    'monitor.network.iface': 'Iface',
    'monitor.network.ip': 'IP',
    'monitor.network.rx': 'RX',
    'monitor.network.tx': 'TX',
    'monitor.processes': 'Processes',
    'monitor.processes.pid': 'PID',
    'monitor.processes.cpu': 'CPU%',
    'monitor.processes.mem': 'MEM%',
    'monitor.processes.rss': 'RSS',
    'monitor.processes.user': 'User',
    'monitor.processes.cmd': 'Command',
    'monitor.bandwidth': 'Bandwidth',
    'monitor.btn.refresh': 'Refresh',

    'about.title': 'About',
    'about.btn.ok': 'OK',
    'about.platform': 'Platform',
    'about.node': 'Node',

    'forward.local': 'Local Forward',
    'forward.remote': 'Remote Forward',
    'forward.bindHost': 'Bind Host',
    'forward.bindPort': 'Bind Port',
    'forward.remoteHost': 'Remote Host',
    'forward.remotePort': 'Remote Port',
    'forward.add': 'Add Forward',
    'forward.stop': 'Stop',
    'forward.empty': 'No forward rules',

    'key.title': 'Key Manager',
    'key.generate': 'Generate Key',
    'key.type': 'Key Type',
    'key.passphrase': 'Passphrase (optional)',
    'key.comment': 'Comment',
    'key.btn.generate': 'Generate',
    'key.btn.close': 'Close',
    'key.saved': 'Key saved to',
    'key.public': 'Public Key',

    'dialog.cancel': 'Cancel',
    'dialog.confirm': 'Confirm',
    'dialog.ok': 'OK',
  },
};

/* ── Context ── */
interface I18nContextType {
  lang: Lang;
  setLang: (l: Lang) => void;
  t: (key: string) => string;
}

const I18nContext = createContext<I18nContextType>({
  lang: 'zh-CN',
  setLang: () => {},
  t: (k: string) => k,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => {
    const saved = localStorage.getItem('lvssh-lang');
    return (saved === 'en' || saved === 'zh-CN') ? saved : 'zh-CN';
  });

  const setLang = useCallback((l: Lang) => {
    setLangState(l);
    localStorage.setItem('lvssh-lang', l);
  }, []);

  const t = useCallback((key: string): string => {
    return dict[lang]?.[key] || dict['zh-CN']?.[key] || key;
  }, [lang]);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return React.createElement(I18nContext.Provider, { value: { lang, setLang, t } }, children);
}

export function useI18n() {
  return useContext(I18nContext);
}

/* Convenience: non-hook access for imperative callbacks */
let _globalLang: Lang = 'zh-CN';
export function getGlobalLang(): Lang { return _globalLang; }
export function setGlobalLang(l: Lang) { _globalLang = l; }