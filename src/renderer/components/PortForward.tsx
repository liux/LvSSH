import React, { useState } from 'react';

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
      alert('端口转发启动失败: ' + (err.message || err));
    }
  };

  const handleStop = async (id: string) => {
    await window.sshAPI.stopForward(sessionId, id);
    setRules(prev => prev.filter(r => r.id !== id));
  };

  if (!connected) {
    return <div className="terminal-disconnected">未连接 · 先连接 SSH 会话</div>;
  }

  return (
    <div className="forward-panel">
      <h3>端口转发 / 隧道</h3>

      <div className="form-row">
        <div className="form-group">
          <label>转发类型</label>
          <select value={type} onChange={e => setType(e.target.value as any)}>
            <option value="local">本地转发 (Local)</option>
            <option value="remote">远程转发 (Remote)</option>
          </select>
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>监听地址</label>
          <input value={bindHost} onChange={e => setBindHost(e.target.value)} />
        </div>
        <div className="form-group">
          <label>监听端口</label>
          <input type="number" value={bindPort} onChange={e => setBindPort(Number(e.target.value))} />
        </div>
      </div>

      <div className="form-row">
        <div className="form-group">
          <label>目标地址</label>
          <input value={remoteHost} onChange={e => setRemoteHost(e.target.value)} />
        </div>
        <div className="form-group">
          <label>目标端口</label>
          <input type="number" value={remotePort} onChange={e => setRemotePort(Number(e.target.value))} />
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <button className="btn btn-primary" onClick={handleStart}>启动转发</button>
      </div>

      {type === 'local' && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -4 }}>
          启动后，本机 {bindHost}:{bindPort} → 远程 {remoteHost}:{remotePort}
        </div>
      )}
      {type === 'remote' && (
        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: -4 }}>
          启动后，远程 {bindHost}:{bindPort} → 本机 {remoteHost}:{remotePort}
        </div>
      )}

      {rules.length > 0 && (
        <div className="forward-rules">
          <h4 style={{ fontSize: 14, fontWeight: 500 }}>活动转发</h4>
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

      <div style={{ marginTop: 'auto', padding: 12, background: 'var(--bg-surface)', borderRadius: 8, fontSize: 13, color: 'var(--text-muted)' }}>
        <div><strong>本地转发：</strong>把远程端口映射到本地。示例：转发远程 3306 到本地，用本地工具连 <code>127.0.0.1:3306</code></div>
        <div style={{ marginTop: 8 }}><strong>远程转发：</strong>把本地端口暴露给远程。示例：让远程服务器访问你本机的 3000 端口</div>
        <div style={{ marginTop: 8 }}><strong>动态转发：</strong>后续版本支持 SOCKS5 代理</div>
      </div>
    </div>
  );
};

export default PortForward;