import React, { useState } from 'react';
import { useI18n } from '../i18n';

interface KeyManagerProps {
  onClose: () => void;
}

const KeyManager: React.FC<KeyManagerProps> = ({ onClose }) => {
  const { t } = useI18n();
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
      alert(t('key.generate') + ' failed');
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog" onClick={e => e.stopPropagation()}>
        <h2>🔑 {t('key.title')}</h2>

        {result ? (
          <div>
            <div style={{ padding: 16, background: 'var(--bg-primary)', borderRadius: 8, marginBottom: 16 }}>
              <div style={{ color: 'var(--success)', fontWeight: 600, marginBottom: 8 }}>✅ {t('key.saved')}</div>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
                <div>Private: {result.privateKeyPath}</div>
                <div>{t('key.public')}: {result.publicKeyPath}</div>
              </div>
            </div>
            <div className="dialog-actions">
              <button className="btn btn-primary" onClick={onClose}>{t('dialog.ok')}</button>
            </div>
          </div>
        ) : (
          <div className="key-manager">
            <div className="form-group">
              <label>{t('key.type')}</label>
              <select value={keyType} onChange={e => setKeyType(e.target.value as any)}>
                <option value="ed25519">Ed25519 ({t('quick.btn.add')}) - safe, fast</option>
                <option value="rsa">RSA 4096 - compatible</option>
              </select>
            </div>

            <div className="form-group">
              <label>{t('key.passphrase')}</label>
              <input type="password" value={passphrase} onChange={e => setPassphrase(e.target.value)} placeholder="encrypt private key" />
            </div>

            <div className="form-group">
              <label>{t('key.comment')}</label>
              <input type="text" value={comment} onChange={e => setComment(e.target.value)} placeholder="user@host" />
            </div>

            <div className="dialog-actions">
              <button className="btn btn-cancel" onClick={onClose}>{t('key.btn.close')}</button>
              <button className="btn btn-primary" onClick={handleGenerate} disabled={generating}>
                {generating ? <><span className="spinner" /> {t('key.btn.generate')}...</> : t('key.btn.generate')}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default KeyManager;