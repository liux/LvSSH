import React, { useState } from 'react';

interface KeyManagerProps {
  onClose: () => void;
}

const KeyManager: React.FC<KeyManagerProps> = ({ onClose }) => {
  const [keyType, setKeyType] = useState<'rsa' | 'ed25519'>('ed25519');
  const [passphrase, setPassphrase] = useState('');
  const [comment, setComment] = useState('');
  const [generating, setGenerating] = useState(false);
  const [result, setResult] = useState<{ privateKeyPath: string; publicKeyPath: string } | null>(null);

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      const res = await window.sshAPI.generateKey({
        type: keyType,
        passphrase: passphrase || undefined,
        comment: comment || undefined,
      });
      if (!res.canceled && res.privateKeyPath) {
        setResult({ privateKeyPath: res.privateKeyPath, publicKeyPath: res.publicKeyPath });
      }
    } catch (err) {
      console.error('Key generation error:', err);
      alert('密钥生成失败');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog" onClick={e => e.stopPropagation()}>
        <h2>🔑 SSH 密钥管理</h2>

        {result ? (
          <div>
            <div style={{ padding: 16, background: 'var(--bg-primary)', borderRadius: 8, marginBottom: 16 }}>
              <div style={{ color: 'var(--success)', fontWeight: 600, marginBottom: 8 }}>✅ 密钥已生成</div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <div>私钥: {result.privateKeyPath}</div>
                <div>公钥: {result.publicKeyPath}</div>
              </div>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text-muted)', marginBottom: 16 }}>
              将公钥内容追加到目标服务器的 <code style={{ background: 'var(--bg-primary)', padding: '2px 6px', borderRadius: 3 }}>~/.ssh/authorized_keys</code> 即可免密登录。
            </div>
            <div className="dialog-actions">
              <button className="btn btn-primary" onClick={onClose}>完成</button>
            </div>
          </div>
        ) : (
          <div className="key-manager">
            <div className="form-group">
              <label>密钥类型</label>
              <select value={keyType} onChange={e => setKeyType(e.target.value as any)}>
                <option value="ed25519">Ed25519 (推荐) - 安全、快速</option>
                <option value="rsa">RSA 4096 - 兼容性好</option>
              </select>
            </div>

            <div className="form-group">
              <label>密钥密码 (可选，留空则不设密码)</label>
              <input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)} placeholder="加密私钥" />
            </div>

            <div className="form-group">
              <label>注释 (通常为 email)</label>
              <input type="text" value={comment} onChange={e => setComment(e.target.value)} placeholder="user@host" />
            </div>

            <div className="dialog-actions">
              <button className="btn btn-cancel" onClick={onClose}>取消</button>
              <button className="btn btn-primary" onClick={handleGenerate} disabled={generating}>
                {generating ? <><span className="spinner" /> 生成中...</> : '生成密钥'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default KeyManager;