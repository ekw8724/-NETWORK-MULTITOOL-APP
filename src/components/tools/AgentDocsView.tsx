import React, { useState, useEffect } from 'react';
import {
  Terminal,
  Download,
  Copy,
  Check,
  Radio,
  ShieldAlert,
  Cpu,
  Wifi,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Server,
  Lock,
  RefreshCw,
  BookOpen,
} from 'lucide-react';

interface AgentDocsViewProps {
  onBack: () => void;
  onOpenWifiMonitor?: () => void;
}

type PlatformKey = 'windows' | 'macos' | 'linux' | 'nodejs';

interface PlatformSpec {
  id: PlatformKey;
  label: string;
  badge: string;
  downloadUrl: string;
  filename: string;
  fileType: string;
  runCommands: string[];
  binaryCompileCmd: string;
  osNotesTitle: string;
  osNotes: string[];
  nativeCmd: string;
}

const PLATFORM_SPECS: Record<PlatformKey, PlatformSpec> = {
  windows: {
    id: 'windows',
    label: 'Windows 10 / 11',
    badge: 'x64 / ARM64',
    downloadUrl: '/api/agent/download/windows',
    filename: 'nettoolkit-agent-win.bat',
    fileType: 'Standalone Batch + Embedded PowerShell / Node Bridge',
    runCommands: [
      'nettoolkit-agent-win.bat',
    ],
    binaryCompileCmd: 'bun build localNetworkAgent.js --compile --outfile nettoolkit-agent-win.exe',
    osNotesTitle: 'Windows 802.11 BSSID & Monitor Requirements',
    osNotes: [
      'Enable Location Services in Settings > Privacy & security > Location so netsh wlan show networks mode=bssid can read nearby BSSIDs.',
      'No Node.js runtime required: the .bat launcher automatically uses Node.js if installed, or falls back to built-in PowerShell HttpListener.',
      'For raw 802.11 promiscuous packet capture, install Npcap in WinPcap-compatible mode and run terminal as Administrator.',
    ],
    nativeCmd: 'netsh wlan show networks mode=bssid',
  },
  macos: {
    id: 'macos',
    label: 'macOS (Apple Silicon / Intel)',
    badge: 'arm64 / x86_64',
    downloadUrl: '/api/agent/download/macos',
    filename: 'nettoolkit-agent-macos.command',
    fileType: 'Executable macOS Terminal Bundle',
    runCommands: [
      'chmod +x ~/Downloads/nettoolkit-agent-macos.command',
      '~/Downloads/nettoolkit-agent-macos.command',
    ],
    binaryCompileCmd: 'bun build localNetworkAgent.js --compile --target=bun-darwin-arm64 --outfile nettoolkit-agent-macos',
    osNotesTitle: 'macOS CoreWLAN / Airport Requirements',
    osNotes: [
      'Grant Location Services access to Terminal / iTerm2 in System Settings > Privacy & Security > Location Services (required on macOS Sonoma+ for BSSID visibility).',
      'Uses Apple80211 airport utility with automatic fallback to wdutil / system_profiler SPAirPortDataType.',
      'Uses Node.js if present, or built-in Python 3 HTTP server so it runs cleanly out-of-the-box.',
    ],
    nativeCmd: '/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport -s',
  },
  linux: {
    id: 'linux',
    label: 'Linux (Ubuntu / Debian / Kali / Arch)',
    badge: 'x86_64 / ARM64',
    downloadUrl: '/api/agent/download/linux',
    filename: 'nettoolkit-agent-linux.sh',
    fileType: 'Standalone POSIX Shell Agent',
    runCommands: [
      'chmod +x ~/Downloads/nettoolkit-agent-linux.sh',
      '~/Downloads/nettoolkit-agent-linux.sh',
    ],
    binaryCompileCmd: 'bun build localNetworkAgent.js --compile --target=bun-linux-x64 --outfile nettoolkit-agent-linux',
    osNotesTitle: 'Linux NetworkManager & Raw Monitor Mode Setup',
    osNotes: [
      'Ensure NetworkManager (nmcli) or wireless-tools (iwlist / iw) is installed: sudo apt install network-manager wireless-tools iw',
      'For passive raw 802.11 monitor sweeps on a dedicated interface (e.g. wlan0):',
      'sudo ip link set wlan0 down && sudo iw wlan0 set monitor control && sudo ip link set wlan0 up',
    ],
    nativeCmd: 'nmcli -t -f SSID,BSSID,CHAN,SIGNAL,SECURITY dev wifi list',
  },
  nodejs: {
    id: 'nodejs',
    label: 'Universal Node.js CLI',
    badge: 'Zero-Dependency .js',
    downloadUrl: '/localNetworkAgent.js',
    filename: 'localNetworkAgent.js',
    fileType: 'Cross-Platform Node.js Script',
    runCommands: [
      'node localNetworkAgent.js',
      '# Or auto-sync scans to a remote NetToolkit instance:',
      `node localNetworkAgent.js --ingest=${typeof window !== 'undefined' ? window.location.origin : 'https://your-nettoolkit-url'}`,
    ],
    binaryCompileCmd: 'npx @yao-pkg/pkg localNetworkAgent.js --targets node18-win-x64,node18-macos-arm64,node18-linux-x64',
    osNotesTitle: 'Universal Node.js Bridge Features',
    osNotes: [
      'Requires Node.js 16+ with zero npm dependencies (uses only built-in http, child_process, and os modules).',
      'Listens strictly on loopback 127.0.0.1:8765 with CORS headers preconfigured for NetToolkit.',
      'Exposes both 802.11 Wi-Fi sweeps (/scan) and cross-platform subnet ARP discovery (/api/v1/local-devices).',
    ],
    nativeCmd: 'node localNetworkAgent.js',
  },
};

export const AgentDocsView: React.FC<AgentDocsViewProps> = ({ onOpenWifiMonitor }) => {
  const [selectedPlatform, setSelectedPlatform] = useState<PlatformKey>('windows');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [probeState, setProbeState] = useState<{
    checking: boolean;
    connected: boolean;
    details?: any;
    error?: string;
  }>({ checking: false, connected: false });

  useEffect(() => {
    if (typeof navigator !== 'undefined') {
      const ua = navigator.userAgent.toLowerCase();
      if (ua.includes('mac')) setSelectedPlatform('macos');
      else if (ua.includes('linux')) setSelectedPlatform('linux');
      else setSelectedPlatform('windows');
    }
    probeLocalAgent();
  }, []);

  const probeLocalAgent = async () => {
    setProbeState({ checking: true, connected: false });
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 1800);
      const res = await fetch('http://127.0.0.1:8765/health', { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        setProbeState({ checking: false, connected: true, details: data });
        return;
      }
      setProbeState({
        checking: false,
        connected: false,
        error: `Agent responded with HTTP ${res.status}`,
      });
    } catch {
      setProbeState({
        checking: false,
        connected: false,
        error: 'Not detected on http://127.0.0.1:8765. Download and start the CLI agent below.',
      });
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard?.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const spec = PLATFORM_SPECS[selectedPlatform];

  return (
    <div className="flex-1 flex flex-col bg-[#0d0d17] text-slate-100 overflow-hidden">
      {/* Action Sub-Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6 py-2.5 bg-[#121222] border-b border-white/5">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400 truncate">
            Bypass browser sandboxing with local wireless &amp; ARP bridge on port 8765
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onOpenWifiMonitor && (
            <button
              onClick={onOpenWifiMonitor}
              className="px-3 py-1.5 rounded-lg bg-[#18182f] hover:bg-[#22223f] border border-white/10 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Wifi className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open Wi-Fi Monitor</span>
            </button>
          )}
          <button
            onClick={probeLocalAgent}
            disabled={probeState.checking}
            className="px-3 py-1.5 rounded-lg bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${probeState.checking ? 'animate-spin' : ''}`} />
            <span>{probeState.checking ? 'Probing...' : 'Test Port 8765'}</span>
          </button>
        </div>
      </div>

      {/* Scrollable Content */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        <div className="max-w-5xl mx-auto space-y-6">
          {/* Live Bridge Status Banner */}
          <div
            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
              probeState.connected
                ? 'bg-emerald-950/30 border-emerald-500/40'
                : 'bg-[#121223] border-amber-500/30'
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                  probeState.connected
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-amber-500/10 border-amber-500/30 text-amber-400'
                }`}
              >
                {probeState.connected ? <CheckCircle2 className="w-5 h-5" /> : <ShieldAlert className="w-5 h-5" />}
              </div>
              <div>
                <div className="text-sm font-bold text-white flex items-center gap-2">
                  <span>
                    {probeState.connected
                      ? 'Local CLI Agent Connected on 127.0.0.1:8765'
                      : 'Local CLI Agent Not Running'}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-2 py-0.5 rounded uppercase border ${
                      probeState.connected
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : 'bg-amber-500/20 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {probeState.connected ? 'LIVE BRIDGE' : 'STANDBY'}
                  </span>
                </div>
                <p className="text-xs text-slate-300 mt-0.5">
                  {probeState.connected
                    ? `OS: ${probeState.details?.os || 'Host'} · Hostname: ${probeState.details?.hostname || 'localhost'} · Streaming raw 802.11 BSSIDs & local ARP tables with zero daily query limits.`
                    : probeState.error || 'Download the CLI agent for your OS below to unlock live over-the-air 802.11 sweeps.'}
                </p>
              </div>
            </div>
          </div>

          {/* Why Browsers Require a Local CLI Agent */}
          <div className="bg-[#121223] rounded-2xl border border-white/5 p-5 space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-cyan-400">
              <Lock className="w-4 h-4" />
              <span>Why Browser Sandboxing Blocks Raw 802.11 Monitor Sweeps</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              Modern web browsers execute inside a strict security sandbox that prohibits JavaScript from issuing raw
              802.11 frame captures, invoking OS wireless drivers (<code className="text-cyan-300">netsh</code>,{' '}
              <code className="text-cyan-300">airport</code>, <code className="text-cyan-300">nmcli/iw</code>), or reading kernel ARP neighbor caches.
              Cloud-hosted WiGLE lookups also enforce strict daily query quotas (HTTP 429). Running the lightweight CLI
              agent locally binds an authenticated loopback bridge on <code className="text-emerald-300">127.0.0.1:8765</code> so NetToolkit
              receives live physical radio airwaves directly from your hardware Wi-Fi adapter.
            </p>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-cyan-400" />
                  <span>1. Native 802.11 Radio Scan</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Queries physical 2.4 / 5 / 6 GHz channels, RSSI dBm, BSSIDs, and WPA2/WPA3 security flags directly from your Wi-Fi card.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-emerald-400" />
                  <span>2. Local Loopback CORS Bridge</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Binds only to <code className="text-slate-300">127.0.0.1:8765</code> (never exposed to public WAN) with CORS enabled for NetToolkit.
                </p>
              </div>
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5 space-y-1">
                <div className="font-bold text-white flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-purple-400" />
                  <span>3. Unlimited Quota + OUI Lookup</span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Zero daily API rate limits. Discovered BSSIDs and ARP MACs are automatically enriched via IEEE <code className="text-slate-300">maclookup.app/v2</code>.
                </p>
              </div>
            </div>
          </div>

          {/* Platform Downloads & Setup Instructions */}
          <div className="bg-[#121223] rounded-2xl border border-white/5 overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-emerald-400" />
                  <span>Download CLI Agent Binary / Launcher</span>
                </h2>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Select your operating system to download the standalone launcher or compile a native binary executable.
                </p>
              </div>

              {/* Quick All-Platform Download Chips */}
              <div className="flex flex-wrap gap-1.5">
                {(['windows', 'macos', 'linux', 'nodejs'] as PlatformKey[]).map((key) => (
                  <button
                    key={key}
                    onClick={() => setSelectedPlatform(key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      selectedPlatform === key
                        ? 'bg-cyan-600 text-white shadow-sm'
                        : 'bg-[#0b0b14] text-slate-400 hover:text-white border border-white/5'
                    }`}
                  >
                    {key === 'windows'
                      ? 'Windows'
                      : key === 'macos'
                      ? 'macOS'
                      : key === 'linux'
                      ? 'Linux'
                      : 'Node.js'}
                  </button>
                ))}
              </div>
            </div>

            <div className="p-5 space-y-5">
              {/* Primary Download Card */}
              <div className="p-4 rounded-2xl bg-[#0b0b14] border border-cyan-500/20 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-bold text-white">{spec.label}</span>
                    <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      {spec.badge}
                    </span>
                  </div>
                  <div className="text-xs text-slate-400">
                    Package: <code className="text-cyan-300 font-mono">{spec.filename}</code> · {spec.fileType}
                  </div>
                </div>

                <a
                  href={spec.downloadUrl}
                  download={spec.filename}
                  className="shrink-0 px-4 py-2.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 text-white font-semibold text-xs flex items-center justify-center gap-2 shadow-lg shadow-cyan-950/40 transition-all"
                >
                  <Download className="w-4 h-4" />
                  <span>Download {spec.filename}</span>
                </a>
              </div>

              {/* Step-by-Step Terminal Run Instructions */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200 uppercase tracking-wider">
                    Step 1 — Execute Locally in Terminal
                  </span>
                  <button
                    onClick={() => handleCopy(`run-${spec.id}`, spec.runCommands.join('\n'))}
                    className="px-2.5 py-1 rounded-lg bg-[#18182f] hover:bg-[#22223f] border border-white/10 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === `run-${spec.id}` ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copiedId === `run-${spec.id}` ? 'Copied' : 'Copy Commands'}</span>
                  </button>
                </div>
                <pre className="p-3.5 rounded-xl bg-[#07070e] border border-white/10 font-mono text-xs text-cyan-300 overflow-x-auto leading-relaxed">
                  {spec.runCommands.join('\n')}
                </pre>
              </div>

              {/* OS-Specific Wireless Permissions & Raw Monitor Notes */}
              <div className="p-4 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-2">
                <div className="text-xs font-bold text-amber-300 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>{spec.osNotesTitle}</span>
                </div>
                <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-5">
                  {spec.osNotes.map((note, idx) => (
                    <li key={idx} className="leading-relaxed">
                      {note}
                    </li>
                  ))}
                </ul>
                <div className="pt-1">
                  <span className="text-[10px] text-slate-400 uppercase font-semibold block mb-1">
                    Underlying OS Wireless Scan Command:
                  </span>
                  <code className="block p-2 rounded-lg bg-black/50 border border-white/5 font-mono text-[11px] text-emerald-300 overflow-x-auto">
                    {spec.nativeCmd}
                  </code>
                </div>
              </div>

              {/* Optional Standalone Compiled Native Binary Build */}
              <div className="p-4 rounded-xl bg-[#0b0b14] border border-white/5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-slate-200">
                    Optional: Compile Standalone Native Binary (.exe / Mach-O / ELF)
                  </span>
                  <button
                    onClick={() => handleCopy(`bin-${spec.id}`, spec.binaryCompileCmd)}
                    className="px-2 py-1 rounded bg-[#18182f] hover:bg-[#22223f] border border-white/10 text-slate-300 text-[10px] flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === `bin-${spec.id}` ? (
                      <Check className="w-3 h-3 text-emerald-400" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === `bin-${spec.id}` ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
                <p className="text-[11px] text-slate-400">
                  To distribute a single compiled executable binary with zero runtime dependencies, build{' '}
                  <code className="text-slate-300">localNetworkAgent.js</code> using Bun or Node pkg:
                </p>
                <code className="block p-2.5 rounded-lg bg-[#07070e] border border-white/10 font-mono text-[11px] text-purple-300 overflow-x-auto">
                  {spec.binaryCompileCmd}
                </code>
              </div>
            </div>
          </div>

          {/* Local HTTP Agent API Specification */}
          <div className="bg-[#121223] rounded-2xl border border-white/5 p-5 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-purple-400">
              <Server className="w-4 h-4" />
              <span>Local Agent Loopback HTTP API Specification (127.0.0.1:8765)</span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 font-mono text-xs">
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5">
                <div className="text-emerald-300 font-bold">GET /health</div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                  Returns agent status, OS platform, hostname, and active endpoints.
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5">
                <div className="text-cyan-300 font-bold">GET /scan</div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                  Triggers an immediate 802.11 sweep and returns SSID, BSSID, RSSI dBm, channel, and security.
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5">
                <div className="text-purple-300 font-bold">GET /api/v1/local-devices?network_prefix=192.168.1</div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                  Performs concurrent ping wake sweep + local ARP table extraction for live LAN MAC discovery.
                </div>
              </div>
              <div className="p-3 rounded-xl bg-[#0b0b14] border border-white/5">
                <div className="text-amber-300 font-bold">POST /api/wifi/agent-ingest</div>
                <div className="text-[11px] text-slate-400 font-sans mt-0.5">
                  Cloud relay endpoint used when passing <code className="text-slate-300">--ingest=&lt;url&gt;</code> for remote dashboards.
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
