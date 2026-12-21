import React, { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import { useI18n } from '../i18n';
import DownloadManager, { DownloadEntry, DownloadStatus } from './DownloadManager';

const EDITABLE_EXTS = new Set([
  '.txt', '.log', '.cfg', '.conf', '.ini', '.yaml', '.yml', '.json', '.xml',
  '.html', '.htm', '.css', '.js', '.ts', '.jsx', '.tsx', '.py', '.rb', '.pl',
  '.php', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.go', '.rs', '.swift',
  '.kt', '.scala', '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.sql',
  '.md', '.markdown', '.env', '.gitignore', '.dockerignore', '.properties',
  '.toml', '.lock', '.vue', '.svelte', '.lua', '.r', '.m', '.mm',
]);

function canEdit(name: string): boolean {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase();
  return EDITABLE_EXTS.has(ext);
}

interface FileEntry {
  filename: string;
  longname: string;
  attrs: { size: number; uid: number; gid: number; mode: number; mtime: number };
}

interface FileBrowserProps {
  sessionId: string;
  connected: boolean;
  onOpenEditor?: (sessionId: string, remotePath: string) => void;
  onOpenMonitor?: (sessionId: string) => void;
  initialDirectory?: string;
  compact?: boolean;
}

/* ── inline confirm modal ── */
const ConfirmModal: React.FC<{
  message: string;
  onOk: () => void;
  onCancel: () => void;
  okText?: string;
  cancelText?: string;
}> = ({ message, onOk, onCancel, okText, cancelText }) => {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Enter') onOk();
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [onOk, onCancel]);
  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog prompt-dialog" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
        <div style={{ marginBottom: 16, fontSize: 14, lineHeight: 1.5 }}>{message}</div>
        <div className="dialog-actions">
          <button className="btn btn-cancel" onClick={onCancel}>{cancelText}</button>
          <button className="btn btn-danger" onClick={onOk} autoFocus>{okText}</button>
        </div>
      </div>
    </div>
  );
};

/* ── inline prompt modal ── */
const PromptModal: React.FC<{
  title: string;
  defaultValue?: string;
  placeholder?: string;
  onOk: (value: string) => void;
  onCancel: () => void;
  okText?: string;
  cancelText?: string;
}> = ({ title, defaultValue, placeholder, onOk, onCancel, okText, cancelText }) => {
  const [v, setV] = useState(defaultValue || '');
  const ref = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    el.select();
  }, []);
  const submit = () => { onOk(v || defaultValue || ''); };
  return (
    <div className="dialog-overlay" onClick={onCancel}>
      <div className="dialog prompt-dialog" onClick={e => e.stopPropagation()} onMouseDown={e => e.stopPropagation()}>
        <div style={{ fontWeight: 600, marginBottom: 10, fontSize: 15 }}>{title}</div>
        <input
          ref={ref}
          className="prompt-input"
          value={v}
          onChange={e => setV(e.target.value)}
          placeholder={placeholder}
          autoFocus
          onMouseDown={e => e.stopPropagation()}
          onKeyDown={e => { if (e.key === 'Enter') submit(); if (e.key === 'Escape') onCancel(); }}
        />
        <div className="dialog-actions" style={{ marginTop: 14 }}>
          <button className="btn btn-cancel" onClick={onCancel}>{cancelText}</button>
          <button className="btn btn-primary" onClick={submit}>{okText}</button>
        </div>
      </div>
    </div>
  );
};

const FileBrowser: React.FC<FileBrowserProps> = ({ sessionId, connected, onOpenEditor, onOpenMonitor, initialDirectory, compact }) => {
  const { t } = useI18n();
  const [path, setPath] = useState(initialDirectory || '/');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  type SortKey = 'name' | 'perms' | 'owner' | 'size' | 'date';
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [ctx, setCtx] = useState<{ f?: FileEntry; x: number; y: number } | null>(null);

  const [prompt, setPrompt] = useState<{ title: string; dv: string; placeholder?: string } | null>(null);
  const promptCbRef = useRef<((v: string) => void) | null>(null);
  const promptKeyRef = useRef(0);

  const [confirmMsg, setConfirmMsg] = useState('');
  const confirmOkRef = useRef<(() => void) | null>(null);

  const [toast, setToast] = useState('');
  const [toastType, setToastType] = useState<'success' | ''>('');
  const toastTimer = useRef<NodeJS.Timeout | null>(null);
  const showToast = useCallback((msg: string, type?: 'success') => {
    setToast(msg);
    setToastType(type || '');
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => { setToast(''); setToastType(''); }, 4000);
  }, []);

  /* ── Download progress ── */
  const [downloads, setDownloads] = useState<Map<string, DownloadEntry>>(new Map());
  const [showDownloadMgr, setShowDownloadMgr] = useState(false);

  useEffect(() => {
    const cleanup = window.sshAPI.onDownloadProgress((data) => {
      setDownloads(prev => {
        const next = new Map(prev);
        const existing = next.get(data.transferId);
        if (!existing) return prev;
        next.set(data.transferId, {
          ...existing,
          transferred: data.transferred,
          total: data.total,
          speed: data.speed,
          localPath: data.localPath || existing.localPath,
        });
        return next;
      });
    });
    return cleanup;
  }, []);

  const handleCancelTransfer = (transferId: string) => {
    setConfirmMsg('确定要取消这个传输吗？已传输的部分将被丢弃。');
    confirmOkRef.current = () => {
      setConfirmMsg('');
      window.sshAPI.cancelTransfer(transferId);
    };
  };

  const handlePauseTransfer = (transferId: string) => {
    window.sshAPI.pauseTransfer(transferId);
    setDownloads(prev => {
      const next = new Map(prev);
      const cur = next.get(transferId);
      if (cur) next.set(transferId, { ...cur, status: 'paused' });
      return next;
    });
  };

  const handleResumeTransfer = (transferId: string) => {
    window.sshAPI.resumeTransfer(transferId);
    setDownloads(prev => {
      const next = new Map(prev);
      const cur = next.get(transferId);
      if (cur) next.set(transferId, { ...cur, status: 'active' });
      return next;
    });
  };

  const handleRemoveRecord = (transferId: string) => {
    setConfirmMsg('确定要删除这条传输记录吗？（不会删除已下载的文件）');
    confirmOkRef.current = () => {
      setConfirmMsg('');
      setDownloads(prev => {
        const next = new Map(prev);
        next.delete(transferId);
        return next;
      });
    };
  };

  const handleOpenFolder = (localPath: string) => {
    window.sshAPI.openFolder(localPath);
  };

  useEffect(() => {
    if (!ctx) return;
    const close = () => setCtx(null);
    const onScroll = () => setCtx(null);
    document.addEventListener('click', close);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('click', close);
      window.removeEventListener('scroll', onScroll, true);
    };
  }, [ctx]);

  const executeAction = (action: string, f?: FileEntry) => {
    if (['newfile', 'newdir', 'rename', 'move', 'chmod'].includes(action)) {
      promptKeyRef.current++;
    }

    if (!f) {
      switch (action) {
        case 'newfile':
          setPrompt({ title: t('file.prompt.newfile'), dv: '', placeholder: t('file.prompt.filename') });
          promptCbRef.current = (name: string) => {
            setPrompt(null);
            if (name) window.sshAPI.sftpWriteFile(sessionId, joinPath(name), '')
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.createFail')}: ` + (err.message || err)));
          };
          break;
        case 'newdir':
          setPrompt({ title: t('file.prompt.newdir'), dv: '', placeholder: t('file.prompt.dirname') });
          promptCbRef.current = (name: string) => {
            setPrompt(null);
            if (name) window.sshAPI.sftpMkdir(sessionId, joinPath(name))
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.createFail')}: ` + (err.message || err)));
          };
          break;
        case 'upload': handleUpload(); break;
        case 'refresh': loadDir(path); break;
        case 'copypath': navigator.clipboard.writeText(path).catch(() => {}); break;
      }
      return;
    }

    const fullPath = joinPath(f.filename);
    switch (action) {
      case 'edit': onOpenEditor?.(sessionId, fullPath); break;
      case 'download': handleDownload(f); break;
      case 'rename':
        setPrompt({ title: t('file.prompt.rename'), dv: f.filename });
        promptCbRef.current = (newName: string) => {
          setPrompt(null);
          if (newName && newName !== f.filename) {
            const newPath = `${path}/${newName}`.replace(/\/+/g, '/');
            window.sshAPI.sftpRename(sessionId, fullPath, newPath)
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.renameFail')}: ` + (err.message || err)));
          }
        };
        break;
      case 'move':
        setPrompt({ title: t('file.prompt.move'), dv: path, placeholder: t('file.prompt.move.hint') });
        promptCbRef.current = (dest: string) => {
          setPrompt(null);
          if (dest && dest !== path) {
            const destPath = `${dest}/${f.filename}`.replace(/\/+/g, '/');
            window.sshAPI.sftpRename(sessionId, fullPath, destPath)
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.moveFail')}: ` + (err.message || err)));
          }
        };
        break;
      case 'chmod': {
        const perms = f.attrs?.mode ? ((f.attrs.mode & 0o777).toString(8)) : '???';
        setPrompt({ title: `${t('file.prompt.chmod')}${perms})`, dv: perms, placeholder: t('file.prompt.chmod.hint') });
        promptCbRef.current = (newPerms: string) => {
          setPrompt(null);
          if (newPerms && /^[0-7]{3}$/.test(newPerms)) {
            window.sshAPI.sftpChmod(sessionId, fullPath, parseInt(newPerms, 8))
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.chmodFail')}: ` + (err.message || err)));
          } else if (newPerms) {
            showToast(t('file.toast.chmodFormat'));
          }
        };
        break;
      }
      case 'newfile':
        setPrompt({ title: t('file.prompt.newfile'), dv: '', placeholder: t('file.prompt.filename') });
        promptCbRef.current = (name: string) => {
          setPrompt(null);
          if (name) {
            window.sshAPI.sftpWriteFile(sessionId, joinPath(name), '')
              .then(() => loadDir(path))
              .catch(err => showToast(`${t('file.toast.createFail')}: ` + (err.message || err)));
          }
        };
        break;
      case 'copypath': navigator.clipboard.writeText(fullPath).catch(() => {}); break;
      case 'delete': handleDeleteConfirm(f); break;
      case 'openDir': loadDir(fullPath); break;
    }
  };

  const isDir = (f: FileEntry) => {
    if (f.attrs?.mode && (f.attrs.mode & 0o40000) !== 0) return true;
    if (f.longname && f.longname.startsWith('d')) return true;
    return false;
  };

  const sortedFiles = useMemo(() => {
    const dirMul = sortDir === 'asc' ? 1 : -1;
    return [...files].sort((a, b) => {
      const ad = isDir(a);
      const bd = isDir(b);
      if (ad && !bd) return -1;
      if (!ad && bd) return 1;
      let r = 0;
      switch (sortKey) {
        case 'name':
          r = (a.filename || '').localeCompare(b.filename || '');
          break;
        case 'perms':
          r = (a.attrs?.mode ?? 0) - (b.attrs?.mode ?? 0);
          break;
        case 'owner':
          r = (a.attrs?.uid ?? -1) - (b.attrs?.uid ?? -1) || (a.attrs?.gid ?? -1) - (b.attrs?.gid ?? -1);
          break;
        case 'size':
          r = (a.attrs?.size ?? 0) - (b.attrs?.size ?? 0);
          break;
        case 'date':
          r = (a.attrs?.mtime ?? 0) - (b.attrs?.mtime ?? 0);
          break;
      }
      return r * dirMul;
    });
  }, [files, sortKey, sortDir]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir('asc');
    }
  };

  const sortIndicator = (key: SortKey) =>
    sortKey === key ? (
      <span className="sort-indicator">{sortDir === 'asc' ? '▲' : '▼'}</span>
    ) : null;

  const joinPath = (seg: string) => `${path}/${seg}`.replace(/\/+/g, '/');

  const formatSize = (size: number) => {
    if (size < 1024) return `${size} B`;
    if (size < 1048576) return `${(size / 1024).toFixed(1)} KB`;
    if (size < 1073741824) return `${(size / 1048576).toFixed(1)} MB`;
    return `${(size / 1073741824).toFixed(2)} GB`;
  };

  const formatPerms = (mode: number) => {
    const m = mode & 0o170000;
    let type = '-';
    if (m === 0o040000) type = 'd';
    else if (m === 0o120000) type = 'l';
    else if (m === 0o020000) type = 'c';
    else if (m === 0o060000) type = 'b';
    else if (m === 0o010000) type = 'p';
    else if (m === 0o140000) type = 's';
    const rwx = (mask: number, specialBit: number, xChar: string) => {
      const r = (mode & mask) ? 'r' : '-';
      const w = (mode & (mask >> 1)) ? 'w' : '-';
      let x = '-';
      if (mode & specialBit) {
        x = (mode & (mask >> 2)) ? xChar : xChar.toUpperCase();
      } else {
        x = (mode & (mask >> 2)) ? 'x' : '-';
      }
      return r + w + x;
    };
    return type + rwx(0o400, 0o4000, 's') + rwx(0o40, 0o2000, 's') + rwx(0o4, 0o1000, 't');
  };

  const formatDate = (mtime: number) => {
    if (!mtime) return '-';
    const d = new Date(mtime * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const formatOwner = (f: FileEntry) => {
    const uid = f.attrs?.uid;
    const gid = f.attrs?.gid;
    if (uid === undefined && gid === undefined) return '-';
    return `${uid ?? '?'}:${gid ?? '?'}`;
  };

  const loadDir = useCallback(async (dirPath: string) => {
    if (!connected || !sessionId) return;
    setLoading(true);
    setErrorMsg('');
    try {
      const list = await window.sshAPI.sftpList(sessionId, dirPath);
      list.sort((a, b) => {
        const ad = (a.attrs?.mode & 0o40000) !== 0;
        const bd = (b.attrs?.mode & 0o40000) !== 0;
        if (ad && !bd) return -1;
        if (!ad && bd) return 1;
        return (a.filename || '').localeCompare(b.filename || '');
      });
      setFiles(list);
      setPath(dirPath);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to list directory');
    } finally {
      setLoading(false);
    }
  }, [connected, sessionId]);

  useEffect(() => {
    if (connected) loadDir(initialDirectory || '/');
  }, [connected, sessionId]); // eslint-disable-line

  useEffect(() => {
    if (initialDirectory && initialDirectory !== path) {
      setPath(initialDirectory);
      if (connected) loadDir(initialDirectory);
    }
  }, [initialDirectory]); // eslint-disable-line

  const handleClick = (f: FileEntry) => {
    if (isDir(f) && f.filename !== '.' && f.filename !== '..') {
      loadDir(joinPath(f.filename));
    }
  };

  const handleDoubleClick = (f: FileEntry) => {
    if (isDir(f)) return;
    const full = joinPath(f.filename);
    if (canEdit(f.filename) && onOpenEditor) {
      onOpenEditor(sessionId, full);
    } else {
      handleDownload(f);
    }
  };

  const handleContextMenu = (e: React.MouseEvent, f: FileEntry) => {
    e.preventDefault();
    e.stopPropagation();
    setCtx({ f, x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 280) });
  };

  const handleContextAction = (action: string, f?: FileEntry) => {
    setCtx(null);
    executeAction(action, f);
  };

  const handleDownload = async (f: FileEntry) => {
    const id = crypto.randomUUID();
    const remotePath = joinPath(f.filename);
    const entry: DownloadEntry = {
      id, filename: f.filename, remotePath, localPath: '',
      transferred: 0, total: f.attrs?.size || 0, speed: 0, status: 'active',
    };
    setDownloads(prev => new Map(prev).set(id, entry));
    try {
      const result = await window.sshAPI.sftpDownload(sessionId, remotePath, id);
      if (result.canceled) {
        setDownloads(prev => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
      } else {
        setDownloads(prev => {
          const next = new Map(prev);
          const cur = next.get(id);
          if (cur) next.set(id, { ...cur, status: 'done' });
          return next;
        });
        showToast(`下载完成: ${f.filename}`, 'success');
      }
    } catch (err: any) {
      setDownloads(prev => {
        const next = new Map(prev);
        const cur = next.get(id);
        if (cur) next.set(id, { ...cur, status: 'error', errorMsg: err.message || String(err) });
        return next;
      });
      showToast(`下载失败: ${f.filename}`);
    }
  };

  const handleUpload = async () => {
    const id = crypto.randomUUID();
    const entry: DownloadEntry = {
      id, filename: '(上传中...)', remotePath: '', localPath: '',
      transferred: 0, total: 0, speed: 0, status: 'active',
    };
    setDownloads(prev => new Map(prev).set(id, entry));
    try {
      const result = await window.sshAPI.sftpUpload(sessionId, path, id);
      if (result.canceled) {
        setDownloads(prev => {
          const next = new Map(prev);
          next.delete(id);
          return next;
        });
      } else {
        const fn = result.remotePath?.split('/').pop() || '';
        setDownloads(prev => {
          const next = new Map(prev);
          const cur = next.get(id);
          if (cur) next.set(id, { ...cur, filename: fn, remotePath: result.remotePath || '', status: 'done' });
          return next;
        });
        showToast(`上传完成: ${fn}`, 'success');
        loadDir(path);
      }
    } catch (err: any) {
      setDownloads(prev => {
        const next = new Map(prev);
        const cur = next.get(id);
        if (cur) next.set(id, { ...cur, status: 'error', errorMsg: err.message || String(err) });
        return next;
      });
      showToast(`上传失败`);
    }
  };

  const handleDeleteConfirm = (f: FileEntry) => {
    if (f.filename === '.' || f.filename === '..') return;
    setConfirmMsg(`${t('file.confirm.delete')} ${f.filename}?`);
    confirmOkRef.current = () => {
      setConfirmMsg('');
      window.sshAPI.sftpDelete(sessionId, joinPath(f.filename), isDir(f))
        .then(() => loadDir(path))
        .catch(err => showToast(`${t('file.toast.deleteFail')}: ${err.message || err}`));
    };
  };

  if (!connected) {
    return <div className="terminal-disconnected">{t('filebrowser.disconnected')}</div>;
  }

  return (
    <div className="file-browser"
      onContextMenu={e => {
        const target = e.target as HTMLElement;
        if (target.closest('.file-item') || target.closest('.file-browser-toolbar')) return;
        e.preventDefault();
        setCtx({ x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 200) });
      }}>
      <div className="file-browser-toolbar">
        <button className="tb-btn" onClick={() => loadDir(path)} title={t('filebrowser.refresh')}>🔄</button>
        <button className="tb-btn" onClick={() => {
          const parent = path.split('/').slice(0, -1).join('/') || '/';
          loadDir(parent);
        }} title={t('filebrowser.parent')}>⬆</button>
        <input className="file-path" value={path} onChange={e => setPath(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') loadDir(path); }} />
        <button className="tb-btn" onClick={handleUpload} title={t('filebrowser.upload')}>📤</button>
        <button className="tb-btn" onClick={() => handleContextAction('newdir')} title={t('filebrowser.newdir')}>📁+</button>
        {onOpenMonitor && <button className="tb-btn" onClick={() => onOpenMonitor(sessionId)} title={t('filebrowser.monitor')}>📊</button>}
        <button className="tb-btn dm-indicator" onClick={() => setShowDownloadMgr(true)} title="传输进度">
          ⬇{(Array.from(downloads.values()).filter(d => d.status === 'active').length || null) && <span className="dm-badge">{Array.from(downloads.values()).filter(d => d.status === 'active').length}</span>}
        </button>
      </div>

      <div className={`file-list${compact ? ' file-list-compact' : ''}`}>
        {loading && <div style={{ textAlign: 'center', padding: 20 }}><span className="spinner" /></div>}
        {errorMsg && !loading && <div style={{ padding: 12, color: 'var(--danger)', fontSize: 13 }}>{errorMsg}</div>}
        {!loading && !errorMsg && compact ? (
          files.map(f => (
            <div
              key={f.filename}
              className="file-item-compact"
              onClick={() => handleClick(f)}
              onDoubleClick={() => handleDoubleClick(f)}
              onContextMenu={e => handleContextMenu(e, f)}
            >
              <span className="fi-icon">{isDir(f) ? '📁' : (f.attrs?.mode && (f.attrs.mode & 0o100) ? '⚡' : '📄')}</span>
              <span className="fi-name">{f.filename}</span>
            </div>
          ))
        ) : !loading && !errorMsg && (
          <>
            <div className="file-item file-header">
              <span className="fi-icon"></span>
              <span className="fi-name sortable" onClick={() => toggleSort('name')}>{t('file.col.name')}{sortIndicator('name')}</span>
              <span className="fi-perms sortable" onClick={() => toggleSort('perms')}>{t('file.col.perms')}{sortIndicator('perms')}</span>
              <span className="fi-owner sortable" onClick={() => toggleSort('owner')}>{t('file.col.owner')}{sortIndicator('owner')}</span>
              <span className="fi-size sortable" onClick={() => toggleSort('size')}>{t('file.col.size')}{sortIndicator('size')}</span>
              <span className="fi-date sortable" onClick={() => toggleSort('date')}>{t('file.col.date')}{sortIndicator('date')}</span>
            </div>
            {sortedFiles.map(f => (
              <div
                key={f.filename}
                className="file-item"
                onClick={() => handleClick(f)}
                onDoubleClick={() => handleDoubleClick(f)}
                onContextMenu={e => handleContextMenu(e, f)}
              >
                <span className="fi-icon">{isDir(f) ? '📁' : (f.attrs?.mode && (f.attrs.mode & 0o100) ? '⚡' : '📄')}</span>
                <span className="fi-name">{f.filename}</span>
                <span className="fi-perms">{f.attrs?.mode ? formatPerms(f.attrs.mode) : '-'}</span>
                <span className="fi-owner">{formatOwner(f)}</span>
                <span className="fi-size">{!isDir(f) ? formatSize(f.attrs?.size || 0) : '-'}</span>
                <span className="fi-date">{formatDate(f.attrs?.mtime)}</span>
              </div>
            ))}
          </>
        )}
      </div>

      {ctx && ctx.f ? (
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }}
          onClick={e => { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}>
          {!isDir(ctx.f) && canEdit(ctx.f.filename) && onOpenEditor && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('edit', ctx.f!)}>
              <span>📝</span> {t('file.menu.edit')}
            </div>
          )}
          {!isDir(ctx.f) && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('download', ctx.f!)}>
              <span>⬇</span> {t('file.menu.download')}
            </div>
          )}
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('rename', ctx.f!)}>
            <span>✏️</span> {t('file.menu.rename')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('move', ctx.f!)}>
            <span>📦</span> {t('file.menu.move')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('copypath', ctx.f!)}>
            <span>📋</span> {t('file.menu.copypath')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('chmod', ctx.f!)}>
            <span>🔐</span> {t('file.menu.chmod')}
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('newfile', ctx.f!)}>
            <span>📄+</span> {t('file.menu.newfile')}
          </div>
          {isDir(ctx.f) && ctx.f.filename !== '.' && ctx.f.filename !== '..' && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('openDir', ctx.f!)}>
              <span>📂</span> {t('file.menu.opendir')}
            </div>
          )}
          <div className="ctx-sep" />
          <div className="ctx-menu-item danger" onClick={() => handleContextAction('delete', ctx.f!)}>
            <span>🗑</span> {t('file.menu.delete')}
          </div>
        </div>
      ) : ctx ? (
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }}
          onClick={e => { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}>
          <div className="ctx-menu-item" onClick={() => handleContextAction('newfile')}>
            <span>📄+</span> {t('file.menu.bg.newfile')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('newdir')}>
            <span>📁+</span> {t('file.menu.bg.newdir')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('upload')}>
            <span>📤</span> {t('file.menu.bg.upload')}
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('copypath')}>
            <span>📋</span> {t('file.menu.bg.copypath')}
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('refresh')}>
            <span>🔄</span> {t('file.menu.bg.refresh')}
          </div>
        </div>
      ) : null}

      {prompt && (
        <PromptModal
          key={promptKeyRef.current}
          title={prompt.title}
          defaultValue={prompt.dv}
          placeholder={prompt.placeholder}
          onOk={v => promptCbRef.current?.(v)}
          onCancel={() => { setPrompt(null); promptCbRef.current = null; }}
          okText={t('dialog.confirm')}
          cancelText={t('dialog.cancel')}
        />
      )}

      {toast && (
        <div className={`toast${toastType === 'success' ? ' toast-success' : ''}`}>{toast}</div>
      )}

      {showDownloadMgr && (
        <DownloadManager
          downloads={Array.from(downloads.values())}
          onClose={() => setShowDownloadMgr(false)}
          onCancel={handleCancelTransfer}
          onPause={handlePauseTransfer}
          onResume={handleResumeTransfer}
          onRemove={handleRemoveRecord}
          onOpenFolder={handleOpenFolder}
        />
      )}

      {confirmMsg && (
        <ConfirmModal
          message={confirmMsg}
          onOk={() => confirmOkRef.current?.()}
          onCancel={() => { setConfirmMsg(''); confirmOkRef.current = null; }}
          okText={t('dialog.confirm')}
          cancelText={t('dialog.cancel')}
        />
      )}
    </div>
  );
};

export default FileBrowser;