import React, { useState, useEffect, useRef, useCallback } from 'react';

interface FileEditorProps {
  sessionId: string;
  remotePath: string;
  connected: boolean;
}

const EDITABLE_EXTENSIONS = new Set([
  '.txt', '.log', '.cfg', '.conf', '.ini', '.yaml', '.yml', '.json', '.xml',
  '.html', '.htm', '.css', '.js', '.ts', '.jsx', '.tsx', '.py', '.rb', '.pl',
  '.php', '.java', '.c', '.cpp', '.h', '.hpp', '.cs', '.go', '.rs', '.swift',
  '.kt', '.scala', '.sh', '.bash', '.zsh', '.bat', '.cmd', '.ps1', '.sql',
  '.md', '.markdown', '.env', '.gitignore', '.dockerignore', '.properties',
  '.toml', '.lock', '.vue', '.svelte', '.lua', '.r', '.m', '.mm',
]);

const EXT_TO_LANG: Record<string, string> = {
  '.js': 'javascript', '.ts': 'typescript', '.jsx': 'javascript', '.tsx': 'typescript',
  '.py': 'python', '.rb': 'ruby', '.java': 'java', '.c': 'c', '.cpp': 'cpp',
  '.h': 'c', '.hpp': 'cpp', '.cs': 'csharp', '.go': 'go', '.rs': 'rust',
  '.sh': 'bash', '.bash': 'bash', '.zsh': 'bash', '.bat': 'batch',
  '.json': 'json', '.xml': 'xml', '.html': 'html', '.css': 'css',
  '.yaml': 'yaml', '.yml': 'yaml', '.sql': 'sql', '.md': 'markdown',
  '.php': 'php', '.swift': 'swift', '.kt': 'kotlin', '.lua': 'lua',
  '.toml': 'toml', '.ini': 'ini', '.conf': 'ini', '.cfg': 'ini',
};

const FileEditor: React.FC<FileEditorProps> = ({ sessionId, remotePath, connected }) => {
  const [content, setContent] = useState('');
  const [originalContent, setOriginalContent] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [lineCount, setLineCount] = useState(1);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);

  const isDirty = content !== originalContent;
  const ext = remotePath.slice(remotePath.lastIndexOf('.')).toLowerCase();
  const lang = EXT_TO_LANG[ext] || 'plaintext';

  // Load file content
  useEffect(() => {
    if (!connected || !sessionId) return;
    setLoading(true);
    setError('');
    window.sshAPI.sftpReadFile(sessionId, remotePath)
      .then(data => {
        setContent(data);
        setOriginalContent(data);
        setLineCount(data.split('\n').length);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message || 'Failed to read file');
        setLoading(false);
      });
  }, [sessionId, remotePath, connected]);

  // Sync scroll between textarea and gutter
  const handleScroll = useCallback(() => {
    if (textareaRef.current && gutterRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  }, []);

  // Update line count on content change
  const handleChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const newContent = e.target.value;
    setContent(newContent);
    setLineCount(newContent.split('\n').length);
  }, []);

  // Handle Ctrl+S
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        if (isDirty) handleSave();
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [content, originalContent, isDirty]);

  // Handle Tab in textarea
  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const ta = e.currentTarget;
      const start = ta.selectionStart;
      const end = ta.selectionEnd;
      const newContent = content.substring(0, start) + '  ' + content.substring(end);
      setContent(newContent);
      // Restore cursor position after React re-render
      requestAnimationFrame(() => {
        ta.selectionStart = ta.selectionEnd = start + 2;
      });
    }
  }, [content]);

  const handleSave = async () => {
    if (!isDirty) return;
    setSaving(true);
    setError('');
    setSuccessMsg('');
    try {
      await window.sshAPI.sftpWriteFile(sessionId, remotePath, content);
      setOriginalContent(content);
      setSuccessMsg('✅ 已保存');
      setTimeout(() => setSuccessMsg(''), 2500);
    } catch (err: any) {
      setError('保存失败: ' + (err.message || err));
    } finally {
      setSaving(false);
    }
  };

  const handleReload = () => {
    setLoading(true);
    setError('');
    window.sshAPI.sftpReadFile(sessionId, remotePath)
      .then(data => {
        setContent(data);
        setOriginalContent(data);
        setLineCount(data.split('\n').length);
        setLoading(false);
      })
      .catch(err => {
        setError(err.message || 'Failed to reload');
        setLoading(false);
      });
  };

  const statusColor = isDirty ? 'var(--warning)' : 'var(--success)';
  const statusText = saving ? '保存中...' : isDirty ? '● 已修改' : (successMsg || '✓ 已保存');

  if (!connected) {
    return <div className="terminal-disconnected">未连接</div>;
  }

  if (loading) {
    return (
      <div className="editor-loading">
        <span className="spinner" />
        <span>加载 {remotePath} ...</span>
      </div>
    );
  }

  if (error && !content) {
    return (
      <div className="terminal-error">
        <div>❌ 无法打开文件</div>
        <div style={{ fontSize: 13, color: 'var(--text-muted)', wordBreak: 'break-all' }}>{remotePath}</div>
        <div style={{ color: 'var(--danger)', fontSize: 12 }}>{error}</div>
      </div>
    );
  }

  return (
    <div className="file-editor">
      {/* Toolbar */}
      <div className="editor-toolbar">
        <span className="editor-path" title={remotePath}>
          📝 {remotePath.split('/').pop()} <span style={{ color: 'var(--text-muted)', fontSize: 11 }}>{lang}</span>
        </span>
        <div className="editor-actions">
          <span style={{ color: statusColor, fontSize: 12, marginRight: 8 }}>{statusText}</span>
          {error && <span style={{ color: 'var(--danger)', fontSize: 12, marginRight: 8 }}>{error}</span>}
          <button className="tb-btn" onClick={handleReload} title="重新加载" disabled={isDirty}>🔄</button>
          <button
            className="tb-btn primary"
            onClick={handleSave}
            disabled={!isDirty || saving}
            title="Ctrl+S"
          >
            {saving ? '⏳' : '💾'} 保存
          </button>
        </div>
      </div>

      {/* Editor body */}
      <div className="editor-body">
        <div className="editor-gutter" ref={gutterRef}>
          {Array.from({ length: Math.max(lineCount, 1) }, (_, i) => (
            <div key={i} className="gutter-line">{i + 1}</div>
          ))}
        </div>
        <textarea
          ref={textareaRef}
          className="editor-textarea"
          value={content}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          onScroll={handleScroll}
          spellCheck={false}
          wrap="off"
        />
      </div>

      {/* Status bar */}
      <div className="editor-statusbar">
        <span>{lang}</span>
        <span>UTF-8</span>
        <span>{lineCount} 行</span>
        <span>{content.length.toLocaleString()} 字符</span>
        <span>{remotePath}</span>
      </div>
    </div>
  );
};

export default FileEditor;

/** Check if a file should be opened in the editor */
export function isEditable(filename: string): boolean {
  const ext = filename.slice(filename.lastIndexOf('.')).toLowerCase();
  return EDITABLE_EXTENSIONS.has(ext) || filename.startsWith('.') && EDITABLE_EXTENSIONS.has(filename);
}