import React, { useState, useEffect, useRef, useCallback } from 'react';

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
/* Bandwidth: raw cumulative bytes from /proc/net/dev */
const NET_STAT_CMD = 'cat /proc/net/dev 2>/dev/null | tail -n +3 | awk \'{print $1"|"$2"|"$10}\'';

function formatUptime(str: string): string {
  return (str || 'Unknown').trim();
}

function formatBytes(mb: number): string {
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${mb.toFixed(0)} MB`;
}

/** Format KB values (used for RSS). */
function formatKB(kb: number): string {
  if (kb >= 1048576) return `${(kb / 1048576).toFixed(1)} GB`;
  if (kb >= 1024) return `${(kb / 1024).toFixed(0)} MB`;
  return `${kb.toFixed(0)} KB`;
}

/** Format bytes/sec to human-readable rate. */
function formatSpeed(bytesPerSec: number): string {
  if (bytesPerSec >= 1048576) return `${(bytesPerSec / 1048576).toFixed(1)} MB/s`;
  if (bytesPerSec >= 1024) return `${(bytesPerSec / 1024).toFixed(0)} KB/s`;
  return `${bytesPerSec.toFixed(0)} B/s`;
}

/** Parse a single /proc/stat line into total & idle jiffies. */
function parseStat(line: string): { total: number; idle: number } | null {
  const parts = line.trim().split(/\s+/);
  if (parts.length < 5) return null;
  // parts[0] = "cpu", parts[1]=user, 2=nice, 3=system, 4=idle, 5=iowait, 6=irq, 7=softirq, 8=steal
  const vals = parts.slice(1).map(Number);
  const total = vals.reduce((a, b) => a + b, 0);
  const idle = (vals[3] || 0) + (vals[4] || 0); // idle + iowait
  return { total, idle };
}

const SystemMonitor: React.FC<SystemMonitorProps> = ({ sessionId, connected }) => {
  const [info, setInfo] = useState<SystemInfo | null>(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefresh, setLastRefresh] = useState('');
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const mountedRef = useRef(true);
  // Keep previous /proc/stat for delta calculation
  const prevStatRef = useRef<{ total: number; idle: number } | null>(null);
  // Keep previous network stats for bandwidth calculation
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

    // Run sequentially to avoid flooding the SSH channel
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

    // CPU usage via delta of /proc/stat
    let cpuUsage = 0;
    const statNow = parseStat(statRaw);
    const statPrev = prevStatRef.current;
    if (statNow && statPrev) {
      const dTotal = statNow.total - statPrev.total;
      const dIdle = statNow.idle - statPrev.idle;
      if (dTotal > 0) cpuUsage = Math.round(((dTotal - dIdle) / dTotal) * 1000) / 10;
    }
    prevStatRef.current = statNow;

    // Parse CPU model
    const cpuParts = cpuModelRaw.split('|').map(s => s.trim());
    const cpuModel = cpuParts[0] || 'Unknown';
    const cpuCores = parseInt(cpuParts[1]) || 0;

    // Parse OS
    const osParts = osRaw.split('|').map(s => s.trim());
    const osName = osParts[0] || 'Linux';
    const kernel = osParts[1] || '';
    const arch = osParts[2] || 'x86_64';
    const uptime = formatUptime(osParts[3] || '');

    // Parse Memory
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
    // /proc/meminfo fallback returns KB values – detect and convert
    if (memTotalMB > 100000) {
      memTotalMB  = Math.round(memTotalMB / 1024);
      memUsedMB   = Math.round(memTotalMB - (memAvailMB > 100000 ? Math.round(memAvailMB / 1024) : 0));
      memAvailMB  = Math.round((memMap['MemAvail'] || (memMap['MemFree'] || 0)) / 1024);
      swapTotalMB = Math.round(swapTotalMB / 1024);
      swapUsedMB  = Math.round((swapTotalMB - (memMap['SwapFree'] || 0) / 1024));
    }
    const memPercent = memTotalMB > 0 ? Math.round((memUsedMB / memTotalMB) * 100) : 0;

    // Parse Disk
    const disks = diskRaw.split('\n').filter(l => l.includes('|')).map(line => {
      const parts = line.split('|');
      return { fs: parts[0] || '', size: parts[1] || '', used: parts[2] || '', avail: parts[3] || '', percent: parts[4] || '0%', mount: parts[5] || '/' };
    });

    // Parse Network IPs
    const ifaceIPs: Record<string, string> = {};
    netRaw.split('\n').filter(l => l.includes('|')).forEach(line => {
      const parts = line.split('|');
      if (parts.length >= 2) ifaceIPs[parts[0].trim()] = parts[1].trim();
    });

    // Parse /proc/net/dev for bandwidth calculation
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

    // Calculate bandwidth delta
    const prevNet = prevNetRef.current;
    const elapsed = prevNet.ts > 0 ? (nowTs - prevNet.ts) / 1000 : 0;
    const speedRx: Record<string, string> = {};
    const speedTx: Record<string, string> = {};
    if (elapsed > 0) {
      for (const iface of Object.keys(curRx)) {
        const drx = (curRx[iface] || 0) - (prevNet.rx[iface] || 0);
        const dtx = (curTx[iface] || 0) - (prevNet.tx[iface] || 0);
        if (drx > 0) speedRx[iface] = formatSpeed(drx / elapsed);
        else speedRx[iface] = '0 B/s';
        if (dtx > 0) speedTx[iface] = formatSpeed(dtx / elapsed);
        else speedTx[iface] = '0 B/s';
      }
    }
    prevNetRef.current = { ts: nowTs, rx: curRx, tx: curTx };

    // Build network list
    const network: Array<{ iface: string; ip: string; rx: string; tx: string }> = [];
    for (const iface of Object.keys(ifaceIPs)) {
      network.push({
        iface,
        ip: ifaceIPs[iface],
        rx: speedRx[iface] || '',
        tx: speedTx[iface] || '',
      });
    }
    // Also include interfaces without IP but with traffic
    for (const iface of Object.keys(speedRx)) {
      if (!ifaceIPs[iface]) {
        network.push({ iface, ip: '(无IP)', rx: speedRx[iface] || '', tx: speedTx[iface] || '' });
      }
    }

    // Parse Processes (ps aux format: USER PID %CPU %MEM VSZ RSS ... COMMAND)
    // cols: 0=USER, 1=PID, 2=%CPU, 3=%MEM, 4=VSZ, 5=RSS (KB), 10+=COMMAND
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
      memory: {
        total: memTotalMB,
        used: memUsedMB,
        free: memTotalMB - memUsedMB,
        available: memAvailMB,
        swapTotal: swapTotalMB,
        swapUsed: swapUsedMB,
        percent: memPercent,
      },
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
    return <div className="terminal-disconnected">未连接 · 先连接 SSH 会话</div>;
  }

  if (!info) {
    return (
      <div className="editor-loading">
        <span className="spinner" />
        <span>收集系统信息...</span>
      </div>
    );
  }

  return (
    <div className="sysmon">
      {/* Header */}
      <div className="sysmon-header">
        <div className="sysmon-os-info">
          <span className="sysmon-os-name">🖥 {info.os.name}</span>
          <span className="sysmon-os-detail">内核 {info.os.kernel} · {info.os.arch} · 运行 {info.os.uptime}</span>
        </div>
        <div className="sysmon-actions">
          {error && <span style={{ color: 'var(--danger)', fontSize: 12, marginRight: 8 }}>{error}</span>}
          {lastRefresh && <span style={{ color: 'var(--text-muted)', fontSize: 11, marginRight: 4 }}>更新: {lastRefresh}</span>}
          <button className="tb-btn" onClick={refresh} disabled={refreshing}>
            {refreshing ? <span className="spinner" /> : '🔄'}
          </button>
        </div>
      </div>

      <div className="sysmon-grid">
        {/* CPU Card */}
        <div className="sysmon-card">
          <div className="card-header">🔲 CPU</div>
          <div className="card-body">
            <div className="metric-row">
              <span className="metric-label">型号</span>
              <span className="metric-value" title={info.cpu.model}>{info.cpu.model.slice(0, 32)}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">核心数</span>
              <span className="metric-value">{info.cpu.cores || '-'}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">使用率</span>
              <div className="bar-container">
                <div className="bar" style={{ width: `${Math.min(info.cpu.usage, 100)}%`, background: info.cpu.usage > 80 ? 'var(--danger)' : 'var(--accent)' }} />
                <span className="bar-text">{info.cpu.usage.toFixed(1)}%</span>
              </div>
            </div>
            <div className="metric-row">
              <span className="metric-label">负载</span>
              <span className="metric-value" style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{info.cpu.loadAvg}</span>
            </div>
          </div>
        </div>

        {/* Memory Card */}
        <div className="sysmon-card">
          <div className="card-header">💾 内存</div>
          <div className="card-body">
            <div className="metric-row">
              <span className="metric-label">总量</span>
              <span className="metric-value">{formatBytes(info.memory.total)}</span>
            </div>
            <div className="metric-row">
              <span className="metric-label">已用</span>
              <div className="bar-container">
                <div className="bar" style={{ width: `${info.memory.percent}%`, background: info.memory.percent > 80 ? 'var(--danger)' : 'var(--success)' }} />
                <span className="bar-text">{formatBytes(info.memory.used)} ({info.memory.percent}%)</span>
              </div>
            </div>
            <div className="metric-row">
              <span className="metric-label">可用</span>
              <span className="metric-value">{formatBytes(info.memory.available)}</span>
            </div>
            {info.memory.swapTotal > 0 && (
              <div className="metric-row">
                <span className="metric-label">Swap</span>
                <span className="metric-value">{formatBytes(info.memory.swapUsed)} / {formatBytes(info.memory.swapTotal)}</span>
              </div>
            )}
          </div>
        </div>

        {/* Disk Card */}
        <div className="sysmon-card sysmon-card-wide">
          <div className="card-header">💿 磁盘</div>
          <div className="card-body">
            {info.disk.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>无法获取磁盘信息</span>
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
          <div className="card-header">🌐 网络</div>
          <div className="card-body">
            {info.network.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>无外网接口数据</span>
            ) : (
              <table className="proc-table">
                <thead>
                  <tr>
                    <th>接口</th>
                    <th>IP</th>
                    <th>下载</th>
                    <th>上传</th>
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
          <div className="card-header">📋 进程 TOP10 (CPU)</div>
          <div className="card-body" style={{ overflowX: 'auto' }}>
            {info.processes.length === 0 ? (
              <span style={{ color: 'var(--text-muted)', fontSize: 12 }}>无法获取进程列表</span>
            ) : (
              <table className="proc-table">
                <thead>
                  <tr>
                    <th>PID</th>
                    <th>CPU%</th>
                    <th>MEM%</th>
                    <th>内存</th>
                    <th>USER</th>
                    <th>COMMAND</th>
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