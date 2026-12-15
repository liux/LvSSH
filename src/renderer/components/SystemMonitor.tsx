import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useI18n } from '../i18n';

interface SystemMonitorProps {
  sessionId: string;
  connected: boolean;
}

/* ── Lightweight, single-command probes ── */

const OS_CMD = 'cat /etc/os-release 2>/dev/null | grep "^PRETTY_NAME" | cut -d= -f2 | tr -d \'"\' || uname -s; echo "|"; uname -r; echo "|"; uname -m; echo "|"; cat /proc/uptime 2>/dev/null | awk \'{s=$1; d=int(s/86400); h=int((s%86400)/3600); m=int((s%3600)/60); printf "%dd %dh %dm\\n", d, h, m}\'';
const CPU_MODEL_CMD = 'cat /proc/cpuinfo 2>/dev/null | grep -m1 "model name" | cut -d: -f2 | xargs; echo "|"; nproc 2>/dev/null';
const LOAD_CMD = 'cat /proc/loadavg 2>/dev/null | awk \'{print $1" "$2" "$3}\'';
const CPU_STAT_CMD = 'cat /proc/stat 2>/dev/null | head -1';
const MEM_CMD = 'free -m 2>/dev/null | awk \'NR==2{print "MemTotal="$2"\\nMemUsed="$3"\\nMemFree="$4"\\nMemAvail="$7} NR==3{print "SwapTotal="$2"\\nSwapUsed="$3}\' || (cat /proc/meminfo 2>/dev/null | grep -E "^MemTotal|^MemAvailable|^SwapTotal|^SwapFree" | awk \'{gsub(/:.*/,"",$1); print $1"="$2}\')';
const DISK_CMD = 'df -h 2>/dev/null | tail -n +2 | grep -vE "^(tmpfs|devtmpfs|overlay|none|udev)" | awk \'{print $1"|"$2"|"$3"|"$4"|"$5"|"$6}\'';
const NET_CMD = 'for iface in $(ls /sys/class/net 2>/dev/null | grep -v lo); do ip=$(ip -4 addr show $iface 2>/dev/null | grep -oP "inet \\K[^/]+" | head -1); [ -n "$ip" ] && echo "$iface|$ip"; done; if ! command -v ip >/dev/null 2>&1; then ifconfig 2>/dev/null | grep -A1 "^[a-z]" | grep "inet " | awk \'{print $1"|"$2}\' | grep -v "^lo"; fi';
const PROC_CMD = 'ps aux --sort=-%cpu 2>/dev/null | head -11 | tail -10';
const NET_STAT_CMD = 'cat /proc/net/dev 2>/dev/null | tail -n +3 | awk \'{print $1"|"$2"|"$10}\'';

function formatUptime(str: string): string {
  return (str || 'Unknown').trim();
}

function formatBytes(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
}

function formatKB(kb: number): string {
  if (kb >= 1048576) return `${(kb / 1048576).toFixed(1)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(0)} MB`;
  return `${kb.toFixed(0)} KB`;
}

function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec >= 1048576) return `${(bytesPerSec / 1048576).toFixed(1)} MB/s`;
  if (bytesPerSec >= 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${bytesPerSec.toFixed(0)} B/s`;
}

function parseStat(line: string): { total: number; idle: number } | null {
  const parts = line.trim().split(/\s+/);
  if (parts.length < 5) return null;
  const vals = parts.slice(1).map(Number);
  const total = vals.reduce((a, b) => a + b, 0);
  const idle = (vals[3] || 0) + (vals[4] || 0);
  return { total, idle };
}

interface SystemInfo {
  os: { name: string; kernel: string; arch: string; uptime: string };
  cpu: { model: string; cores: number; usage: number; loadAvg: string };
  memory: { total: number; used: number; free: number; available: number; swapTotal: number; swapUsed: number; percent: number };
  disk: Array<{ fs: string; size: string; used: string; avail: string; percent: string; mount: string }>;
  network: Array<{ iface: string; ip: string; rx: string; tx: string }>;
  processes: Array<{ user: string; pid: string; cpu: string; mem: string; rss: string; command: string }>;
}

const SystemMonitor: React.FC<SystemMonitorProps> = ({ sessionId, connected }) => {
  const { t } = useI18n();
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState('');
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const mountedRef = useRef(true);
  const prevStatRef = useRef<{ total: number; idle: number } | null>(null);
  const prevNetRef = useRef<{ ts: number; rx: Record<string, number>; tx: Record<string, number> }>({ ts: 0, rx: {}, tx: {} });

  const exec = useCallback(async (cmd: string, fallback = ''): Promise<string> => {
    try {
      return await window.sshAPI.execCommand(sessionId, cmd);
    } catch {
      return fallback;
    }
  }, [sessionId]);

  const refresh = useCallback(async () => {
    if (!connected || !mountedRef.current) return;
    setRefreshing(true);

    const osRaw = await exec(OS_CMD);
    const cpuModelRaw = await exec(CPU_MODEL_CMD);
    const loadAvg = await exec(LOAD_CMD, '0 0 0');
    const statRaw = await exec(CPU_STAT_CMD);
    const memRaw = await exec(MEM_CMD);
    const diskRaw = await exec(DISK_CMD);
    const netRaw = await exec(NET_CMD);
    const netStatRaw = await exec(NET_STAT_CMD);
    const procRaw = await exec(PROC_CMD);

    if (!mountedRef.current) return;

    let cpuUsage = 0;
    const statNow = parseStat(statRaw);
    const statPrev = prevStatRef.current;
    if (statNow && statPrev) {
      const dTotal = statNow.total - statPrev.total;
      const dIdle = statNow.idle - statPrev.idle;
      if (dTotal > 0) cpuUsage = Math.round(((dTotal - dIdle) / dTotal) * 1000) / 10;
    }
    prevStatRef.current = statNow;

    const cpuParts = cpuModelRaw.split('|').map(s => s.trim());
    const cpuModel = cpuParts[0] || 'Unknown';
    const cpuCores = parseInt(cpuParts[1]) || 0;

    const osParts = osRaw.split('|').map(s => s.trim());
    const osName = osParts[0] || 'Linux';
    const kernel = osParts[1] || '';
    const arch = osParts[2] || 'x86_64';
    const uptime = formatUptime(osParts[3] || '');

    const memMap: Record<string, number> = {};
    memRaw.split('\n').forEach(line => {
      const parts = line.split('=');
      if (parts.length === 2) memMap[parts[0].trim()] = parseInt(parts[1]) || 0;
    });
    let memTotalMB = memMap['MemTotal'] || 0;
    let memUsedMB  = memMap['MemUsed']  || 0;
    let memAvailMB = memMap['MemAvail'] || (memTotalMB - memUsedMB);
    let swapTotalMB = memMap['SwapTotal'] || 0;
    let swapUsedMB  = memMap['SwapUsed']  || 0;
    if (memTotalMB > 100000) {
      memTotalMB  = Math.round(memTotalMB / 1024);
      memUsedMB   = Math.round(memTotalMB - (memAvailMB > 100000 ? Math.round(memAvailMB / 1024) : 0));
      memAvailMB  = Math.round((memMap['MemAvail'] || (memMap['MemFree'] || 0)) / 1024);
      swapTotalMB = Math.round(swapTotalMB / 1024);
      swapUsedMB  = Math.round((swapTotalMB - (memMap['SwapFree'] || 0) / 1024));
    }
    const memPercent = memTotalMB > 0 ? Math.round((memUsedMB / memTotalMB) * 100) : 0;

    const disks = diskRaw.split('\n').filter(l => l.includes('|')).map(line => {
      const parts = line.split('|');
      return { fs: parts[0] || '', size: parts[1] || '', used: parts[2] || '', avail: parts[3] || '', percent: parts[4] || '0%', mount: parts[5] || '/' };
    });

    const ifaceIPs: Record<string, string> = {};
    netRaw.split('\n').filter(l => l.includes('|')).forEach(line => {
      const parts = line.split('|');
      if (parts.length >= 2) ifaceIPs[parts[0].trim()] = parts[1].trim();
    });

    const nowTs = Date.now();
    const curRx: Record<string, number> = {};
    const curTx: Record<string, number> = {};
    netStatRaw.split('\n').filter(l => l.includes('|')).forEach(line => {
      const parts = line.split('|');
      if (parts.length >= 3) {
        const iface = parts[0].trim().replace(/:$/, '');
        curRx[iface] = parseInt(parts[1]) || 0;
        curTx[iface] = parseInt(parts[2]) || 0;
      }
    });

    const prevNet = prevNetRef.current;
    const elapsed = prevNet.ts > 0 ? (nowTs - prevNet.ts) / 1000 : 0;
    const speedRx: Record<string, string> = {};
    const speedTx: Record<string, string> = {};
    if (elapsed > 0) {
      for (const iface of Object.keys(curRx)) {
        const drx = (curRx[iface] || 0) - (prevNet.rx[iface] || 0);
        const dtx = (curTx[iface] || 0) - (prevNet.tx[iface] || 0);
        speedRx[iface] = drx > 0 ? formatSpeed(drx / elapsed) : '0 B/s';
        speedTx[iface] = dtx > 0 ? formatSpeed(dtx / elapsed) : '0 B/s';
      }
    }
    prevNetRef.current = { ts: nowTs, rx: curRx, tx: curTx };

    const network: Array<{ iface: string; ip: string; rx: string; tx: string }> = [];
    for (const iface of Object.keys(ifaceIPs)) {
      network.push({ iface, ip: ifaceIPs[iface], rx: speedRx[iface] || '', tx: speedTx[iface] || '' });
    }
    for (const iface of Object.keys(speedRx)) {
      if (!ifaceIPs[iface]) {
        network.push({ iface, ip: '-', rx: speedRx[iface] || '', tx: speedTx[iface] || '' });
      }
    }

    const processes = procRaw.split('\n').filter(l => /\d/.test(l)).map(line => {
      const cols = line.trim().split(/\s+/);
      const rssKB = parseInt(cols[5]) || 0;
      return {
        user: cols[0] || '',
        pid: cols[1] || '',
        cpu: cols[2] || '0',
        mem: cols[3] || '0',
        rss: rssKB > 0 ? formatKB(rssKB) : '-',
        command: cols.slice(10).join(' ').slice(0, 60) || '',
      };
    });

    setInfo({
      os: { name: osName, kernel, arch, uptime },
      cpu: { model: cpuModel, cores: cpuCores, usage: cpuUsage, loadAvg: loadAvg.trim() },
      memory: { total: memTotalMB, used: memUsedMB, free: memTotalMB - memUsedMB, available: memAvailMB, swapTotal: swapTotalMB, swapUsed: swapUsedMB, percent: memPercent },
      disk: disks,
      network,
      processes,
    });
    setError('');
    setLastRefresh(new Date().toLocaleTimeString());
    setRefreshing(false);
  }, [connected, exec]);

  useEffect(() => {
    mountedRef.current = true;
    prevStatRef.current = null;
    if (connected) {
      refresh();
      intervalRef.current = setInterval(refresh, 3000);
    }
    return () => {
      mountedRef.current = false;
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [connected, refresh]);

  if (!connected) {
    return <div className="terminal-disconnected">{t('filebrowser.disconnected')}</div>;
  }

  if (!info) {
    return (
      <div className="editor-loading">
        <span className="spinner" />
      </div>
    );
  }

  return (
    <div className="sysmon">
      <div className="sysmon-header">
        <div className="sysmon-os-info">
          <span className="sysmon-os-name">🖥 {info.os.name}</span>
          <span className="sysmon-os-detail">{t('monitor.kernel')} {info.os.kernel} · {info.os.arch} · {t('monitor.uptime')} {info.os.uptime}</span>
        </div>
        <div className="sysmon-actions">
          {error && <span style={{ color: 'var(--danger)', fontSize: 12, marginRight: 8 }}>{error}</span>}
          {lastRefresh && <span style={{ color: 'var(--text-muted)', fontSize: 11, marginRight: 4 }}>{lastRefresh}</span>}
          <button className="tb-btn" onClick={refresh} disabled={refreshing}>
            {refreshing ? <span className="spinner" /> : '🔄'}
          </button>
        </div>
      </div>

      <div className="sysmon-grid">
        {/* CPU Card */}
        <div className="sysmon-card">
          <div className="card-header">🔲 {t('monitor.cpu')}</div>
          <div className="card-body">
            <div className="metric-row">
              <span className="metric-label">{t('monitor.cpu.model')}</span>
              <span className="metric-value" title={info.cpu.model}>{info.cpu.model.slice(0, 32)}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">{t('monitor.cpu.cores')}</span>
              <span className="metric-value">{info.cpu.cores || '-'}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">{t('monitor.cpu.usage')}</span>
              <div className="bar-container">
                <div className="bar" style={{ width: `${Math.min(info.cpu.usage, 100)}%`, background: info.cpu.usage > 80 ? 'var(--danger)' : 'var(--accent)' }} />
                <span className="bar-text">{info.cpu.usage.toFixed(1)}%</span>
              </div>
            </div>
            <div className="metric-row">
              <span className="metric-label">{t('monitor.cpu.load')}</span>
              <span className="metric-value" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{info.cpu.loadAvg}</span>
            </div>
          </div>
        </div>

        {/* Memory Card */}
        <div className="sysmon-card">
          <div className="card-header">💾 {t('monitor.memory')}</div>
          <div className="card-body">
            <div className="metric-row">
              <span className="metric-label">{t('monitor.memory.total')}</span>
              <span className="metric-value">{formatBytes(info.memory.total)}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">{t('monitor.memory.used')}</span>
              <div className="bar-container">
                <div className="bar" style={{ width: `${info.memory.percent}%`, background: info.memory.percent > 80 ? 'var(--danger)' : 'var(--success)' }} />
                <span className="bar-text">{formatBytes(info.memory.used)} ({info.memory.percent}%)</span>
              </div>
            </div>
            <div className="metric-row">
              <span className="metric-label">{t('monitor.memory.available')}</span>
              <span className="metric-value">{formatBytes(info.memory.available)}</span>
            </div>
            {info.memory.swapTotal > 0 && (
              <div className="metric-row">
                <span className="metric-label">{t('monitor.memory.swap')}</span>
                <span className="metric-value">{formatBytes(info.memory.swapUsed)} / {formatBytes(info.memory.swapTotal)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Disk Card */}
        <div className="sysmon-card sysmon-card-wide">
          <div className="card-header">💿 {t('monitor.disk')}</div>
          <div className="card-body">
            {info.disk.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>-</span>
            ) : (
              info.disk.slice(0, 8).map((d, i) => (
                <div key={i} className="disk-row">
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 2 }}>
                    <span style={{ fontSize: 12, fontWeight: 500 }}>{d.mount}</span>
                    <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>{d.used} / {d.size}</span>
                  </div>
                  <div className="bar-container">
                    <div className="bar" style={{
                      width: d.percent,
                      background: parseInt(d.percent) > 85 ? 'var(--danger)' : parseInt(d.percent) > 70 ? 'var(--warning)' : 'var(--accent)',
                    }} />
                    <span className="bar-text">{d.percent}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Network Card */}
        <div className="sysmon-card sysmon-card-wide">
          <div className="card-header">🌐 {t('monitor.network')}</div>
          <div className="card-body">
            {info.network.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>-</span>
            ) : (
              <table className="proc-table">
                <thead>
                  <tr>
                    <th>{t('monitor.network.iface')}</th>
                    <th>IP</th>
                    <th>{t('monitor.network.rx')}</th>
                    <th>{t('monitor.network.tx')}</th>
                  </tr>
                </thead>
                <tbody>
                  {info.network.map((n, i) => (
                    <tr key={i}>
                      <td style={{ fontWeight: 500 }}>{n.iface}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{n.ip}</td>
                      <td style={{ color: 'var(--success)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>{n.rx || '-'}</td>
                      <td style={{ color: 'var(--accent)', fontFamily: 'var(--font-mono)', fontSize: 11 }}>{n.tx || '-'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* Processes Card */}
        <div className="sysmon-card sysmon-card-wide">
          <div className="card-header">📋 {t('monitor.processes')} (CPU)</div>
          <div className="card-body" style={{ overflowX: 'auto' }}>
            {info.processes.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>-</span>
            ) : (
              <table className="proc-table">
                <thead>
                  <tr>
                    <th>{t('monitor.processes.pid')}</th>
                    <th>{t('monitor.processes.cpu')}</th>
                    <th>{t('monitor.processes.mem')}</th>
                    <th>{t('monitor.processes.rss')}</th>
                    <th>{t('monitor.processes.user')}</th>
                    <th>{t('monitor.processes.cmd')}</th>
                  </tr>
                </thead>
                <tbody>
                  {info.processes.map((p, i) => (
                    <tr key={i}>
                      <td>{p.pid}</td>
                      <td style={{ color: parseFloat(p.cpu) > 20 ? 'var(--danger)' : 'inherit' }}>{p.cpu}</td>
                      <td>{p.mem}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11, whiteSpace: 'nowrap' }}>{p.rss}</td>
                      <td style={{ color: 'var(--text-muted)' }}>{p.user}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11, maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.command}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SystemMonitor;