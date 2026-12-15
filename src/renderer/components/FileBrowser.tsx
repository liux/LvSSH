import React, { useState, useEffect, useLayoutEffect, useCallback, useRef } from 'react';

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
}> = ({ message, onOk, onCancel }) => {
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
          <button className="btn btn-cancel" onClick={onCancel}>取消</button>
          <button className="btn btn-danger" onClick={onOk} autoFocus>确定</button>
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
}> = ({ title, defaultValue, placeholder, onOk, onCancel }) => {
  const [v, setV] = useState(defaultValue || '');
  const ref = useRef<HTMLInputElement>(null);
  // useLayoutEffect fires synchronously after DOM commit – no gap for focus steal
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    // Force focus even if something tries to prevent it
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
          <button className="btn btn-cancel" onClick={onCancel}>取消</button>
          <button className="btn btn-primary" onClick={submit}>确定</button>
        </div>
      </div>
    </div>
  );
};

const FileBrowser: React.FC<FileBrowserProps> = ({ sessionId, connected, onOpenEditor, onOpenMonitor, initialDirectory, compact }) => {
  const [path, setPath] = useState(initialDirectory || '/');
  const [files, setFiles] = useState<FileEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  /* context menu – f is optional (absent = background right-click) */
  const [ctx, setCtx] = useState<{ f?: FileEntry; x: number; y: number } | null>(null);

  const [prompt, setPrompt] = useState<{ title: string; dv: string; placeholder?: string } | null>(null);
  const promptCbRef = useRef<((v: string) => void) | null>(null);
  const promptKeyRef = useRef(0);

  const [confirmMsg, setConfirmMsg] = useState('');
  const confirmOkRef = useRef<(() => void) | null>(null);

  const [toast, setToast] = useState('');
  const toastTimer = useRef<NodeJS.Timeout | null>(null);
  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(''), 4000);
  }, []);

  /* close context menu on outside click / scroll */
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

  /* Execute an action directly (no deferral needed – PromptModal is async React state) */
  const executeAction = (action: string, f?: FileEntry) => {
    // Force PromptModal remount by bumping key for prompt-triggering actions
    if (['newfile', 'newdir', 'rename', 'move', 'chmod'].includes(action)) {
      promptKeyRef.current++;
    }

    // ── background actions (no file) ──
    if (!f) {
      switch (action) {
        case 'newfile':
          setPrompt({ title: '新建文件', dv: '', placeholder: '文件名' });
          promptCbRef.current = (name: string) => {
            setPrompt(null);
            if (name) window.sshAPI.sftpWriteFile(sessionId, joinPath(name), '')
              .then(() => loadDir(path))
              .catch(err => showToast('创建失败: ' + (err.message || err)));
          };
          break;
        case 'newdir':
          setPrompt({ title: '新建目录', dv: '', placeholder: '目录名' });
          promptCbRef.current = (name: string) => {
            setPrompt(null);
            if (name) window.sshAPI.sftpMkdir(sessionId, joinPath(name))
              .then(() => loadDir(path))
              .catch(err => showToast('创建失败: ' + (err.message || err)));
          };
          break;
        case 'upload':
          handleUpload();
          break;
        case 'refresh':
          loadDir(path);
          break;
        case 'copypath':
          navigator.clipboard.writeText(path).catch(() => {});
          break;
      }
      return;
    }

    // ── file-specific actions ──
    const fullPath = joinPath(f.filename);
    switch (action) {
      case 'edit':
        onOpenEditor?.(sessionId, fullPath);
        break;
      case 'download':
        handleDownload(f);
        break;
      case 'rename':
        setPrompt({ title: '重命名', dv: f.filename });
        promptCbRef.current = (newName: string) => {
          setPrompt(null);
          if (newName && newName !== f.filename) {
            const newPath = `${path}/${newName}`.replace(/\/+/g, '/');
            window.sshAPI.sftpRename(sessionId, fullPath, newPath)
              .then(() => loadDir(path))
              .catch(err => showToast('重命名失败: ' + (err.message || err)));
          }
        };
        break;
      case 'move':
        setPrompt({ title: '移动到', dv: path, placeholder: '目标目录路径' });
        promptCbRef.current = (dest: string) => {
          setPrompt(null);
          if (dest && dest !== path) {
            const destPath = `${dest}/${f.filename}`.replace(/\/+/g, '/');
            window.sshAPI.sftpRename(sessionId, fullPath, destPath)
              .then(() => loadDir(path))
              .catch(err => showToast('移动失败: ' + (err.message || err)));
          }
        };
        break;
      case 'chmod': {
        const perms = f.attrs?.mode ? ((f.attrs.mode & 0o777).toString(8)) : '???';
        setPrompt({ title: `权限 (当前: ${perms})`, dv: perms, placeholder: '八进制, 如 755' });
        promptCbRef.current = (newPerms: string) => {
          setPrompt(null);
          if (newPerms && /^[0-7]{3}$/.test(newPerms)) {
            window.sshAPI.sftpChmod(sessionId, fullPath, parseInt(newPerms, 8))
              .then(() => loadDir(path))
              .catch(err => showToast('改权限失败: ' + (err.message || err)));
          } else if (newPerms) {
            showToast('权限格式错误，请输入 3 位八进制数字 (如 755, 644)');
          }
        };
        break;
      }
      case 'newfile':
        setPrompt({ title: '新建文件', dv: '', placeholder: '文件名' });
        promptCbRef.current = (name: string) => {
          setPrompt(null);
          if (name) {
            window.sshAPI.sftpWriteFile(sessionId, joinPath(name), '')
              .then(() => loadDir(path))
              .catch(err => showToast('创建失败: ' + (err.message || err)));
          }
        };
        break;
      case 'copypath':
        navigator.clipboard.writeText(fullPath).catch(() => {});
        break;
      case 'delete':
        handleDeleteConfirm(f);
        break;
      case 'openDir':
        loadDir(fullPath);
        break;
    }
  };

  const isDir = (f: FileEntry) => {
    // Check mode bits first, fallback to longname prefix
    if (f.attrs?.mode && (f.attrs.mode & 0o40000) !== 0) return true;
    if (f.longname && f.longname.startsWith('d')) return true;
    return false;
  };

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

  /* Sync path when initialDirectory prop changes */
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
    try {
      await window.sshAPI.sftpDownload(sessionId, joinPath(f.filename));
    } catch (err) {
      console.error('Download error:', err);
    }
  };

  const handleUpload = async () => {
    try {
      const result = await window.sshAPI.sftpUpload(sessionId, path);
      if (!result.canceled) loadDir(path);
    } catch (err) {
      console.error('Upload error:', err);
    }
  };

  const handleDeleteConfirm = (f: FileEntry) => {
    if (f.filename === '.' || f.filename === '..') return;
    setConfirmMsg(`确定删除 ${f.filename}？`);
    confirmOkRef.current = () => {
      setConfirmMsg('');
      window.sshAPI.sftpDelete(sessionId, joinPath(f.filename), isDir(f))
        .then(() => loadDir(path))
        .catch(err => showToast(`删除失败: ${err.message || err}`));
    };
  };

  if (!connected) {
    return <div className="terminal-disconnected">未连接 · 先连接 SSH 会话</div>;
  }

  return (
    <div className="file-browser"
      onContextMenu={e => {
        // Only show background menu when clicking empty space, not on a file-item
        const target = e.target as HTMLElement;
        if (target.closest('.file-item') || target.closest('.file-browser-toolbar')) return;
        e.preventDefault();
        setCtx({ x: Math.min(e.clientX, window.innerWidth - 180), y: Math.min(e.clientY, window.innerHeight - 200) });
      }}>
      <div className="file-browser-toolbar">
        <button className="tb-btn" onClick={() => loadDir(path)} title="刷新">🔄</button>
        <button className="tb-btn" onClick={() => {
          const parent = path.split('/').slice(0, -1).join('/') || '/';
          loadDir(parent);
        }} title="上级目录">⬆</button>
        <input className="file-path" value={path} onChange={e => setPath(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') loadDir(path); }} />
        <button className="tb-btn" onClick={handleUpload} title="上传">📤</button>
        <button className="tb-btn" onClick={() => handleContextAction('newdir')} title="新建目录">📁+</button>
        {onOpenMonitor && <button className="tb-btn" onClick={() => onOpenMonitor(sessionId)} title="系统监控">📊</button>}
      </div>

      <div className={`file-list${compact ? ' file-list-compact' : ''}`}>
        {loading && <div style={{ textAlign: 'center', padding: 20 }}><span className="spinner" /></div>}
        {errorMsg && !loading && <div style={{ padding: 12, color: 'var(--danger)', fontSize: 13 }}>{errorMsg}</div>}
        {!loading && !errorMsg && compact ? (
          /* Compact sidebar view: only icon + filename */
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
            {/* Column headers */}
            <div className="file-item file-header">
              <span className="fi-icon"></span>
              <span className="fi-name">名称</span>
              <span className="fi-perms">权限</span>
              <span className="fi-owner">所有者</span>
              <span className="fi-size">大小</span>
              <span className="fi-date">修改时间</span>
            </div>
            {files.map(f => (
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

      {/* Context menu */}
      {ctx && ctx.f ? (
        /* ── file context menu ── */
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }}
          onClick={e => { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}>
          {!isDir(ctx.f) && canEdit(ctx.f.filename) && onOpenEditor && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('edit', ctx.f!)}>
              <span>📝</span> 编辑
            </div>
          )}
          {!isDir(ctx.f) && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('download', ctx.f!)}>
              <span>⬇</span> 下载
            </div>
          )}
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('rename', ctx.f!)}>
            <span>✏️</span> 重命名
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('move', ctx.f!)}>
            <span>📦</span> 移动
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('copypath', ctx.f!)}>
            <span>📋</span> 复制路径
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('chmod', ctx.f!)}>
            <span>🔐</span> 权限
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('newfile', ctx.f!)}>
            <span>📄+</span> 新建文件
          </div>
          {isDir(ctx.f) && ctx.f.filename !== '.' && ctx.f.filename !== '..' && (
            <div className="ctx-menu-item" onClick={() => handleContextAction('openDir', ctx.f!)}>
              <span>📂</span> 打开目录
            </div>
          )}
          <div className="ctx-sep" />
          <div className="ctx-menu-item danger" onClick={() => handleContextAction('delete', ctx.f!)}>
            <span>🗑</span> 删除
          </div>
        </div>
      ) : ctx ? (
        /* ── background (empty area) context menu ── */
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }}
          onClick={e => { e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}
          onContextMenu={e => { e.preventDefault(); e.stopPropagation(); e.nativeEvent.stopImmediatePropagation(); }}>
          <div className="ctx-menu-item" onClick={() => handleContextAction('newfile')}>
            <span>📄+</span> 新建文件
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('newdir')}>
            <span>📁+</span> 新建目录
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('upload')}>
            <span>📤</span> 上传文件
          </div>
          <div className="ctx-menu-item" onClick={() => handleContextAction('copypath')}>
            <span>📋</span> 复制当前路径
          </div>
          <div className="ctx-sep" />
          <div className="ctx-menu-item" onClick={() => handleContextAction('refresh')}>
            <span>🔄</span> 刷新
          </div>
        </div>
      ) : null}

      {/* Inline prompt modal */}
      {prompt && (
        <PromptModal
          key={promptKeyRef.current}
          title={prompt.title}
          defaultValue={prompt.dv}
          placeholder={prompt.placeholder}
          onOk={v => promptCbRef.current?.(v)}
          onCancel={() => { setPrompt(null); promptCbRef.current = null; }}
        />
      )}

      {/* Inline confirm modal */}
      {confirmMsg && (
        <ConfirmModal
          message={confirmMsg}
          onOk={() => confirmOkRef.current?.()}
          onCancel={() => { setConfirmMsg(''); confirmOkRef.current = null; }}
        />
      )}

      {/* Toast notification */}
      {toast && (
        <div className="toast">{toast}</div>
      )}
    </div>
  );
};

export default FileBrowser;