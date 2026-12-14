import React, { useState, useEffect } from 'react';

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
}

interface ConnectDialogProps {
  sessions: SSHConfig[];
  onConnect: (config: SSHConfig) => void;
  onClose: () => void;
  editSession?: SSHConfig | null;
}

const ConnectDialog: React.FC<ConnectDialogProps> = ({ sessions, onConnect, onClose, editSession }) => {
  const [host, setHost] = useState('');
  const [port, setPort] = useState(22);
  const [username, setUsername] = useState('root');
  const [authType, setAuthType] = useState<'password' | 'key'>('password');
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState('');
  const [passphrase, setPassphrase] = useState('');
  const [name, setName] = useState('');
  const [group, setGroup] = useState('默认');
  const [initialDirectory, setInitialDirectory] = useState('');
  const [showPast, setShowPast] = useState(false);
  const [pastSessions, setPastSessions] = useState<SSHConfig[]>([]);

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
      setGroup(editSession.group || '默认');
      setInitialDirectory(editSession.initialDirectory || '');
    }
  }, [editSession]);

  useEffect(() => {
    setPastSessions(sessions.slice(0, 10));
  }, [sessions]);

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
      group: group !== '默认' ? group : undefined,
      initialDirectory: initialDirectory || undefined,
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
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog" onClick={e => e.stopPropagation()}>
        <h2>{editSession ? '编辑 SSH 会话' : '新建 SSH 连接'}</h2>
        <form onSubmit={handleSubmit}>
          <div className="form-row">
            <div className="form-group" style={{ flex: 3 }}>
              <label>主机地址</label>
              <input type="text" value={host} onChange={e => setHost(e.target.value)} placeholder="192.168.1.1 或 example.com" required autoFocus />
            </div>
            <div className="form-group" style={{ flex: 1 }}>
              <label>端口</label>
              <input type="number" value={port} onChange={e => setPort(Number(e.target.value))} min={1} max={65535} />
            </div>
          </div>

          <div className="form-group">
            <label>用户名</label>
            <input type="text" value={username} onChange={e => setUsername(e.target.value)} required />
          </div>

          <div className="auth-tabs">
            <button type="button" className={`auth-tab ${authType === 'password' ? 'active' : ''}`} onClick={() => setAuthType('password')}>密码</button>
            <button type="button" className={`auth-tab ${authType === 'key' ? 'active' : ''}`} onClick={() => setAuthType('key')}>密钥</button>
          </div>

          {authType === 'password' ? (
            <div className="form-group">
              <label>密码</label>
              <input type="password" value={password} onChange={e => setPassword(e.target.value)} placeholder="留空则连接时输入" />
            </div>
          ) : (
            <>
              <div className="form-group">
                <label>私钥 (PEM 格式)</label>
                <textarea value={privateKey} onChange={e => setPrivateKey(e.target.value)} placeholder="粘贴私钥内容..." />
              </div>
              <div className="form-group">
                <label>密钥密码 (如有)</label>
                <input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)} />
              </div>
            </>
          )}

          <div className="form-row">
            <div className="form-group">
              <label>会话名称</label>
              <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={`${username}@${host}`} />
            </div>
            <div className="form-group">
              <label>分组</label>
              <select value={group} onChange={e => setGroup(e.target.value)}>
                <option>默认</option>
                <option>生产环境</option>
                <option>测试环境</option>
                <option>个人</option>
              </select>
            </div>
          </div>

          <div className="form-group">
            <label>初始目录 (可选)</label>
            <input type="text" value={initialDirectory} onChange={e => setInitialDirectory(e.target.value)} placeholder="如 /var/log，留空则为 home 目录" />
          </div>

          {/* Past sessions */}
          {pastSessions.length > 0 && (
            <div className="form-group">
              <label style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>历史会话</span>
                <span style={{ cursor: 'pointer', color: 'var(--accent)' }} onClick={() => setShowPast(!showPast)}>
                  {showPast ? '收起' : '展开'}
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
            <button type="button" className="btn btn-cancel" onClick={onClose}>取消</button>
            <button type="submit" className="btn btn-primary">{editSession ? '保存' : '连接'}</button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default ConnectDialog;