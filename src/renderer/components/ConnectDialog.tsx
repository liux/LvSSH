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
  initialDirectory?: string;
  quickCommands?: QuickCommand[];
}

interface QuickCommand {
  name: string;
  command: string;
}

interface ConnectDialogProps {
  sessions: SSHConfig[];
  onConnect: (config: SSHConfig) => void;
  onClose: () => void;
  editSession?: SSHConfig | null;
}

const ConnectDialog: React.FC<ConnectDialogProps> = ({ sessions, onConnect, onClose, editSession }) => {
  const { t, lang } = useI18n();
  const [activeTab, setActiveTab] = useState<'connect' | 'quick'>('connect');

  /* ── Connection form state ── */
  const [host, setHost] = useState('');
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState('root');
  const [authType, setAuthType] = useState<'password' | 'key'>('password');
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [name, setName] = useState('');
  const [group, setGroup] = useState(t('session.group.default'));
  const [initialDirectory, setInitialDirectory] = useState('');
  const [showPast, setShowPast] = useState(false);
  const [pastSessions, setPastSessions] = useState<SSHConfig[]>([]);

  /* ── Quick commands state ── */
  const [quickCommands, setQuickCommands] = useState<QuickCommand[]>([]);
  const [editingCmdIdx, setEditingCmdIdx] = useState<number | null>(null);
  const [editCmdName, setEditCmdName] = useState('');
  const [editCmdCommand, setEditCmdCommand] = useState('');
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const editCmdNameRef = useRef<HTMLInputElement>(null);

  /* Pre-fill when editing */
  useEffect(() => {
    if (editSession) {
      setHost(editSession.host);
      setPort(editSession.port || 22);
      setUsername(editSession.username);
      setAuthType(editSession.password ? 'password' : editSession.privateKey ? 'key' : 'password');
      setPassword(editSession.password || '');
      setPrivateKey(editSession.privateKey || '');
      setPassphrase(editSession.passphrase || '');
      setName(editSession.name || '');
      setGroup(editSession.group || t('session.group.default'));
      setInitialDirectory(editSession.initialDirectory || '');
      setQuickCommands(editSession.quickCommands || []);
      setEditingCmdIdx(null);
    }
  }, [editSession, t]);

  useEffect(() => {
    setPastSessions(sessions.slice(0, 10));
  }, [sessions]);

  useEffect(() => {
    if (editingCmdIdx !== null && editCmdNameRef.current) {
      editCmdNameRef.current.focus();
    }
  }, [editingCmdIdx]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onConnect({
      id: editSession?.id,
      host,
      port,
      username,
      password: authType === 'password' ? password : undefined,
      privateKey: authType === 'key' ? privateKey : undefined,
      passphrase: authType === 'key' && passphrase ? passphrase : undefined,
      name: name || `${username}@${host}`,
      group: group !== t('session.group.default') ? group : undefined,
      initialDirectory: initialDirectory || undefined,
      quickCommands: quickCommands.length > 0 ? quickCommands : undefined,
    });
  };

  const fillFromPast = (s: SSHConfig) => {
    setHost(s.host);
    setPort(s.port || 22);
    setUsername(s.username);
    setName(s.name || '');
    if (s.password) { setAuthType('password'); setPassword(s.password); }
    if (s.privateKey) { setAuthType('key'); setPrivateKey(s.privateKey); }
    if (s.passphrase) setPassphrase(s.passphrase);
    if (s.initialDirectory) setInitialDirectory(s.initialDirectory); else setInitialDirectory('');
    if (s.quickCommands) setQuickCommands(s.quickCommands); else setQuickCommands([]);
  };

  /* ── Quick command CRUD ── */
  const addOrUpdateCommand = () => {
    if (!editCmdName.trim() && !editCmdCommand.trim()) return;
    if (editingCmdIdx !== null) {
      setQuickCommands(prev => {
        const next = [...prev];
        next[editingCmdIdx] = { name: editCmdName.trim(), command: editCmdCommand.trim() };
        return next;
      });
      setEditingCmdIdx(null);
    } else {
      setQuickCommands(prev => [...prev, { name: editCmdName.trim(), command: editCmdCommand.trim() }]);
    }
    setEditCmdName('');
    setEditCmdCommand('');
  };

  const startEdit = (idx: number) => {
    setEditingCmdIdx(idx);
    setEditCmdName(quickCommands[idx].name);
    setEditCmdCommand(quickCommands[idx].command);
  };

  const cancelEdit = () => {
    setEditingCmdIdx(null);
    setEditCmdName('');
    setEditCmdCommand('');
  };

  const deleteCommand = (idx: number) => {
    setQuickCommands(prev => prev.filter((_, i) => i !== idx));
    if (editingCmdIdx === idx) cancelEdit();
    else if (editingCmdIdx !== null && idx < editingCmdIdx) {
      setEditingCmdIdx(editingCmdIdx - 1);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog dialog-wide" onClick={e => e.stopPropagation()}>
        <h2>{editSession ? t('connect.title.edit') : t('connect.title.new')}</h2>

        <div className="auth-tabs" style={{ marginBottom: 14 }}>
          <button type="button" className={`auth-tab ${activeTab === 'connect' ? 'active' : ''}`}
            onClick={() => setActiveTab('connect')}>{t('connect.tab.connect')}</button>
          <button type="button" className={`auth-tab ${activeTab === 'quick' ? 'active' : ''}`}
            onClick={() => { setEditingCmdIdx(null); setEditCmdName(''); setEditCmdCommand(''); setActiveTab('quick'); }}>
            {t('connect.tab.quick')}{quickCommands.length > 0 && ` (${quickCommands.length})`}
          </button>
        </div>

        {activeTab === 'connect' && (
          <form onSubmit={handleSubmit}>
            <div className="form-row">
              <div className="form-group" style={{ flex: 3 }}>
                <label>{t('connect.host')}</label>
                <input type="text" value={host} onChange={e => setHost(e.target.value)} placeholder="192.168.1.1 或 example.com" required autoFocus />
              </div>
              <div className="form-group" style={{ flex: 1 }}>
                <label>{t('connect.port')}</label>
                <input type="number" value={port} onChange={e => setPort(Number(e.target.value))} min={1} max={65535} />
              </div>
            </div>

            <div className="form-group">
              <label>{t('connect.username')}</label>
              <input type="text" value={username} onChange={e => setUsername(e.target.value)} required />
            </div>

            <div className="auth-tabs">
              <button type="button" className={`auth-tab ${authType === 'password' ? 'active' : ''}`} onClick={() => setAuthType('password')}>{t('connect.auth.password')}</button>
              <button type="button" className={`auth-tab ${authType === 'key' ? 'active' : ''}`} onClick={() => setAuthType('key')}>{t('connect.auth.key')}</button>
            </div>

            {authType === 'password' ? (
              <div className="form-group">
                <label>{t('connect.password')}</label>
                <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder={t('connect.password.hint')} />
              </div>
            ) : (
              <>
                <div className="form-group">
                  <label>{t('connect.privateKey')}</label>
                  <textarea value={privateKey} onChange={e => setPrivateKey(e.target.value)} placeholder={t('connect.privateKey.hint')} />
                </div>
                <div className="form-group">
                  <label>{t('connect.passphrase')}</label>
                  <input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)} />
                </div>
              </>
            )}

            <div className="form-row">
              <div className="form-group">
                <label>{t('connect.name')}</label>
                <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={`${username}@${host}`} />
              </div>
              <div className="form-group">
                <label>{t('connect.group')}</label>
                <select value={group} onChange={e => setGroup(e.target.value)}>
                  <option>{t('session.group.default')}</option>
                  <option>{t('session.group.prod')}</option>
                  <option>{t('session.group.test')}</option>
                  <option>{t('session.group.personal')}</option>
                </select>
              </div>
            </div>

            <div className="form-group">
              <label>{t('connect.initialDir')}</label>
              <input type="text" value={initialDirectory} onChange={e => setInitialDirectory(e.target.value)} placeholder={t('connect.initialDir.hint')} />
            </div>

            {pastSessions.length > 0 && (
              <div className="form-group">
                <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>{t('connect.pastSessions')}</span>
                  <span style={{ cursor: 'pointer', color: 'var(--accent)' }} onClick={() => setShowPast(!showPast)}>
                    {showPast ? t('connect.pastSessions.collapse') : t('connect.pastSessions.expand')}
                  </span>
                </label>
                {showPast && (
                  <div style={{ maxHeight: 120, overflowY: 'auto', borderRadius: 6, border: '1px solid var(--border)' }}>
                    {pastSessions.map(s => (
                      <div
                        key={s.id}
                        onClick={() => fillFromPast(s)}
                        style={{ padding: '6px 12px', cursor: 'pointer', fontSize: 13, borderBottom: '1px solid var(--border)' }}
                        onMouseEnter={e => (e.currentTarget.style.background = 'var(--bg-hover)')}
                        onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}
                      >
                        {s.name || `${s.username}@${s.host}`}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="dialog-actions">
              <button type="button" className="btn btn-cancel" onClick={onClose}>{t('connect.btn.cancel')}</button>
              <button type="submit" className="btn btn-primary">{editSession ? t('connect.btn.save') : t('connect.btn.connect')}</button>
            </div>
          </form>
        )}

        {activeTab === 'quick' && (
          <div className="qc-manager">
            <div className="qc-list">
              {quickCommands.length === 0 ? (
                <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 13 }}>
                  {t('quick.empty')}
                </div>
              ) : (
                quickCommands.map((qc, i) => (
                  <div
                    key={i}
                    className={`qc-item ${dragIdx === i ? 'qc-dragging' : ''} ${editingCmdIdx === i ? 'qc-editing' : ''}`}
                    draggable={editingCmdIdx === null}
                    onDragStart={() => { if (editingCmdIdx === null) setDragIdx(i); }}
                    onDragOver={e => { e.preventDefault(); }}
                    onDrop={() => {
                      if (dragIdx !== null && dragIdx !== i) {
                        const next = [...quickCommands];
                        const [moved] = next.splice(dragIdx, 1);
                        next.splice(i, 0, moved);
                        setQuickCommands(next);
                        if (editingCmdIdx === dragIdx) setEditingCmdIdx(i);
                        else if (editingCmdIdx !== null) {
                          if (dragIdx < editingCmdIdx && i >= editingCmdIdx) setEditingCmdIdx(editingCmdIdx - 1);
                          else if (dragIdx > editingCmdIdx && i <= editingCmdIdx) setEditingCmdIdx(editingCmdIdx + 1);
                        }
                      }
                      setDragIdx(null);
                    }}
                    onDragEnd={() => setDragIdx(null)}
                  >
                    <span className="qc-drag-handle" title="Drag to reorder">⠿</span>
                    <span className="qc-label">{qc.name}</span>
                    <code className="qc-cmd-preview">{qc.command}</code>
                    <button type="button" className="sa-btn" title="Edit" onClick={() => startEdit(i)}>✏️</button>
                    <button type="button" className="sa-btn danger" title="Delete" onClick={() => deleteCommand(i)}>🗑</button>
                  </div>
                ))
              )}
            </div>

            <div className="qc-edit-form">
              <label style={{ fontSize: 12, color: 'var(--text-muted)', marginBottom: 4, display: 'block' }}>
                {editingCmdIdx !== null ? t('quick.edit') : t('quick.add')}
              </label>
              <div className="qc-edit-row">
                <input
                  ref={editCmdNameRef}
                  type="text"
                  className="qc-edit-name"
                  placeholder={t('quick.name.placeholder')}
                  value={editCmdName}
                  onChange={e => setEditCmdName(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addOrUpdateCommand(); }}
                />
                <input
                  type="text"
                  className="qc-edit-cmd"
                  placeholder={t('quick.cmd.placeholder')}
                  value={editCmdCommand}
                  onChange={e => setEditCmdCommand(e.target.value)}
                  onKeyDown={e => { if (e.key === 'Enter') addOrUpdateCommand(); }}
                />
                <button type="button" className="btn btn-sm btn-primary" style={{ padding: '5px 14px' }} onClick={addOrUpdateCommand}>
                  {editingCmdIdx !== null ? t('quick.btn.update') : t('quick.btn.add')}
                </button>
                {editingCmdIdx !== null && (
                  <button type="button" className="btn btn-sm btn-cancel" style={{ padding: '5px 14px' }} onClick={cancelEdit}>{t('quick.btn.cancel')}</button>
                )}
              </div>
            </div>

            <div className="dialog-actions" style={{ marginTop: 12 }}>
              <button type="button" className="btn btn-cancel" onClick={onClose}>{t('connect.btn.cancel')}</button>
              <button type="button" className="btn btn-primary" onClick={() => { setActiveTab('connect'); }}>
                {t('quick.btn.back')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default ConnectDialog;