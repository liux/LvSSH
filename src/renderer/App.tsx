import React, { useState, useCallback, useEffect, useRef } from 'react';
import { v4 as uuidv4 } from 'uuid';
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
          <div>❌ 组件崩溃</div>
          <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>{this.state.error?.message}</div>
        </div>
      );
    }
    return this.props.children;
  }
}

const App: React.FC = () => {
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

  // Listen for window maximize state
  useEffect(() => {
    return window.sshAPI.onWindowMaximized(setIsMaximized);
  }, []);

  // Load sessions on mount
  useEffect(() => {
    window.sshAPI.listSessions().then(setSessions);
  }, []);

  // Listen for SSH events
  useEffect(() => {
    const unsubs: (() => void)[] = [];

    unsubs.push(window.sshAPI.onData((sessionId, data) => {
      // handled by Terminal component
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
    // Reuse existing ID when reconnecting from a saved session
    const sessionId = config.id || uuidv4();
    const isAlreadyConnected = connectedSessions.has(sessionId);
    const isEditing = !!editSession;

    try {
      // Save/update session first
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

      // If editing a connected session, just save - don't reconnect
      if (isEditing && isAlreadyConnected) {
        setShowConnect(false);
        setEditSession(null);
        return;
      }

      await window.sshAPI.connect(sessionId, config);
      setConnectedSessions(prev => new Set(prev).add(sessionId));

      // Open terminal tab if not editing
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
      title: `🔗 Forward`,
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
    // Avoid duplicate editor tabs for the same file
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
      title: `📊 系统监控`,
      type: 'monitor',
    };
    setTabs(prev => {
      if (prev.some(t => t.type === 'monitor' && t.sessionId === sessionId)) {
        return prev;
      }
      return [...prev, tab];
    });
    setActiveTabId(tabId);
  }, []);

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
      title: session?.name || `终端 (${sessionId.slice(0, 8)})`,
      type: 'terminal',
    };
    setTabs(prev => [...prev, tab]);
    setActiveTabId(tabId);
  }, [sessions]);

  const handleDuplicate = useCallback(async (config: SSHConfig) => {
    const newConfig = {
      ...config,
      id: undefined,
      name: (config.name || '') + ' (副本)',
    };
    const saved = await window.sshAPI.saveSession(newConfig);
    setSessions(prev => [...prev, saved]);
  }, []);

  const handleEdit = useCallback((config: SSHConfig) => {
    setEditSession(config);
    setShowConnect(true);
  }, []);

  // Menu events (from Electron menu accelerators: Ctrl+N, Ctrl+W, Ctrl+Tab etc.)
  useEffect(() => {
    const unsub = window.sshAPI.onMenuEvent((action) => {
      switch (action) {
        case 'new-connection':
          setShowConnect(true);
          break;
        case 'disconnect': {
          const activeTab = tabs.find(t => t.id === activeTabId);
          if (activeTab && connectedSessions.has(activeTab.sessionId)) {
            handleDisconnect(activeTab.sessionId);
          }
          break;
        }
        case 'close-tab':
          if (activeTabId) handleCloseTab(activeTabId);
          break;
        case 'next-tab': {
          const curIdx = tabs.findIndex(t => t.id === activeTabId);
          if (curIdx >= 0 && tabs.length > 1) {
            setActiveTabId(tabs[(curIdx + 1) % tabs.length].id);
          }
          break;
        }
        case 'prev-tab': {
          const curIdx = tabs.findIndex(t => t.id === activeTabId);
          if (curIdx >= 0 && tabs.length > 1) {
            setActiveTabId(tabs[(curIdx - 1 + tabs.length) % tabs.length].id);
          }
          break;
        }
        case 'key-manager':
          setShowKeyManager(true);
          break;
        case 'about':
          setShowAbout(true);
          break;
      }
    });
    return unsub;
  }, [tabs, activeTabId, connectedSessions, handleDisconnect, handleCloseTab]);

  return (
    <ErrorBoundary>
    <div className="app">
      {/* Custom frameless title bar */}
      <div className="title-bar">
        <div className="title-bar-left">
          <button className="tb-btn" onClick={() => setShowConnect(true)} title="新建连接">
            + 新建连接
          </button>
          <button className="tb-btn" onClick={() => setShowKeyManager(true)} title="密钥管理">
            🔑 密钥
          </button>
        </div>
        <div className="title-bar-center">
          LvSSH
        </div>
        <div className="title-bar-right">
          <button className="win-btn" onClick={() => window.sshAPI.windowMinimize()} title="最小化">
            <svg width="12" height="12"><rect x="1" y="5.5" width="10" height="1" fill="currentColor"/></svg>
          </button>
          <button className="win-btn" onClick={() => window.sshAPI.windowMaximize()} title={isMaximized ? '还原' : '最大化'}>
            {isMaximized ? (
              <svg width="12" height="12"><rect x="3" y="1" width="8" height="8" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2"/><rect x="1" y="3" width="8" height="8" rx="1" fill="var(--bg-secondary)" stroke="currentColor" strokeWidth="1.2"/></svg>
            ) : (
              <svg width="12" height="12"><rect x="1.5" y="1.5" width="9" height="9" rx="1" fill="none" stroke="currentColor" strokeWidth="1.2"/></svg>
            )}
          </button>
          <button className="win-btn win-close" onClick={() => window.sshAPI.windowClose()} title="关闭">
            <svg width="12" height="12"><line x1="2" y1="2" x2="10" y2="10" stroke="currentColor" strokeWidth="1.3"/><line x1="10" y1="2" x2="2" y2="10" stroke="currentColor" strokeWidth="1.3"/></svg>
          </button>
        </div>
      </div>

      <div className="main-content">
        <div className="sidebar">
          <div className="sidebar-tabs">
            <button
              className={`sb-tab ${activeSidebar === 'sessions' ? 'active' : ''}`}
              onClick={() => setActiveSidebar('sessions')}
            >
              会话
            </button>
            <button
              className={`sb-tab ${activeSidebar === 'sftp' ? 'active' : ''}`}
              onClick={() => setActiveSidebar('sftp')}
            >
              文件
            </button>
          </div>
          <div className="sidebar-content">
            {activeSidebar === 'sessions' ? (
              <SessionPanel
                sessions={sessions}
                connectedSessions={connectedSessions}
                activeSessionId={tabs.find(t => t.id === activeTabId)?.sessionId || ''}
                onConnect={(session) => handleConnect(session)}
                onDisconnect={handleDisconnect}
                onOpenSFTP={handleOpenSFTP}
                onOpenForward={handleOpenForward}
                onOpenEditor={handleOpenEditor}
                onOpenMonitor={handleOpenMonitor}
                onDeleteSession={handleDeleteSession}
                onNewConnection={() => setShowConnect(true)}
                onNewTerminal={openTerminalTab}
                onDuplicate={handleDuplicate}
                onEdit={handleEdit}
              />
            ) : (
              <FileBrowser
                sessionId={sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId || ''}
                connected={connectedSessions.has(sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId || '')}
                onOpenEditor={handleOpenEditor}
                onOpenMonitor={handleOpenMonitor}
                initialDirectory={sessions.find(s => s.id === (sftpSessionId || tabs.find(t => t.id === activeTabId)?.sessionId))?.initialDirectory}
                compact
              />
            )}
          </div>
        </div>

        <div className="tab-area">
          <div className="tab-bar">
            {tabs.map(tab => (
              <div
                key={tab.id}
                className={`tab ${tab.id === activeTabId ? 'active' : ''}`}
                onClick={() => setActiveTabId(tab.id)}
              >
                <span className="tab-title">{tab.title}</span>
                <span className="tab-close" onClick={(e) => { e.stopPropagation(); handleCloseTab(tab.id); }}>×</span>
                {connectedSessions.has(tab.sessionId) && <span className="tab-status" />}
              </div>
            ))}
            {tabs.length === 0 && (
              <div className="tab-empty">点击 + 新建连接 或双击侧边栏会话开始</div>
            )}
          </div>
          <div className="tab-content">
            {tabs.map(tab => (
              <div
                key={tab.id}
                className={`tab-pane ${tab.id === activeTabId ? 'active' : ''}`}
              >
                {tab.type === 'terminal' && (
                  <Terminal
                    sessionId={tab.sessionId}
                    connected={connectedSessions.has(tab.sessionId)}
                    error={errorMessages.get(tab.sessionId)}
                    initialDirectory={sessions.find(s => s.id === tab.sessionId)?.initialDirectory}
                    quickCommands={sessions.find(s => s.id === tab.sessionId)?.quickCommands}
                  />
                )}
                {tab.type === 'sftp' && (
                  <FileBrowser
                    sessionId={tab.sessionId}
                    connected={connectedSessions.has(tab.sessionId)}
                    initialDirectory={sessions.find(s => s.id === tab.sessionId)?.initialDirectory}
                    onOpenEditor={handleOpenEditor}
                    onOpenMonitor={handleOpenMonitor}
                  />
                )}
                {tab.type === 'forward' && (
                  <PortForward
                    sessionId={tab.sessionId}
                    connected={connectedSessions.has(tab.sessionId)}
                  />
                )}
                {tab.type === 'editor' && (
                  <FileEditor
                    sessionId={tab.sessionId}
                    remotePath={tab.editorPath || ''}
                    connected={connectedSessions.has(tab.sessionId)}
                  />
                )}
                {tab.type === 'monitor' && (
                  <SystemMonitor
                    sessionId={tab.sessionId}
                    connected={connectedSessions.has(tab.sessionId)}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {showConnect && (
        <ConnectDialog
          sessions={sessions}
          onConnect={handleConnect}
          onClose={() => { setShowConnect(false); setEditSession(null); }}
          editSession={editSession}
        />
      )}
      {showKeyManager && (
        <KeyManager onClose={() => setShowKeyManager(false)} />
      )}
      {showAbout && (
        <div className="dialog-overlay" onClick={() => setShowAbout(false)}>
          <div className="dialog about-dialog" onClick={e => e.stopPropagation()}>
            <div className="about-logo">LvSSH</div>
            <div className="about-version">v{window.sshAPI ? '1.0.0' : ''}1.0.0</div>
            <div className="about-desc">全功能跨平台 SSH 客户端</div>
            <div className="about-desc-en">Full-featured Cross-platform SSH Client</div>
            <div className="about-tech">
              <span>Electron 32</span>
              <span>React 18</span>
              <span>xterm.js 5</span>
              <span>ssh2</span>
            </div>
            <div className="about-info">
              <div className="about-row"><span>平台</span><span>{navigator.platform}</span></div>
              <div className="about-row"><span>Node</span><span>Electron {typeof window !== 'undefined' ? '' : ''}</span></div>
              <div className="about-row"><span>Chromium</span><span>{navigator.userAgent.match(/Chrome\/(\d+)/)?.[1] || '-'}</span></div>
            </div>
            <div className="about-footer">
              <span>MIT License</span>
              <a href="https://github.com/liux/LvSSH" onClick={e => { e.stopPropagation(); }} target="_blank" rel="noopener">github.com/liux/LvSSH</a>
            </div>
            <div className="dialog-actions" style={{ justifyContent: 'center' }}>
              <button className="btn btn-primary" onClick={() => setShowAbout(false)}>确定</button>
            </div>
          </div>
        </div>
      )}
    </div>
    </ErrorBoundary>
  );
};

export default App;