import React from 'react';

export type DownloadStatus = 'active' | 'paused' | 'done' | 'error';

export interface DownloadEntry {
  id: string;
  filename: string;
  remotePath: string;
  localPath: string;
  transferred: number;
  total: number;
  speed: number;
  status: DownloadStatus;
  errorMsg?: string;
}

interface DownloadManagerProps {
  downloads: DownloadEntry[];
  onClose: () => void;
  onCancel: (id: string) => void;
  onPause: (id: string) => void;
  onResume: (id: string) => void;
  onRemove: (id: string) => void;
  onOpenFolder: (localPath: string) => void;
}

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec < 1024) return `${bytesPerSec.toFixed(0)} B/s`;
  if (bytesPerSec < 1048576) return `${(bytesPerSec / 1024).toFixed(1)} KB/s`;
  return `${(bytesPerSec / 1048576).toFixed(1)} MB/s`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1048576) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1073741824) return `${(bytes / 1048576).toFixed(1)} MB`;
  return `${(bytes / 1073741824).toFixed(2)} GB`;
}

const DownloadManager: React.FC<DownloadManagerProps> = ({
  downloads, onClose, onCancel, onPause, onResume, onRemove, onOpenFolder
}) => {
  return (
    <div className="dialog-overlay" onClick={onClose}>
      <div className="dialog dm-dialog" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
        <div className="dm-header">
          <span className="dm-title">传输进度</span>
          <button className="dm-close-btn" onClick={onClose}>✕</button>
        </div>
        <div className="dm-list">
          {downloads.length === 0 ? (
            <div className="dm-empty">没有正在进行的传输</div>
          ) : (
            downloads.map(d => {
              const pct = d.total > 0 ? Math.min(100, Math.round((d.transferred / d.total) * 100)) : 0;
              return (
                <div key={d.id} className={`dm-item dm-${d.status}`}>
                  <div className="dm-item-info">
                    <span className="dm-filename" title={d.remotePath || d.filename}>{d.filename}</span>
                    <span className="dm-size">
                      {(d.status === 'done' || d.status === 'error') ? formatBytes(d.total) : `${formatBytes(d.transferred)} / ${formatBytes(d.total)}`}
                    </span>
                  </div>
                  {(d.status === 'active' || d.status === 'paused') && (
                    <div className="dm-progress-bar">
                      <div className={`dm-progress-fill${d.status === 'paused' ? ' dm-paused' : ''}`} style={{ width: `${pct}%` }} />
                    </div>
                  )}
                  <div className="dm-item-meta">
                    {(d.status === 'active' || d.status === 'paused') && (
                      <span className="dm-pct">{pct}%{d.status === 'paused' ? ' ⏸' : ''}</span>
                    )}
                    {d.status === 'active' && (
                      <span className="dm-speed">{formatSpeed(d.speed)}</span>
                    )}
                    {d.status === 'paused' && (
                      <span className="dm-speed">已暂停</span>
                    )}
                    {d.status === 'done' && (
                      <span className="dm-done">✓ 完成</span>
                    )}
                    {d.status === 'error' && (
                      <span className="dm-error-text">✗ {d.errorMsg || '传输失败'}</span>
                    )}
                    <span className="dm-actions">
                      {d.status === 'active' && (
                        <>
                          <button className="dm-action-btn" title="暂停" onClick={() => onPause(d.id)}>⏸</button>
                          <button className="dm-action-btn dm-action-danger" title="取消" onClick={() => onCancel(d.id)}>✕</button>
                        </>
                      )}
                      {d.status === 'paused' && (
                        <>
                          <button className="dm-action-btn" title="继续" onClick={() => onResume(d.id)}>▶</button>
                          <button className="dm-action-btn dm-action-danger" title="取消" onClick={() => onCancel(d.id)}>✕</button>
                        </>
                      )}
                      {d.status === 'done' && d.localPath && (
                        <>
                          <button className="dm-action-btn" title="打开文件所在目录" onClick={() => onOpenFolder(d.localPath)}>📂</button>
                          <button className="dm-action-btn" title="移除记录" onClick={() => onRemove(d.id)}>🗑</button>
                        </>
                      )}
                      {d.status === 'error' && (
                        <button className="dm-action-btn" title="移除记录" onClick={() => onRemove(d.id)}>🗑</button>
                      )}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};

export default DownloadManager;