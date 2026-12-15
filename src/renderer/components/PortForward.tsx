import React, { useState } from 'react';
import { useI18n } from '../i18n';

interface ForwardRule {
  id: string;
  type: 'local' | 'remote';
  bindHost: string;
  bindPort: number;
  remoteHost: string;
  remotePort: number;
  active: boolean;
}

interface PortForwardProps {
  sessionId: string;
  connected: boolean;
}

const PortForward: React.FC<PortForwardProps> = ({ sessionId, connected }) => {
  const { t } = useI18n();
  const [type, setType] = useState<'local' | 'remote'>('local');
  const [bindHost, setBindHost] = useState('127.0.0.1');
  const [bindPort, setBindPort] = useState(8080);
  const [remoteHost, setRemoteHost] = useState('localhost');
  const [remotePort, setRemotePort] = useState(80);
  const [rules, setRules] = useState<ForwardRule[]>([]);

  const handleStart = async () => {
    if (!connected) return;
    try {
      const result = await window.sshAPI.startForward(sessionId, {
        type,
        bindHost,
        bindPort,
        remoteHost,
        remotePort,
      });
      setRules(prev => [...prev, {
        id: result.id,
        type,
        bindHost,
        bindPort,
        remoteHost,
        remotePort,
        active: true,
      }]);
    } catch (err: any) {
      alert('Port forward failed: ' + (err.message || err));
    }
  };

  const handleStop = async (id: string) => {
    await window.sshAPI.stopForward(sessionId, id);
    setRules(prev => prev.filter(r => r.id !== id));
  };

  if (!connected) {
    return <div className="terminal-disconnected">{t('filebrowser.disconnected')}</div>;
  }

  return (
    <div className="forward-panel">
      <h3>🔗 Port Forwarding / Tunnel</h3>

      <div className="form-row">
        <div className="form-group">
          <label>Forward Type</label>
          <select value={type} onChange={e => setType(e.target.value as any)}>
            <option value="local">{t('forward.local')}</option>
            <option value="remote">{t('forward.remote')}</option>
          </select>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>{t('forward.bindHost')}</label>
          <input value={bindHost} onChange={e => setBindHost(e.target.value)} />
        </div>
        <div className="form-group">
          <label>{t('forward.bindPort')}</label>
          <input type="number" value={bindPort} onChange={e => setBindPort(Number(e.target.value))} />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>{t('forward.remoteHost')}</label>
          <input value={remoteHost} onChange={e => setRemoteHost(e.target.value)} />
        </div>
        <div className="form-group">
          <label>{t('forward.remotePort')}</label>
          <input type="number" value={remotePort} onChange={e => setRemotePort(Number(e.target.value))} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" onClick={handleStart}>{t('forward.add')}</button>
      </div>

      {type === 'local' && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -4 }}>
          {t('forward.local')}: {bindHost}:{bindPort} → {remoteHost}:{remotePort}
        </div>
      )}
      {type === 'remote' && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -4 }}>
          {t('forward.remote')}: {bindHost}:{bindPort} → {remoteHost}:{remotePort}
        </div>
      )}

      {rules.length > 0 && (
        <div className="forward-rules">
          <h4 style={{ fontSize: 14, fontWeight: 500 }}>{t('forward.add')} ({rules.length})</h4>
          {rules.map(r => (
            <div key={r.id} className="forward-rule">
              <span className={`status ${r.active ? 'active' : ''}`} />
              <span>{r.type === 'local' ? 'L' : 'R'}</span>
              <span>{r.bindHost}:{r.bindPort}</span>
              <span>→</span>
              <span>{r.remoteHost}:{r.remotePort}</span>
              <button className="close-btn" onClick={() => handleStop(r.id)}>✕</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default PortForward;