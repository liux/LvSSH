import React, { useState, useEffect, useRef } from 'react';
import { useI18n } from '../i18n';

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
}

interface SessionPanelProps {
  sessions: SSHConfig[];
  connectedSessions: Set<string>;
  activeSessionId: string;
  onConnect: (config: SSHConfig) => void;
  onDisconnect: (sessionId: string) => void;
  onOpenSFTP: (sessionId: string) => void;
  onOpenForward: (sessionId: string) => void;
  onOpenEditor: (sessionId: string, remotePath: string) => void;
  onOpenMonitor: (sessionId: string) => void;
  onDeleteSession: (id: string) => void;
  onNewConnection: () => void;
  onNewTerminal: (sessionId: string) => void;
  onDuplicate: (config: SSHConfig) => void;
  onEdit: (config: SSHConfig) => void;
}

const SessionPanel: React.FC<SessionPanelProps> = ({
  sessions,
  connectedSessions,
  activeSessionId,
  onConnect,
  onDisconnect,
  onOpenSFTP,
  onOpenForward,
  onOpenEditor,
  onOpenMonitor,
  onDeleteSession,
  onNewConnection,
  onNewTerminal,
  onDuplicate,
  onEdit,
}) => {
  const { t } = useI18n();
  const [search, setSearch] = useState('');
  const [ctx, setCtx] = useState<{ s: SSHConfig; x: number; y: number } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  useEffect(() => {
    if (!ctx) return;
    const close = () => setCtx(null);
    document.addEventListener('click', close);
    return () => document.removeEventListener('click', close);
  }, [ctx]);

  const filtered = sessions.filter(s =>
    !search || s.name?.toLowerCase().includes(search.toLowerCase()) ||
    s.host?.toLowerCase().includes(search.toLowerCase())
  );

  const groups = new Map<string, SSHConfig[]>();
  for (const s of filtered) {
    const g = s.group || t('session.group.default');
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(s);
  }

  return (
    <div className="session-list">
      <div style={{ padding: '4px 0' }}>
        <input
          type="text"
          placeholder={t('session.search')}
          value={search}
          onChange={e => setSearch(e.target.value)}
          style={{
            width: '100%',
            padding: '6px 10px',
            border: '1px solid var(--border)',
            borderRadius: '6px',
            background: 'var(--bg-primary)',
            color: 'var(--text-primary)',
            fontSize: '13px',
            outline: 'none',
          }}
        />
      </div>
      {filtered.length === 0 && (
        <div style={{ padding: 16, color: 'var(--text-muted)', fontSize: 13, textAlign: 'center' }}>
          {t('session.empty')}
        </div>
      )}
      {[...groups.entries()].map(([groupName, sessions]) => (
        <div key={groupName} className="session-group">
          {groupName !== t('session.group.default') && (
            <div className="group-header">{groupName}</div>
          )}
          {sessions.map(s => (
            <div
              key={s.id}
              className={`session-item ${s.id === activeSessionId ? 'active' : ''}`}
              onDoubleClick={() => {
                if (connectedSessions.has(s.id!)) {
                  onNewTerminal(s.id!);
                } else {
                  onConnect(s);
                }
              }}
              onContextMenu={e => {
                e.preventDefault();
                e.stopPropagation();
                setCtx({ s, x: Math.min(e.clientX, window.innerWidth - 160), y: Math.min(e.clientY, window.innerHeight - 120) });
              }}
            >
              <span className={`dot ${connectedSessions.has(s.id!) ? 'online' : 'offline'}`} />
              <div className="session-info">
                <div className="session-name">{s.name || `${s.username}@${s.host}`}</div>
                <div className="session-host">{s.host}:{s.port || 22}</div>
              </div>
              <div className="session-actions">
                {connectedSessions.has(s.id!) ? (
                  <>
                    <button className="sa-btn" title="SFTP" onClick={() => onOpenSFTP(s.id!)}>📁</button>
                    <button className="sa-btn" title="Forward" onClick={() => onOpenForward(s.id!)}>🔗</button>
                    <button className="sa-btn" title="Monitor" onClick={() => onOpenMonitor(s.id!)}>📊</button>
                    <button className="sa-btn danger" title={t('session.menu.disconnect')} onClick={() => onDisconnect(s.id!)}>⏻</button>
                  </>
                ) : (
                  <>
                    <button className="sa-btn" title={t('session.menu.connect')} onClick={() => onConnect(s)} style={{ color: 'var(--success)' }}>▶</button>
                    <button className="sa-btn danger" title={t('session.menu.delete')} onClick={() => setConfirmDeleteId(s.id!)}>🗑</button>
                  </>
                )}
              </div>
            </div>
          ))}
        </div>
      ))}
      {ctx && (
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }} onClick={e => e.stopPropagation()}>
          {!connectedSessions.has(ctx.s.id!) ? (
            <div className="ctx-menu-item" onClick={() => { onConnect(ctx.s); setCtx(null); }}>
              <span>▶</span> {t('session.menu.connect')}
            </div>
          ) : (
            <>
              <div className="ctx-menu-item" onClick={() => { onNewTerminal(ctx.s.id!); setCtx(null); }}>
                <span>🖥</span> {t('session.menu.newTerminal')}
              </div>
              <div className="ctx-menu-item" onClick={() => { onDisconnect(ctx.s.id!); setCtx(null); }}>
                <span>⏻</span> {t('session.menu.disconnect')}
              </div>
            </>
          )}
          <div className="ctx-menu-item" onClick={() => { onOpenSFTP(ctx.s.id!); setCtx(null); }}>
            <span>📁</span> {t('session.menu.sftp')}
          </div>
          <div className="ctx-menu-item" onClick={() => { onOpenMonitor(ctx.s.id!); setCtx(null); }}>
            <span>📊</span> {t('session.menu.monitor')}
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => { onDuplicate(ctx.s); setCtx(null); }}>
            <span>📋</span> {t('session.menu.duplicate')}
          </div>
          <div className="ctx-menu-item" onClick={() => { onEdit(ctx.s); setCtx(null); }}>
            <span>✏️</span> {t('session.menu.edit')}
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item danger" onClick={() => { setCtx(null); setConfirmDeleteId(ctx.s.id!); }}>
            <span>🗑</span> {t('session.menu.delete')}
          </div>
        </div>
      )}
      {confirmDeleteId && (
        <div className="dialog-overlay" onClick={() => setConfirmDeleteId(null)}>
          <div className="dialog prompt-dialog" onClick={e => e.stopPropagation()}>
            <div style={{ marginBottom: 16, fontSize: 14, lineHeight: 1.5 }}>
              {t('file.confirm.delete')} 「{sessions.find(s => s.id === confirmDeleteId)?.name || confirmDeleteId}」?
            </div>
            <div className="dialog-actions">
              <button className="btn btn-cancel" onClick={() => setConfirmDeleteId(null)}>{t('dialog.cancel')}</button>
              <button className="btn btn-danger" onClick={() => { onDeleteSession(confirmDeleteId); setConfirmDeleteId(null); }} autoFocus>{t('dialog.confirm')}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SessionPanel;