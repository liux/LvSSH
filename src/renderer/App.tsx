import React, { useState, useCallback, useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
import { I18nProvider, useI18n } from './i18n';
import SessionPanel from './components/SessionPanel';
import Terminal from './components/Terminal';
import ConnectDialog from './components/ConnectDialog';
import FileBrowser from './components/FileBrowser';
import KeyManager from './components/KeyManager';
import PortForward from './components/PortForward';
import FileEditor, { isEditable } from './components/FileEditor';
import SystemMonitor from './components/SystemMonitor';
import './App.css';

interface Tab {
  id: string;
  sessionId: string;
  title: string;
  type: 'terminal' | 'sftp' | 'forward' | 'editor' | 'monitor';
  editorPath?: string;
}

interface SSHConfig {
  host: string;
  port: number;
  username: string;
  password?: string;
  privateKey?: string;
  passphrase?: string;
  name: string;
  group?: string;
}

interface ErrorBoundaryState { hasError: boolean; error: Error | null }

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error: Error) {
    return { hasError: true, error };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="terminal-error">
          <div>{this.state.error?.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App: React.FC = () => {
  const { t, lang, setLang } = useI18n();
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string>('');
  const [showConnect, setShowConnect] = useState(false);
  const [editSession, setEditSession] = useState<SSHConfig | null>(null);
  const [showKeyManager, setShowKeyManager] = useState(false);
  const [showAbout, setShowAbout] = useState(false);
  const [sessions, setSessions] = useState<SSHConfig[]>([]);
  const [connectedSessions, setConnectedSessions] = useState<Set<string>>(new Set());
  const [sessionShells, setSessionShells] = useState<Map<string, boolean>>(new Map());
  const [activeSidebar, setActiveSidebar] = useState<'sessions' | 'sftp'>('sessions');
  const [sftpSessionId, setSftpSessionId] = useState<string>('');
  const [errorMessages, setErrorMessages] = useState<Map<string, string>>(new Map());

  const cleanupRef = useRef<(() => void) | null>(null);
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    return window.sshAPI.onWindowMaximized(setIsMaximized);
  }, []);

  useEffect(() => {
    window.sshAPI.listSessions().then(setSessions);
  }, []);

  useEffect(() => {
    const unsubs: (() => void)[] = [];
    unsubs.push(window.sshAPI.onData((sessionId, data) => {
    }));
    unsubs.push(window.sshAPI.onError((sessionId, msg) => {
      setErrorMessages(prev => new Map(prev).set(sessionId, msg));
      setConnectedSessions(prev => {
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
    }));
    unsubs.push(window.sshAPI.onClosed((sessionId) => {
      setConnectedSessions(prev => {
        const next = new Set(prev);
        next.delete(sessionId);
        return next;
      });
    }));
    cleanupRef.current = () => unsubs.forEach(fn => fn());
    return () => { cleanupRef.current?.(); };
  }, []);

  const handleConnect = useCallback(async (config: SSHConfig) => {
    const sessionId = config.id || uuidv4();
    const isAlreadyConnected = connectedSessions.has(sessionId);
    const isEditing = !!editSession;

    try {
      const saved = await window.sshAPI.saveSession({ ...config, id: sessionId });
      setSessions(prev => {
        const idx = prev.findIndex(s => s.id === sessionId);
        if (idx >= 0) {
          const next = [...prev];
          next[idx] = saved;
          return next;
        }
        return [...prev, saved];
      });

      if (isEditing && isAlreadyConnected) {
        setShowConnect(false);
        setEditSession(null);
        return;
      }

      await window.sshAPI.connect(sessionId, config);
      setConnectedSessions(prev => new Set(prev).add(sessionId));

      if (!isEditing) {
        const tabId = uuidv4();
        const tab: Tab = {
          id: tabId,
          sessionId,
          title: config.name || `${config.username}@${config.host}`,
          type: 'terminal',
        };
        setTabs(prev => [...prev, tab]);
        setActiveTabId(tabId);
      }
      setShowConnect(false);
      setEditSession(null);
      setErrorMessages(prev => {
        const next = new Map(prev);
        next.delete(sessionId);
        return next;
      });
    } catch (err: any) {
      setErrorMessages(prev => new Map(prev).set(sessionId, err.message || 'Connection failed'));
    }
  }, [connectedSessions, editSession]);

  const handleDisconnect = useCallback(async (sessionId: string) => {
    await window.sshAPI.disconnect(sessionId);
    setConnectedSessions(prev => {
      const next = new Set(prev);
      next.delete(sessionId);
      return next;
    });
    setTabs(prev => prev.filter(t => t.sessionId !== sessionId));
    if (tabs.find(t => t.sessionId === sessionId && t.id === activeTabId)) {
      const remaining = tabs.filter(t => t.sessionId !== sessionId);
      setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : '');
    }
  }, [tabs, activeTabId]);

  const handleOpenSFTP = useCallback((sessionId: string) => {
    const tabId = uuidv4();
    const session = sessions.find(s => s.id === sessionId) ||
      tabs.find(t => t.sessionId === sessionId);
    const tab: Tab = {
      id: tabId,
      sessionId,
      title: `📁 ${session?.name || 'SFTP'}`,
      type: 'sftp',
    };
    setTabs(prev => [...prev, tab]);
    setActiveTabId(tabId);
    setSftpSessionId(sessionId);
  }, [sessions, tabs]);

  const handleOpenForward = useCallback((sessionId: string) => {
    const tabId = uuidv4();
    const tab: Tab = {
      id: tabId,
      sessionId,
      title: '🔗 Forward',
      type: 'forward',
    };
    setTabs(prev => [...prev, tab]);
    setActiveTabId(tabId);
  }, []);

  const handleOpenEditor = useCallback((sessionId: string, remotePath: string) => {
    const tabId = uuidv4();
    const tab: Tab = {
      id: tabId,
      sessionId,
      title: `📝 ${remotePath.split('/').pop() || remotePath}`,
      type: 'editor',
      editorPath: remotePath,
    };
    setTabs(prev => {
      if (prev.some(t => t.type === 'editor' && t.editorPath === remotePath && t.sessionId === sessionId)) {
        return prev;
      }
      return [...prev, tab];
    });
    setActiveTabId(tabId);
  }, []);

  const handleOpenMonitor = useCallback((sessionId: string) => {
    const tabId = uuidv4();
    const tab: Tab = {
      id: tabId,
      sessionId,
      title: lang === 'zh-CN' ? '📊 系统监控' : '📊 Monitor',
      type: 'monitor',
    };
    setTabs(prev => {
      if (prev.some(t => t.type === 'monitor' && t.sessionId === sessionId)) {
        return prev;
      }
      return [...prev, tab];
    });
    setActiveTabId(tabId);
  }, [lang]);

  const handleCloseTab = useCallback(async (tabId: string) => {
    const tab = tabs.find(t => t.id === tabId);
    setTabs(prev => prev.filter(t => t.id !== tabId));
    if (activeTabId === tabId) {
      const remaining = tabs.filter(t => t.id !== tabId);
      setActiveTabId(remaining.length > 0 ? remaining[remaining.length - 1].id : '');
    }
  }, [tabs, activeTabId]);

  const handleDeleteSession = useCallback(async (id: string) => {
    await window.sshAPI.deleteSession(id);
    if (connectedSessions.has(id)) {
      await handleDisconnect(id);
    }
    setSessions(prev => prev.filter(s => s.id !== id));
  }, [connectedSessions, handleDisconnect]);

  const openTerminalTab = useCallback((sessionId: string) => {
    const session = sessions.find(s => s.id === sessionId);
    const tabId = uuidv4();
    const tab: Tab = {
      id: tabId,
      sessionId,
      title: session?.name || (lang === 'zh-CN' ? `终端 (${sessionId.slice(0, 8)})` : `Terminal (${sessionId.slice(0, 8)})`),
      type: 'terminal',
    };
    setTabs(prev => [...prev, tab]);
    setActiveTabId(tabId);
  }, [sessions, lang]);

  const handleDuplicate = useCallback(async (config: SSHConfig) => {
    const newConfig = {
      ...config,
      id: undefined,
      name: (config.name || '') + (lang === 'zh-CN' ? ' (副本)' : ' (Copy)'),
    };
    const saved = await window.sshAPI.saveSession(newConfig);
    setSessions(prev => [...prev, saved]);
  }, [lang]);

  const handleEdit = useCallback((config: SSHConfig) => {
    setEditSession(config);
    setShowConnect(true);
  }, []);

  /* ── Sidebar resize ── */
  const [sidebarWidth, setSidebarWidth] = useState(() => {
    const saved = localStorage.getItem('lvssh-sidebar-width');
    return saved ? Number(saved) : 260;
  });
  const sideStartRef = useRef({ w: 260, x: 0 });

  useEffect(() => {
    const handle = document.getElementById('sidebar-resize');
    if (!handle) return;

    const onDown = (e: MouseEvent) => {
      e.preventDefault();
      sideStartRef.current = { w: sidebarWidth, x: e.clientX };
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    };
    const onMove = (e: MouseEvent) => {
      const next = Math.max(180, Math.min(500, sideStartRef.current.w + (e.clientX - sideStartRef.current.x)));
      localStorage.setItem('lvssh-sidebar-width', String(next));
      // Direct DOM write to avoid React re-render jank during drag
      const el = document.querySelector('.sidebar') as HTMLElement;
      if (el) el.style.width = next + 'px';
    };
    const onUp = () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      const el = document.querySelector('.sidebar') as HTMLElement;
      if (el) setSidebarWidth(parseInt(el.style.width) || 260);
    };

    const onGlobalDown = (e: MouseEvent) => {
      if (e.target === handle) {
        onDown(e);
        document.addEventListener('mousemove', onMove);
        document.addEventListener('mouseup', onUp);
      }
    };
    document.addEventListener('mousedown', onGlobalDown);
    return () => {
      document.removeEventListener('mousedown', onGlobalDown);
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    };
  }, [sidebarWidth]);
  /* end sidebar resize */

  useEffect(() => {
    const unsub = window.sshAPI.onMenuEvent((action) => {
      switch (action) {
        case 'new-connection': setShowConnect(true); break;
        case 'disconnect': {
          const activeTab = tabs.find(t => t.id === activeTabId);
          if (activeTab && connectedSessions.has(activeTab.sessionId)) {
            handleDisconnect(activeTab.sessionId);
          }
          break;
        }
        case 'close-tab': if (activeTabId) handleCloseTab(activeTabId); break;
        case 'next-tab': {
          const curIdx = tabs.findIndex(t => t.id === activeTabId);
          if (curIdx >= 0 && tabs.length > 1) setActiveTabId(tabs[(curIdx + 1) % tabs.length].id);
          break;
        }
        case 'prev-tab': {
          const curIdx = tabs.findIndex(t => t.id === activeTabId);
          if (curIdx >= 0 && tabs.length > 1) setActiveTabId(tabs[(curIdx - 1 + tabs.length) % tabs.length].id);
          break;
        }
        case 'key-manager': setShowKeyManager(true); break;
        case 'about': setShowAbout(true); break;
      }
    });
    return unsub;
  }, [tabs, activeTabId, connectedSessions, handleDisconnect, handleCloseTab]);

  return (
    <div className="app">
      <div className="title-bar">
        <div className="title-bar-left">
          <button className="tb-btn" onClick={() => setShowConnect(true)}>{t('titlebar.new')}</button>
          <button className="tb-btn" onClick={() => setShowKeyManager(true)}>{t('titlebar.keys')}</button>
        </div>
        <div className="title-bar-center">{t('app.name')}</div>
        <div className="title-bar-right">
          <button className="win-btn lang-btn" onClick={() => setLang(lang === 'zh-CN' ? 'en' : 'zh-CN')} title={t('titlebar.lang')}>
            {t('titlebar.lang')}
          </button>
          <button className="win-btn" onClick={() => window.sshAPI.windowMinimize()} title={lang === 'zh-CN' ? '最小化' : 'Minimize'}>
            <svg width="12" height="12"><rect x="1" y="5.5" width="10" height="1" fill="currentColor"/></svg>
          </button>
          <button className="win-btn" onClick={() => window.sshAPI.windowMaximize()} title={isMaximized ? (lang === 'zh-CN' ? '还原' : 'Restore') : (lang === 'zh-CN' ? '最大化' : 'Maximize')}>
            {isMaximized ? (
              <svg width="12" height="12"><rect x="3" y="1" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2"/><rect x="1" y="3" width="8" height="8" rx="1" fill="var(--bg-secondary)" stroke="currentColor" strokeWidth="1.2"/></svg>
            ) : (
              <svg width="12" height="12"><rect x="1.5" y="1.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2"/></svg>
            )}
          </button>
          <button className="win-btn win-close" onClick={() => window.sshAPI.windowClose()} title={lang === 'zh-CN' ? '关闭' : 'Close'}>
            <svg width="12" height="12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.3"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.3"/></svg>
          </button>
        </div>
      </div>

      <div className="main-content">
        <div className="sidebar" style={{ width: sidebarWidth }}>
          <div className="sidebar-tabs">
            <button className={`sb-tab ${activeSidebar === 'sessions' ? 'active' : ''}`} onClick={() => setActiveSidebar('sessions')}>{t('sidebar.sessions')}</button>
            <button className={`sb-tab ${activeSidebar === 'sftp' ? 'active' : ''}`} onClick={() => setActiveSidebar('sftp')}>{t('sidebar.files')}</button>
          </div>
          <div className="sidebar-content">
            {activeSidebar === 'sessions' ? (
              <SessionPanel
                sessions={sessions} connectedSessions={connectedSessions}
                activeSessionId={tabs.find(t => t.id === activeTabId)?.sessionId || ''}
                onConnect={(session) => handleConnect(session)} onDisconnect={handleDisconnect}
                onOpenSFTP={handleOpenSFTP} onOpenForward={handleOpenForward}
                onOpenEditor={handleOpenEditor} onOpenMonitor={handleOpenMonitor}
                onDeleteSession={handleDeleteSession} onNewConnection={() => setShowConnect(true)}
                onNewTerminal={openTerminalTab} onDuplicate={handleDuplicate} onEdit={handleEdit}
              />
            ) : (
              <FileBrowser
                sessionId={sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId || ''}
                connected={connectedSessions.has(sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId || '')}
                onOpenEditor={handleOpenEditor} onOpenMonitor={handleOpenMonitor}
                initialDirectory={sessions.find(s => s.id === (sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId))?.initialDirectory}
                compact
              />
            )}
          </div>
        </div>
        <div id="sidebar-resize" className="sidebar-resize-handle" />
        <div className="tab-area">
          <div className="tab-bar">
            {tabs.map(tab => (
              <div key={tab.id} className={`tab ${tab.id === activeTabId ? 'active' : ''}`} onClick={() => setActiveTabId(tab.id)}>
                <span className="tab-title">{tab.title}</span>
                <span className="tab-close" onClick={(e) => { e.stopPropagation(); handleCloseTab(tab.id); }}>×</span>
                {connectedSessions.has(tab.sessionId) && <span className="tab-status" />}
              </div>
            ))}
            {tabs.length === 0 && <div className="tab-empty">{t('app.empty')}</div>}
          </div>
          <div className="tab-content">
            {tabs.map(tab => (
              <div key={tab.id} className={`tab-pane ${tab.id === activeTabId ? 'active' : ''}`}>
                {tab.type === 'terminal' && <Terminal sessionId={tab.sessionId} connected={connectedSessions.has(tab.sessionId)} error={errorMessages.get(tab.sessionId)} initialDirectory={sessions.find(s => s.id === tab.sessionId)?.initialDirectory} quickCommands={sessions.find(s => s.id === tab.sessionId)?.quickCommands} />}
                {tab.type === 'sftp' && <FileBrowser sessionId={tab.sessionId} connected={connectedSessions.has(tab.sessionId)} initialDirectory={sessions.find(s => s.id === tab.sessionId)?.initialDirectory} onOpenEditor={handleOpenEditor} onOpenMonitor={handleOpenMonitor} />}
                {tab.type === 'forward' && <PortForward sessionId={tab.sessionId} connected={connectedSessions.has(tab.sessionId)} />}
                {tab.type === 'editor' && <FileEditor sessionId={tab.sessionId} remotePath={tab.editorPath || ''} connected={connectedSessions.has(tab.sessionId)} />}
                {tab.type === 'monitor' && <SystemMonitor sessionId={tab.sessionId} connected={connectedSessions.has(tab.sessionId)} />}
              </div>
            ))}
          </div>
        </div>
      </div>

      {showConnect && <ConnectDialog sessions={sessions} onConnect={handleConnect} onClose={() => { setShowConnect(false); setEditSession(null); }} editSession={editSession} />}
      {showKeyManager && <KeyManager onClose={() => setShowKeyManager(false)} />}
      {showAbout && (
        <div className="dialog-overlay" onClick={() => setShowAbout(false)}>
          <div className="dialog about-dialog" onClick={e => e.stopPropagation()}>
            <div className="about-logo">{t('app.name')}</div>
            <div className="about-desc">{t('app.subtitle')}</div>
            <div className="about-tech"><span>Electron 32</span><span>React 18</span><span>xterm.js 5</span><span>ssh2</span></div>
            <div className="about-info"><div className="about-row"><span>{t('about.platform')}</span><span>{navigator.platform}</span></div></div>
            <div className="about-footer"><span>MIT+No Capture License (MITNC-1.1)</span><a href="https://github.com/liux/LvSSH" onClick={e => { e.stopPropagation(); }} target="_blank" rel="noopener">github.com/liux/LvSSH</a></div>
            <div className="dialog-actions" style={{ justifyContent: 'center' }}><button className="btn btn-primary" onClick={() => setShowAbout(false)}>{t('about.btn.ok')}</button></div>
          </div>
        </div>
      )}
    </div>
  );
};

const AppWrapper: React.FC = () => (
  <I18nProvider>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </I18nProvider>
);

export default AppWrapper;