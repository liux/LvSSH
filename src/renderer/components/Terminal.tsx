import React, { useEffect, useRef, useCallback } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';

interface TerminalProps {
  sessionId: string;
  connected: boolean;
  error?: string;
  initialDirectory?: string;
}

const TerminalComponent: React.FC<TerminalProps> = ({ sessionId, connected, error, initialDirectory }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const shellSpawned = useRef(false);
  const unsubRef = useRef<(() => void) | null>(null);

  /* ── Spawn shell after connect ── */
  const spawnShell = useCallback(async () => {
    if (!termRef.current || shellSpawned.current) return;
    const cols = termRef.current.cols;
    const rows = termRef.current.rows;
    try {
      await window.sshAPI.spawnShell(sessionId, cols, rows);
      shellSpawned.current = true;
      /* Auto-cd to initial directory */
      if (initialDirectory && initialDirectory.trim()) {
        setTimeout(() => {
          window.sshAPI.write(sessionId, `cd ${initialDirectory}\n`);
        }, 200);
      }
    } catch (err) {
      console.error('shell spawn failed', err);
    }
  }, [sessionId, initialDirectory]);

  useEffect(() => {
    if (connected) {
      shellSpawned.current = false;
      // Small delay for xterm to be ready
      const t = setTimeout(() => spawnShell(), 50);
      return () => clearTimeout(t);
    } else {
      shellSpawned.current = false;
    }
  }, [connected, spawnShell]);

  /* ── Create xterm ── */
  useEffect(() => {
    if (!containerRef.current) return;

    const term = new XTerm({
      cursorBlink: true,
      cursorStyle: 'bar',
      fontSize: 14,
      fontFamily: '"Cascadia Code","JetBrains Mono","Consolas","Courier New",monospace',
      theme: {
        background: '#1e1e1e',
        foreground: '#d4d4d4',
        cursor: '#ffffff',
        selectionBackground: '#264f78',
        black: '#000000', red: '#cd3131', green: '#0dbc79',
        yellow: '#e5e510', blue: '#2472c8', magenta: '#bc3fbc',
        cyan: '#11a8cd', white: '#e5e5e5',
        brightBlack: '#666666', brightRed: '#f14c4c',
        brightGreen: '#23d18b', brightYellow: '#f5f543',
        brightBlue: '#3b8eea', brightMagenta: '#d670d6',
        brightCyan: '#29b8db', brightWhite: '#ffffff',
      },
      allowProposedApi: true,
    });

    const fitAddon = new FitAddon();
    term.loadAddon(fitAddon);
    term.loadAddon(new WebLinksAddon());
    term.open(containerRef.current);
    fitAddon.fit();

    termRef.current = term;
    fitAddonRef.current = fitAddon;

    /* Resize → SSH */
    const ro = new ResizeObserver(() => {
      fitAddon.fit();
      if (termRef.current && shellSpawned.current) {
        window.sshAPI.resize(sessionId, termRef.current.cols, termRef.current.rows);
      }
    });
    ro.observe(containerRef.current);

    /* Terminal input → SSH */
    term.onData((data) => {
      if (shellSpawned.current) {
        window.sshAPI.write(sessionId, data);
      }
    });

    /* SSH output → Terminal */
    const unsub = window.sshAPI.onData((sid, data) => {
      if (sid === sessionId && termRef.current) {
        termRef.current.write(data);
      }
    });
    unsubRef.current = unsub;

    return () => {
      ro.disconnect();
      unsub();
      term.dispose();
      termRef.current = null;
    };
  }, [sessionId]);

  if (error) {
    return (
      <div className="terminal-error">
        <div style={{ fontSize: 18 }}>❌ 连接失败</div>
        <div style={{ color: 'var(--text-muted)' }}>{error}</div>
      </div>
    );
  }

  if (!connected) {
    return (
      <div className="terminal-disconnected">
        <div>未连接 · 双击侧边栏会话或新建连接</div>
      </div>
    );
  }

  return (
    <div className="terminal-wrapper">
      <div ref={containerRef} className="terminal-container" />
      <div
        className="cmd-resize-handle"
        onMouseDown={e => {
          e.preventDefault();
          const startY = e.clientY;
          const panel = (e.target as HTMLElement).nextElementSibling as HTMLElement;
          if (!panel) return;
          const startH = panel.offsetHeight;
          const onMove = (ev: MouseEvent) => {
            const newH = Math.max(40, Math.min(400, startH + (startY - ev.clientY)));
            panel.style.height = newH + 'px';
          };
          const onUp = () => {
            document.removeEventListener('mousemove', onMove);
            document.removeEventListener('mouseup', onUp);
          };
          document.addEventListener('mousemove', onMove);
          document.addEventListener('mouseup', onUp);
        }}
      />
      <div className="cmd-panel" style={{ height: 60 }}>
        <textarea
          className="cmd-input"
          placeholder="在此粘贴命令 · Enter 发送 · Shift+Enter 换行"
          rows={1}
          onInput={e => {
            const el = e.target as HTMLTextAreaElement;
            el.style.height = 'auto';
            el.style.height = Math.min(300, el.scrollHeight) + 'px';
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              const cmd = (e.target as HTMLTextAreaElement).value.trim();
              if (cmd && shellSpawned.current) {
                window.sshAPI.write(sessionId, cmd + '\n');
                (e.target as HTMLTextAreaElement).value = '';
                (e.target as HTMLTextAreaElement).style.height = 'auto';
              }
            }
          }}
        />
      </div>
    </div>
  );
};

export default TerminalComponent;