import React, { useState, useEffect } from 'react';
import {
  Wifi,
  Gauge,
  ArrowDown,
  ArrowUp,
  Clock,
  RefreshCw,
  ChevronRight,
  Play,
  Square,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  Router,
  Users,
  LayoutGrid,
  Activity,
  GitFork,
  Terminal,
  Radio,
  Scan,
  Globe,
  Code2,
  ShieldCheck,
  FileText,
  Cpu,
  Binary,
  FolderPlus,
  BookOpen,
} from 'lucide-react';
import {
  connectivityService,
  ConnectivityDetails,
} from '../../services/connectivityService';
import {
  realSpeedTestService,
  SpeedTestProgress,
  SpeedTestResult,
} from '../../services/realSpeedTestService';
import {
  wifiDiscoveryService,
  WifiDiscoveryState,
} from '../../services/wifiDiscoveryService';
import { ToolId } from '../../types/network';
import { RecentToolEntry } from '../../utils/recentTools';

interface WifiSpeedDashboardProps {
  recentTools: RecentToolEntry[];
  onOpenTool: (id: ToolId, target?: string) => void;
  onOpenWifiPage: () => void;
  onOpenToolsPage: () => void;
}

const TOOL_ROW_META: Record<
  ToolId,
  { title: string; subtitle: string; color: string; bg: string }
> = {
  router: {
    title: 'Router Check',
    subtitle: 'Test local gateway latency and health',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
  lanscan: {
    title: "Who's on Wi-Fi",
    subtitle: 'See devices connected to your network',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
  ping: {
    title: 'Ping Check',
    subtitle: 'Measure website response and packet loss',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
  },
  speedtest: {
    title: 'Speed Test',
    subtitle: 'Download, upload, and latency test',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
  dns: {
    title: 'DNS Lookup',
    subtitle: 'Query A, AAAA, MX, TXT, and NS records',
    color: 'text-blue-400',
    bg: 'bg-blue-500/15',
  },
  portscan: {
    title: 'Port Scan',
    subtitle: 'Scan open TCP services on a host',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
  mac: {
    title: 'MAC Vendor Lookup',
    subtitle: 'Identify hardware manufacturer and OUI',
    color: 'text-purple-400',
    bg: 'bg-purple-500/15',
  },
  traceroute: {
    title: 'Traceroute Path',
    subtitle: 'Inspect hop-by-hop routing path',
    color: 'text-purple-400',
    bg: 'bg-purple-500/15',
  },
  ssh: {
    title: 'SSH Terminal',
    subtitle: 'Connect securely to a remote shell',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
  },
  telnet: {
    title: 'Telnet Terminal',
    subtitle: 'Raw TCP socket console session',
    color: 'text-amber-400',
    bg: 'bg-amber-500/15',
  },
  http: {
    title: 'HTTP Check',
    subtitle: 'Inspect response headers and TTFB',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
  },
  tls: {
    title: 'SSL / TLS Check',
    subtitle: 'Verify certificate validity and cipher',
    color: 'text-rose-400',
    bg: 'bg-rose-500/15',
  },
  whois: {
    title: 'WHOIS Lookup',
    subtitle: 'Domain registrar and ownership records',
    color: 'text-slate-300',
    bg: 'bg-white/10',
  },
  wifi: {
    title: 'Wi-Fi Monitor',
    subtitle: 'Signal quality and channel telemetry',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
  inventory: {
    title: 'Device Inventory',
    subtitle: 'Saved hardware assets and notes',
    color: 'text-emerald-400',
    bg: 'bg-emerald-500/15',
  },
  ipcalc: {
    title: 'IP Calculator',
    subtitle: 'Calculate CIDR masks and host ranges',
    color: 'text-amber-400',
    bg: 'bg-amber-500/15',
  },
  diagnostics: {
    title: 'Path Suite',
    subtitle: 'Combined MTR, DNS, and pipeline health',
    color: 'text-purple-400',
    bg: 'bg-purple-500/15',
  },
  agentdocs: {
    title: 'Local CLI Agent',
    subtitle: 'Download desktop 802.11 scanner binary',
    color: 'text-cyan-400',
    bg: 'bg-cyan-500/15',
  },
};

function renderToolIcon(id: ToolId, colorClass: string) {
  const cls = `w-4 h-4 ${colorClass}`;
  switch (id) {
    case 'router':
      return <Router className={cls} />;
    case 'lanscan':
      return <Users className={cls} />;
    case 'ping':
      return <Activity className={cls} />;
    case 'speedtest':
      return <Gauge className={cls} />;
    case 'dns':
      return <Globe className={cls} />;
    case 'portscan':
      return <Scan className={cls} />;
    case 'mac':
      return <Cpu className={cls} />;
    case 'traceroute':
      return <GitFork className={cls} />;
    case 'ssh':
      return <Terminal className={cls} />;
    case 'telnet':
      return <Radio className={cls} />;
    case 'http':
      return <Code2 className={cls} />;
    case 'tls':
      return <ShieldCheck className={cls} />;
    case 'whois':
      return <FileText className={cls} />;
    case 'wifi':
      return <Wifi className={cls} />;
    case 'inventory':
      return <FolderPlus className={cls} />;
    case 'ipcalc':
      return <Binary className={cls} />;
    case 'diagnostics':
      return <Activity className={cls} />;
    case 'agentdocs':
      return <BookOpen className={cls} />;
  }
}

export const WifiSpeedDashboard: React.FC<WifiSpeedDashboardProps> = ({
  recentTools,
  onOpenTool,
  onOpenWifiPage,
  onOpenToolsPage,
}) => {
  const [connectivity, setConnectivity] = useState<ConnectivityDetails>(() =>
    connectivityService.getDetails()
  );
  const [speedProgress, setSpeedProgress] = useState<SpeedTestProgress>(() =>
    realSpeedTestService.getProgress()
  );
  const [lastResult, setLastResult] = useState<SpeedTestResult | null>(() =>
    realSpeedTestService.getLastResult()
  );
  const [wifiState, setWifiState] = useState<WifiDiscoveryState>(() =>
    wifiDiscoveryService.getState()
  );

  const [publicIp, setPublicIp] = useState<string>('');
  const [isVerifyingConnectivity, setIsVerifyingConnectivity] = useState<boolean>(false);
  const [isEditingConnectedSsid, setIsEditingConnectedSsid] = useState<boolean>(false);
  const [customConnectedSsidInput, setCustomConnectedSsidInput] = useState<string>('');

  useEffect(() => {
    return connectivityService.subscribe((details) => {
      setConnectivity(details);
      if (!details.hasInternet && details.status === 'OFFLINE') {
        realSpeedTestService.markOutdated();
      }
    });
  }, []);

  useEffect(() => {
    return realSpeedTestService.subscribe((progress) => {
      setSpeedProgress(progress);
      if (progress.stage === 'COMPLETE') {
        setLastResult(realSpeedTestService.getLastResult());
      }
    });
  }, []);

  useEffect(() => {
    return wifiDiscoveryService.subscribe((state) => {
      setWifiState(state);
    });
  }, []);

  useEffect(() => {
    fetch('/api/myip')
      .then(async (r) => {
        if (!r.ok) return null;
        const text = await r.text();
        if (!text || text.trim().startsWith('<')) return null;
        try {
          return JSON.parse(text);
        } catch {
          return null;
        }
      })
      .then((data) => {
        if (data?.ip) setPublicIp(data.ip);
      })
      .catch(() => {});
  }, []);

  const handleSaveConnectedSsid = () => {
    if (customConnectedSsidInput.trim()) {
      wifiDiscoveryService.setConfirmedConnectedSsid(customConnectedSsidInput.trim());
    }
    setIsEditingConnectedSsid(false);
  };

  const handleVerifyConnectivity = async () => {
    setIsVerifyingConnectivity(true);
    try {
      await connectivityService.verifyInternetAccess();
    } finally {
      setIsVerifyingConnectivity(false);
    }
  };

  const handleToggleSpeedTest = () => {
    if (
      speedProgress.stage !== 'IDLE' &&
      speedProgress.stage !== 'COMPLETE' &&
      speedProgress.stage !== 'ERROR'
    ) {
      realSpeedTestService.stopTest();
    } else {
      realSpeedTestService.startTest().catch(() => {});
    }
  };

  const isTestRunning =
    speedProgress.stage !== 'IDLE' &&
    speedProgress.stage !== 'COMPLETE' &&
    speedProgress.stage !== 'ERROR';

  const displaySpeedNumber = isTestRunning
    ? speedProgress.currentSpeedMbps
    : lastResult
    ? lastResult.downloadMbps
    : 0;

  const renderConnectionSummary = () => {
    switch (connectivity.status) {
      case 'ONLINE':
        return (
          <div className="flex items-center gap-2 text-[13px] font-medium text-emerald-400">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Internet Connected</span>
          </div>
        );
      case 'CONNECTED_NO_INTERNET':
        return (
          <div className="flex items-center gap-2 text-[13px] font-medium text-amber-400">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Wi-Fi Connected (No Internet)</span>
          </div>
        );
      case 'OFFLINE':
        return (
          <div className="flex items-center gap-2 text-[13px] font-medium text-rose-400">
            <XCircle className="w-4 h-4 shrink-0" />
            <span>Offline</span>
          </div>
        );
      default:
        return (
          <div className="flex items-center gap-2 text-[13px] font-medium text-cyan-400">
            <RefreshCw className="w-4 h-4 shrink-0 animate-spin" />
            <span>Checking Connection...</span>
          </div>
        );
    }
  };

  const hasUserHistory = recentTools.some((t) => t.isRecent);

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      <main className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 flex-1 flex flex-col gap-5">
        {/* Connection Status Strip */}
        <section className="w-full flex items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#0f0f1b] border border-white/10">
          <div className="min-w-0">
            {renderConnectionSummary()}
            <div className="text-[11px] text-slate-400 font-mono mt-0.5 break-words leading-snug">
              {publicIp ? `Public IP ${publicIp}` : 'Ready for diagnostics'}
            </div>
          </div>

          <button
            onClick={handleVerifyConnectivity}
            disabled={isVerifyingConnectivity}
            className="min-h-[40px] px-3 py-2 rounded-xl bg-[#161626] hover:bg-[#1f1f36] border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 text-cyan-400 ${isVerifyingConnectivity ? 'animate-spin' : ''}`}
            />
            <span>Refresh</span>
          </button>
        </section>

        {/* Primary Grid: Speed Test + My Wi-Fi */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Speed Test Card */}
          <section className="lg:col-span-7 flex flex-col justify-between p-5 rounded-2xl bg-[#0f0f1b] border border-white/10">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                <Gauge className="w-3.5 h-3.5 text-cyan-400" />
                <span>Internet Speed</span>
              </div>
              <span className="text-[11px] text-slate-400 font-mono">
                {isTestRunning
                  ? `Testing ${speedProgress.stage.toLowerCase()}...`
                  : lastResult?.isOutdated
                  ? 'Network changed'
                  : lastResult
                  ? 'Completed'
                  : 'Ready'}
              </span>
            </div>

            <div className="my-5 sm:my-6 flex flex-col items-center justify-center text-center">
              <div className="flex items-baseline justify-center gap-2">
                <span className="font-extrabold tracking-tight text-5xl sm:text-7xl text-white font-mono tabular-nums">
                  {displaySpeedNumber > 0 ? displaySpeedNumber.toFixed(1) : '0.0'}
                </span>
                <div className="flex flex-col items-start">
                  <span className="text-base sm:text-lg font-bold text-cyan-400">Mbps</span>
                  <span className="text-[11px] text-slate-400">
                    {speedProgress.stage === 'UPLOAD' ? 'Upload' : 'Download'}
                  </span>
                </div>
              </div>

              {isTestRunning && (
                <div className="w-full max-w-xs mt-4">
                  <div className="h-2 w-full bg-slate-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-cyan-500 rounded-full transition-all duration-200"
                      style={{ width: `${Math.max(5, speedProgress.progressPercent)}%` }}
                    />
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-400 mt-1.5 font-mono">
                    <span>{(speedProgress.bytesTransferred / (1024 * 1024)).toFixed(1)} MB</span>
                    <span>{speedProgress.progressPercent}%</span>
                  </div>
                </div>
              )}
            </div>

            <div className="flex justify-center">
              <button
                onClick={handleToggleSpeedTest}
                disabled={connectivity.status === 'OFFLINE'}
                className={`w-full sm:w-auto min-h-[44px] px-7 py-2.5 rounded-xl font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                  connectivity.status === 'OFFLINE'
                    ? 'bg-slate-800 text-slate-500 cursor-not-allowed'
                    : isTestRunning
                    ? 'bg-rose-600 hover:bg-rose-500 text-white'
                    : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                }`}
              >
                {isTestRunning ? (
                  <>
                    <Square className="w-4 h-4 fill-white" />
                    <span>Stop Test</span>
                  </>
                ) : (
                  <>
                    <Play className="w-4 h-4 fill-white" />
                    <span>Test Speed</span>
                  </>
                )}
              </button>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-4 mt-5 border-t border-white/5 text-center sm:text-left">
              <div>
                <div className="flex items-center justify-center sm:justify-start gap-1 text-slate-400 text-[11px]">
                  <ArrowDown className="w-3 h-3 text-cyan-400 shrink-0" />
                  <span>Download</span>
                </div>
                <div className="text-sm sm:text-base font-bold text-white font-mono mt-0.5 tabular-nums">
                  {lastResult ? `${lastResult.downloadMbps}` : '—'}{' '}
                  <span className="text-[11px] font-normal text-slate-400">Mbps</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-center sm:justify-start gap-1 text-slate-400 text-[11px]">
                  <ArrowUp className="w-3 h-3 text-purple-400 shrink-0" />
                  <span>Upload</span>
                </div>
                <div className="text-sm sm:text-base font-bold text-white font-mono mt-0.5 tabular-nums">
                  {lastResult ? `${lastResult.uploadMbps}` : '—'}{' '}
                  <span className="text-[11px] font-normal text-slate-400">Mbps</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-center sm:justify-start gap-1 text-slate-400 text-[11px]">
                  <Clock className="w-3 h-3 text-emerald-400 shrink-0" />
                  <span>Ping</span>
                </div>
                <div className="text-sm sm:text-base font-bold text-white font-mono mt-0.5 tabular-nums">
                  {lastResult
                    ? `${lastResult.latencyMs}`
                    : connectivity.latencyMs !== null
                    ? `${connectivity.latencyMs}`
                    : '—'}{' '}
                  <span className="text-[11px] font-normal text-slate-400">ms</span>
                </div>
              </div>
            </div>
          </section>

          {/* My Wi-Fi Card */}
          <section className="lg:col-span-5 flex flex-col justify-between p-5 rounded-2xl bg-[#0f0f1b] border border-white/10">
            <div>
              <div className="flex items-center justify-between pb-3 border-b border-white/5">
                <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  <Wifi className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Current Network</span>
                </div>
                <span className="text-[11px] font-medium text-emerald-400">
                  {connectivity.isOnline ? 'Active' : 'Offline'}
                </span>
              </div>

              <div className="my-4">
                <div className="flex items-center justify-between mb-1">
                  <span className="text-[11px] text-slate-400">Wi-Fi Name</span>
                  {!isEditingConnectedSsid && (
                    <button
                      onClick={() => {
                        setCustomConnectedSsidInput(wifiState.connectedNetwork?.ssid || '');
                        setIsEditingConnectedSsid(true);
                      }}
                      className="text-[11px] text-cyan-400 hover:text-cyan-300 font-medium hover:underline cursor-pointer"
                    >
                      Rename
                    </button>
                  )}
                </div>

                {isEditingConnectedSsid ? (
                  <div className="flex flex-wrap items-center gap-2 mt-2">
                    <input
                      type="text"
                      value={customConnectedSsidInput}
                      onChange={(e) => setCustomConnectedSsidInput(e.target.value)}
                      placeholder="e.g. Home_WiFi"
                      className="flex-1 min-w-[140px] min-h-[40px] bg-black/50 border border-cyan-500/40 rounded-xl px-3 py-2 text-white text-sm focus:outline-none"
                      autoFocus
                    />
                    <button
                      onClick={handleSaveConnectedSsid}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs cursor-pointer"
                    >
                      Save
                    </button>
                    <button
                      onClick={() => setIsEditingConnectedSsid(false)}
                      className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <h2 className="text-lg sm:text-xl font-bold text-white tracking-tight break-words">
                    {wifiState.connectedNetwork?.ssid ||
                      (connectivity.isOnline ? 'Active Wi-Fi Network' : 'Disconnected')}
                  </h2>
                )}
              </div>

              <div className="divide-y divide-white/5 text-[11px] border-t border-white/5">
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-400">Band</span>
                  <span className="font-medium text-white font-mono">
                    {wifiState.connectedNetwork?.band || '2.4 / 5 GHz'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-400">Security</span>
                  <span className="font-medium text-white">
                    {wifiState.connectedNetwork?.security || 'WPA2 / WPA3'}
                  </span>
                </div>
                <div className="py-2.5 flex items-center justify-between">
                  <span className="text-slate-400">Latency</span>
                  <span className="font-medium text-white font-mono tabular-nums">
                    {connectivity.latencyMs !== null ? `${connectivity.latencyMs} ms` : 'Good'}
                  </span>
                </div>
              </div>
            </div>

            <div className="pt-4">
              <button
                onClick={onOpenWifiPage}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[#161626] hover:bg-[#1f1f36] border border-cyan-500/30 text-cyan-200 font-medium text-xs flex items-center justify-between transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <Wifi className="w-4 h-4 text-cyan-400" />
                  <span>Nearby Wi-Fi Networks</span>
                </span>
                <ChevronRight className="w-4 h-4 text-cyan-400" />
              </button>
            </div>
          </section>
        </div>

        {/* QUICK ACTIONS: Last 3 Used Tools (Full-width horizontal tap rows) */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Quick Actions
            </span>
            <span className="text-[10px] uppercase tracking-wider text-slate-500">
              {hasUserHistory ? 'Last 3 Used' : 'Recommended'}
            </span>
          </div>

          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            {recentTools.slice(0, 3).map((entry) => {
              const meta = TOOL_ROW_META[entry.id];
              return (
                <button
                  key={entry.id}
                  onClick={() => onOpenTool(entry.id)}
                  className="w-full min-h-[58px] px-4 py-3 hover:bg-white/[0.03] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div
                      className={`w-9 h-9 rounded-xl ${meta.bg} flex items-center justify-center shrink-0`}
                    >
                      {renderToolIcon(entry.id, meta.color)}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-white whitespace-nowrap">
                        {meta.title}
                      </div>
                      <div className="text-[11px] text-slate-400 leading-snug">
                        {meta.subtitle}
                      </div>
                    </div>
                  </div>
                  <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
                </button>
              );
            })}
          </div>
        </section>

        {/* EXPLORE: Clean full-width horizontal list rows */}
        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            Network Overview
          </div>
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            <button
              onClick={onOpenWifiPage}
              className="w-full min-h-[58px] px-4 py-3 hover:bg-white/[0.03] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center shrink-0">
                  <Wifi className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white whitespace-nowrap">
                    Wi-Fi &amp; Hotspots
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Manage active Wi-Fi or find nearby networks
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              onClick={onOpenToolsPage}
              className="w-full min-h-[58px] px-4 py-3 hover:bg-white/[0.03] text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                  <LayoutGrid className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white whitespace-nowrap">
                    All Network Tools
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Everyday diagnostics and engineering utilities
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          </div>
        </section>
      </main>
    </div>
  );
};
