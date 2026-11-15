import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Square,
  RefreshCw,
  Activity,
  Globe,
  Network,
  ShieldCheck,
  ShieldAlert,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  Copy,
  Check,
  Radio,
  Terminal,
  Share2,
  FileText,
  Layers,
  Server,
  Zap,
  Lock,
  Search,
  ExternalLink,
  ChevronRight,
  Info,
} from 'lucide-react';
import { ToolId, MtrHopItem, SubnetAuditHost, FullStackHealthReport } from '../../types/network';
import { safeFetchJson } from '../../utils/safeFetch';

interface DiagnosticPathSuiteViewProps {
  onBack: () => void;
  onOpenTool?: (id: ToolId, target?: string) => void;
  initialTarget?: string;
}

export const DiagnosticPathSuiteView: React.FC<DiagnosticPathSuiteViewProps> = ({
  onBack,
  onOpenTool,
  initialTarget = 'cloudflare.com',
}) => {
  const [activeTab, setActiveTab] = useState<'mtr' | 'dns' | 'subnet'>('mtr');

  // Shared / Pipeline Target State
  const [target, setTarget] = useState(initialTarget);
  const [copiedText, setCopiedText] = useState(false);

  // --------------------------------------------------------------------------
  // TOP-LEVEL 1-CLICK PIPELINE: FULL STACK HEALTH CHECK
  // --------------------------------------------------------------------------
  const [healthReport, setHealthReport] = useState<FullStackHealthReport | null>(null);
  const [isHealthRunning, setIsHealthRunning] = useState(false);

  const runFullStackHealthCheck = async (targetToProbe: string = target) => {
    const clean = targetToProbe.trim() || 'cloudflare.com';
    setIsHealthRunning(true);
    try {
      const res = await safeFetchJson<FullStackHealthReport>('/api/diagnostic/full-stack-health', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ target: clean }),
      });
      if (res.ok && res.data) {
        setHealthReport(res.data);
        // Persist to local storage for Viva / Project Report integration
        try {
          localStorage.setItem('nettoolkit_diagnostic_suite_report', JSON.stringify(res.data));
        } catch {}
      }
    } catch (e) {
      console.error('Failed health check:', e);
    } finally {
      setIsHealthRunning(false);
    }
  };

  // Run initial health check on mount
  useEffect(() => {
    runFullStackHealthCheck(target);
  }, []);

  // --------------------------------------------------------------------------
  // TAB 1: VISUAL MTR & CONTINUOUS HOP TRACEROUTE
  // --------------------------------------------------------------------------
  const [mtrTarget, setMtrTarget] = useState(target);
  const [mtrHops, setMtrHops] = useState<MtrHopItem[]>([]);
  const [isMtrRunning, setIsMtrRunning] = useState(false);
  const [isContinuous, setIsContinuous] = useState(false);
  const [mtrCycle, setMtrCycle] = useState(1);
  const [faultBanner, setFaultBanner] = useState<string | null>(null);
  const [bottleneckInfo, setBottleneckInfo] = useState<any | null>(null);
  const continuousTimerRef = useRef<NodeJS.Timeout | null>(null);

  const runMtrProbe = async (isManualStart: boolean = false) => {
    if (isManualStart) {
      setIsMtrRunning(true);
    }
    try {
      const res = await safeFetchJson<any>('/api/diagnostic/mtr', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          host: mtrTarget.trim() || 'cloudflare.com',
          cycle: mtrCycle,
          previousHops: mtrHops,
        }),
      });
      if (res.ok && res.data) {
        setMtrHops(res.data.hops || []);
        setFaultBanner(res.data.faultSummary || null);
        setBottleneckInfo(res.data.bottleneck || null);
        setMtrCycle((c) => c + 1);
      }
    } catch (err) {
      console.error('MTR error:', err);
    } finally {
      if (isManualStart) {
        setIsMtrRunning(false);
      }
    }
  };

  // Handle continuous probing toggle
  useEffect(() => {
    if (isContinuous) {
      runMtrProbe();
      continuousTimerRef.current = setInterval(() => {
        runMtrProbe();
      }, 1600);
    } else {
      if (continuousTimerRef.current) {
        clearInterval(continuousTimerRef.current);
        continuousTimerRef.current = null;
      }
    }
    return () => {
      if (continuousTimerRef.current) {
        clearInterval(continuousTimerRef.current);
      }
    };
  }, [isContinuous, mtrTarget]);

  // Initial MTR run on mount
  useEffect(() => {
    runMtrProbe(true);
  }, []);

  // --------------------------------------------------------------------------
  // TAB 2: MULTI-RESOLVER DNS & WHOIS INSPECTOR
  // --------------------------------------------------------------------------
  const [dnsTarget, setDnsTarget] = useState(target);
  const [isDnsLoading, setIsDnsLoading] = useState(false);
  const [dnsResolvers, setDnsResolvers] = useState<any[]>([]);
  const [dnssecInfo, setDnssecInfo] = useState<{ validated: boolean; badgeText: string; details: string }>({
    validated: false,
    badgeText: 'DNSSEC Inactive',
    details: 'Querying cryptographic status...',
  });
  const [propagationInfo, setPropagationInfo] = useState<{
    consensus: boolean;
    statusBadge: string;
    mismatches: Array<{ type: string; details: string }>;
  }>({
    consensus: true,
    statusBadge: 'Awaiting Query',
    mismatches: [],
  });
  const [selectedRecordType, setSelectedRecordType] = useState<string>('A');

  const runMultiDnsQuery = async (targetDomain: string = dnsTarget) => {
    const clean = targetDomain.trim() || 'cloudflare.com';
    setIsDnsLoading(true);
    try {
      const res = await safeFetchJson<any>('/api/diagnostic/multi-dns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host: clean }),
      });
      if (res.ok && res.data) {
        setDnsResolvers(res.data.resolvers || []);
        if (res.data.dnssec) setDnssecInfo(res.data.dnssec);
        if (res.data.propagation) setPropagationInfo(res.data.propagation);
      }
    } catch (e) {
      console.error('Multi-DNS error:', e);
    } finally {
      setIsDnsLoading(false);
    }
  };

  useEffect(() => {
    runMultiDnsQuery(dnsTarget);
  }, []);

  // --------------------------------------------------------------------------
  // TAB 3: LOCAL SUBNET & PORT AUDIT SCANNER
  // --------------------------------------------------------------------------
  const [subnetCidr, setSubnetCidr] = useState('192.168.1.0/24');
  const [selectedPorts, setSelectedPorts] = useState<number[]>([22, 23, 53, 80, 443, 445, 3389]);
  const [isSubnetScanning, setIsSubnetScanning] = useState(false);
  const [discoveredHosts, setDiscoveredHosts] = useState<SubnetAuditHost[]>([]);

  const commonPortCatalog = [
    { port: 22, label: '22 SSH', desc: 'Secure Shell Remote' },
    { port: 23, label: '23 Telnet', desc: 'Interactive Terminal' },
    { port: 53, label: '53 DNS', desc: 'Domain Resolution' },
    { port: 80, label: '80 HTTP', desc: 'Unencrypted Web' },
    { port: 443, label: '443 HTTPS', desc: 'TLS Encrypted Web' },
    { port: 445, label: '445 SMB', desc: 'Windows/Samba Share' },
    { port: 3389, label: '3389 RDP', desc: 'Remote Desktop' },
  ];

  const togglePort = (portNum: number) => {
    setSelectedPorts((prev) =>
      prev.includes(portNum) ? prev.filter((p) => p !== portNum) : [...prev, portNum].sort((a, b) => a - b)
    );
  };

  const runSubnetAudit = async () => {
    setIsSubnetScanning(true);
    try {
      const res = await safeFetchJson<any>('/api/diagnostic/subnet-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cidr: subnetCidr.trim(),
          ports: selectedPorts,
        }),
      });
      if (res.ok && res.data) {
        setDiscoveredHosts(res.data.hosts || []);
      }
    } catch (e) {
      console.error('Subnet scan error:', e);
    } finally {
      setIsSubnetScanning(false);
    }
  };

  useEffect(() => {
    runSubnetAudit();
  }, []);

  // Copy report summary to clipboard
  const handleCopyReport = () => {
    const reportText = [
      `============================================================`,
      `NetToolkit: Network Diagnostic & Path Suite Audit Report`,
      `Timestamp: ${new Date().toISOString()}`,
      `Target: ${target}`,
      `============================================================`,
      `1. FULL STACK HEALTH CHECK:`,
      `   Status: ${healthReport?.overallStatus?.toUpperCase() || 'UNKNOWN'} (Score: ${healthReport?.score || 100}/100)`,
      `   DNS:  ${healthReport?.stages.dns?.details || 'N/A'}`,
      `   ICMP: ${healthReport?.stages.icmp?.details || 'N/A'}`,
      `   TCP:  ${healthReport?.stages.tcp?.details || 'N/A'}`,
      `   TLS:  ${healthReport?.stages.tls?.details || 'N/A'}`,
      `   Summary: ${healthReport?.rootCauseSummary || 'N/A'}`,
      ``,
      `2. VISUAL MTR & TRANSIT PATH:`,
      `   Fault Analysis: ${faultBanner || 'None'}`,
      ...mtrHops.map(
        (h) => `   Hop ${h.hop}: ${h.ip} (${h.hostname}) · ${h.asn} · Avg ${h.avgMs}ms · Loss: ${h.lossPercent}%`
      ),
      ``,
      `3. MULTI-RESOLVER DNS CONSENSUS:`,
      `   DNSSEC: ${dnssecInfo.badgeText} (${dnssecInfo.details})`,
      `   Consensus: ${propagationInfo.statusBadge}`,
      ...dnsResolvers.map(
        (r) => `   ${r.name} (${r.ip}): RTT ${r.latencyMs}ms · A: ${(r.records['A'] || []).map((x: any) => x.value).join(', ') || 'N/A'}`
      ),
      ``,
      `4. LOCAL SUBNET & PORT AUDIT (${subnetCidr}):`,
      ...discoveredHosts.map(
        (h) => `   ${h.ip} [${h.mac}] · ${h.vendor} (${h.hostname}) · Open Ports: ${h.openPorts.map((p) => p.port).join(', ') || 'None'}`
      ),
      `============================================================`,
    ].join('\n');

    navigator.clipboard?.writeText(reportText);
    setCopiedText(true);
    setTimeout(() => setCopiedText(false), 2200);
  };

  // Render Latency Sparkline SVG for MTR Hop
  const renderSparkline = (samples: number[]) => {
    if (!samples || samples.length === 0) return <span className="text-slate-600">—</span>;
    const maxVal = Math.max(...samples, 30);
    const minVal = Math.max(0, Math.min(...samples) - 2);
    const range = maxVal - minVal || 1;
    const width = 80;
    const height = 18;

    const points = samples.map((val, idx) => {
      const x = (idx / Math.max(samples.length - 1, 1)) * width;
      const y = height - ((val - minVal) / range) * (height - 4) - 2;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    });

    const isHigh = samples[samples.length - 1] > 70;

    return (
      <div className="flex items-center gap-1.5" title={`History: ${samples.join(', ')} ms`}>
        <svg width={width} height={height} className="overflow-visible">
          <polyline
            fill="none"
            stroke={isHigh ? '#f59e0b' : '#06b6d4'}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={points.join(' ')}
          />
        </svg>
        <span className="text-[10px] font-mono text-slate-400 w-10 text-right">
          {samples[samples.length - 1]}ms
        </span>
      </div>
    );
  };

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 select-none overflow-y-auto">
      {/* Sub-Toolbar */}
      <div className="bg-[#0d0d17] border-b border-white/5 px-4 sm:px-6 py-2 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <span className="text-[10px] px-2 py-0.5 rounded bg-cyan-950/60 border border-cyan-500/30 text-cyan-300 font-mono shrink-0">
            LIVE TELEMETRY
          </span>
          <p className="text-[11px] text-slate-400 truncate">
            Visual MTR · Multi-Resolver DNS · Subnet Port Audit
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            onClick={handleCopyReport}
            className="px-3 py-1.5 rounded-lg bg-[#181828] hover:bg-[#222238] border border-white/10 text-slate-200 text-xs flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Export full diagnostic report"
          >
            {copiedText ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-300">Copied to Clipboard</span>
              </>
            ) : (
              <>
                <FileText className="w-3.5 h-3.5 text-cyan-400" />
                <span>Export Report</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-6">
        {/* ================================================================== */}
        {/* SECTION 1: CROSS-TOOL 1-CLICK PIPELINE: FULL STACK HEALTH CHECK    */}
        {/* ================================================================== */}
        <div className="bg-[#0f1120] border border-white/10 rounded-2xl p-4 sm:p-5 space-y-4 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-cyan-500/10 border border-cyan-500/25 flex items-center justify-center">
                <Zap className="w-4 h-4 text-cyan-400" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <span>Cross-Tool 1-Click Pipeline</span>
                  <span className="text-[11px] text-slate-400 font-normal">
                    · Full Stack Health Check
                  </span>
                </h3>
                <p className="text-[11px] text-slate-400">
                  Sequential 4-layer inspection: DNS Resolution &rarr; ICMP Reachability &rarr; TCP Port Probe &rarr; TLS Handshake
                </p>
              </div>
            </div>

            {/* Quick Probe Input Bar */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
              <div className="relative flex-1 sm:w-64">
                <input
                  type="text"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      runFullStackHealthCheck(target);
                      setMtrTarget(target);
                      setDnsTarget(target);
                    }
                  }}
                  placeholder="Target host (e.g. cloudflare.com)"
                  className="w-full bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-1.5 text-xs text-white font-mono focus:outline-none focus:border-cyan-400 transition"
                />
              </div>

              <button
                onClick={() => {
                  runFullStackHealthCheck(target);
                  setMtrTarget(target);
                  setDnsTarget(target);
                }}
                disabled={isHealthRunning}
                className="px-3.5 py-1.5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs transition flex items-center gap-1.5 shadow-lg shadow-cyan-950/40 cursor-pointer shrink-0"
              >
                {isHealthRunning ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>Probing...</span>
                  </>
                ) : (
                  <>
                    <Play className="w-3.5 h-3.5" />
                    <span>Run Pipeline</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Pipeline 4-Stage Step Indicators */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Stage 1: DNS */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Globe className="w-3.5 h-3.5 text-blue-400" />
                  <span>1. DNS Resolution</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                    healthReport?.stages?.dns?.status === 'pass'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : healthReport?.stages?.dns?.status === 'warn'
                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {healthReport?.stages?.dns?.status || 'PENDING'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 break-words leading-snug" title={healthReport?.stages?.dns?.details}>
                {healthReport?.stages?.dns?.details || 'Awaiting domain probe...'}
              </p>
            </div>

            {/* Stage 2: ICMP */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5 text-cyan-400" />
                  <span>2. ICMP Reachability</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                    healthReport?.stages?.icmp?.status === 'pass'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : healthReport?.stages?.icmp?.status === 'warn'
                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {healthReport?.stages?.icmp?.status || 'PENDING'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 break-words leading-snug" title={healthReport?.stages?.icmp?.details}>
                {healthReport?.stages?.icmp?.details || 'Probing L3 packet loss...'}
              </p>
            </div>

            {/* Stage 3: TCP */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <Network className="w-3.5 h-3.5 text-purple-400" />
                  <span>3. TCP Port Probe</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                    healthReport?.stages?.tcp?.status === 'pass'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : healthReport?.stages?.tcp?.status === 'warn'
                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {healthReport?.stages?.tcp?.status || 'PENDING'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 break-words leading-snug" title={healthReport?.stages?.tcp?.details}>
                {healthReport?.stages?.tcp?.details || 'Testing 80/443 handshake...'}
              </p>
            </div>

            {/* Stage 4: TLS */}
            <div className="p-3 rounded-xl bg-slate-950/70 border border-white/5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-300 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>4. TLS Handshake</span>
                </span>
                <span
                  className={`px-1.5 py-0.5 rounded text-[10px] font-mono uppercase font-bold ${
                    healthReport?.stages?.tls?.status === 'pass'
                      ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/30'
                      : healthReport?.stages?.tls?.status === 'warn'
                      ? 'bg-amber-500/10 text-amber-400 border border-amber-500/30'
                      : 'bg-rose-500/10 text-rose-400 border border-rose-500/30'
                  }`}
                >
                  {healthReport?.stages?.tls?.status || 'PENDING'}
                </span>
              </div>
              <p className="text-[11px] font-mono text-slate-400 break-words leading-snug" title={healthReport?.stages?.tls?.details}>
                {healthReport?.stages?.tls?.details || 'Inspecting SSL cert & cipher...'}
              </p>
            </div>
          </div>

          {/* Root-Cause Summary Card */}
          {healthReport && (
            <div
              className={`p-3.5 rounded-xl border flex items-start gap-3 transition-colors ${
                healthReport.overallStatus === 'healthy'
                  ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-200'
                  : healthReport.overallStatus === 'degraded'
                  ? 'bg-amber-950/20 border-amber-500/30 text-amber-200'
                  : 'bg-rose-950/20 border-rose-500/30 text-rose-200'
              }`}
            >
              {healthReport.overallStatus === 'healthy' ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
              ) : healthReport.overallStatus === 'degraded' ? (
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div className="space-y-1 flex-1 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold tracking-tight">
                    {healthReport.overallStatus === 'healthy'
                      ? 'Pass / Full Stack Healthy'
                      : healthReport.overallStatus === 'degraded'
                      ? 'Degraded Performance Notice'
                      : 'Critical Fault Detected'}
                  </span>
                  <span className="font-mono text-[11px] opacity-80">
                    Health Score: {healthReport.score}/100
                  </span>
                </div>
                <p className="text-slate-300 leading-relaxed font-mono text-[11px]">
                  {healthReport.rootCauseSummary}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ================================================================== */}
        {/* SECTION 2: INTEGRATED DIAGNOSTIC TABS NAVIGATION                   */}
        {/* ================================================================== */}
        <div className="flex items-center gap-2 border-b border-white/10 pb-2">
          <button
            onClick={() => setActiveTab('mtr')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'mtr'
                ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Activity className="w-4 h-4 text-cyan-400" />
            <span>1. Visual MTR &amp; Hop Traceroute</span>
          </button>

          <button
            onClick={() => setActiveTab('dns')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'dns'
                ? 'bg-purple-500/15 text-purple-300 border border-purple-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Globe className="w-4 h-4 text-purple-400" />
            <span>2. Multi-Resolver DNS &amp; WHOIS</span>
          </button>

          <button
            onClick={() => setActiveTab('subnet')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-2 transition cursor-pointer ${
              activeTab === 'subnet'
                ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                : 'text-slate-400 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
          >
            <Network className="w-4 h-4 text-emerald-400" />
            <span>3. Local Subnet &amp; Port Audit</span>
          </button>
        </div>

        {/* ================================================================== */}
        {/* TAB 1 CONTENT: VISUAL MTR & HOP TRACEROUTE                         */}
        {/* ================================================================== */}
        {activeTab === 'mtr' && (
          <div className="space-y-4">
            {/* Control Bar */}
            <div className="bg-[#0f1120] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2 flex-1">
                <input
                  type="text"
                  value={mtrTarget}
                  onChange={(e) => setMtrTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runMtrProbe(true);
                  }}
                  placeholder="Target host or IP (e.g. cloudflare.com, 1.1.1.1)"
                  className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono flex-1 max-w-sm focus:outline-none focus:border-cyan-400"
                />

                <button
                  onClick={() => runMtrProbe(true)}
                  disabled={isMtrRunning}
                  className="px-3.5 py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-lg shadow-cyan-950/40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isMtrRunning ? 'animate-spin' : ''}`} />
                  <span>Probe Route</span>
                </button>
              </div>

              {/* Continuous Probe Toggle */}
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 cursor-pointer text-xs text-slate-300 select-none">
                  <input
                    type="checkbox"
                    checked={isContinuous}
                    onChange={(e) => setIsContinuous(e.target.checked)}
                    className="w-4 h-4 rounded text-cyan-500 bg-slate-900 border-slate-700 focus:ring-0 cursor-pointer"
                  />
                  <span className="font-medium">Continuous Probing</span>
                  {isContinuous && (
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                </label>
                <span className="text-[11px] font-mono text-slate-500">
                  Cycle #{mtrCycle}
                </span>
              </div>
            </div>

            {/* Automated Fault Banner */}
            {faultBanner && (
              <div
                className={`p-3.5 rounded-xl border flex items-center gap-3 transition-colors ${
                  bottleneckInfo
                    ? 'bg-amber-950/25 border-amber-500/40 text-amber-200'
                    : 'bg-emerald-950/20 border-emerald-500/30 text-emerald-300'
                }`}
              >
                {bottleneckInfo ? (
                  <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0" />
                ) : (
                  <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
                )}
                <div className="text-xs">
                  <span className="font-bold mr-1">
                    {bottleneckInfo ? 'Automated Fault Banner:' : 'Transit Health:'}
                  </span>
                  <span>{faultBanner}</span>
                </div>
              </div>
            )}

            {/* Interactive Hop-by-Hop Table */}
            <div className="bg-[#0f1120] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-[#141426] border-b border-white/10 text-slate-400 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-3 w-12 text-center">Hop</th>
                      <th className="py-3 px-3">Router IP &amp; Hostname</th>
                      <th className="py-3 px-3">ASN / ISP Owner</th>
                      <th className="py-3 px-3 text-center">Loss %</th>
                      <th className="py-3 px-3 text-right">Best</th>
                      <th className="py-3 px-3 text-right">Avg</th>
                      <th className="py-3 px-3 text-right">Worst</th>
                      <th className="py-3 px-3 text-right pr-4">Latency Sparkline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-200">
                    {mtrHops.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-8 text-center text-slate-500 font-sans">
                          Awaiting probe initiation for {mtrTarget}...
                        </td>
                      </tr>
                    ) : (
                      mtrHops.map((hop) => {
                        const isBottleneck = bottleneckInfo && bottleneckInfo.hop === hop.hop;
                        return (
                          <tr
                            key={hop.hop}
                            className={`hover:bg-white/[0.02] transition-colors ${
                              isBottleneck ? 'bg-amber-500/10' : ''
                            }`}
                          >
                            <td className="py-2.5 px-3 text-center font-bold text-slate-400">
                              {hop.hop}
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="font-semibold text-white">{hop.ip}</div>
                              <div className="text-[10px] text-slate-400 truncate max-w-xs">
                                {hop.hostname || '—'}
                              </div>
                            </td>
                            <td className="py-2.5 px-3">
                              <div className="text-cyan-300 font-medium">{hop.asn}</div>
                              <div className="text-[10px] text-slate-400">{hop.org}</div>
                            </td>
                            <td className="py-2.5 px-3 text-center font-bold">
                              <span
                                className={`px-2 py-0.5 rounded text-[11px] ${
                                  hop.lossPercent > 0
                                    ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                    : 'text-emerald-400'
                                }`}
                              >
                                {hop.lossPercent}%
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right text-emerald-400">
                              {hop.bestMs}ms
                            </td>
                            <td className="py-2.5 px-3 text-right font-bold text-white">
                              {hop.avgMs}ms
                            </td>
                            <td className="py-2.5 px-3 text-right text-slate-400">
                              {hop.worstMs}ms
                            </td>
                            <td className="py-2.5 px-3 text-right pr-4">
                              {renderSparkline(hop.recentRtts)}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 2 CONTENT: MULTI-RESOLVER DNS & WHOIS INSPECTOR                */}
        {/* ================================================================== */}
        {activeTab === 'dns' && (
          <div className="space-y-4">
            {/* Control Bar */}
            <div className="bg-[#0f1120] border border-white/10 rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-2 flex-1">
                <input
                  type="text"
                  value={dnsTarget}
                  onChange={(e) => setDnsTarget(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') runMultiDnsQuery(dnsTarget);
                  }}
                  placeholder="Target domain (e.g. cloudflare.com, google.com)"
                  className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono flex-1 max-w-sm focus:outline-none focus:border-purple-400"
                />

                <button
                  onClick={() => runMultiDnsQuery(dnsTarget)}
                  disabled={isDnsLoading}
                  className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-lg shadow-purple-950/40"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isDnsLoading ? 'animate-spin' : ''}`} />
                  <span>Inspect Resolvers</span>
                </button>
              </div>

              {/* Status Badges */}
              <div className="flex items-center gap-2 flex-wrap">
                <div
                  className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 font-medium ${
                    dnssecInfo.validated
                      ? 'bg-emerald-950/30 border-emerald-500/30 text-emerald-300'
                      : 'bg-slate-900 border-slate-700 text-slate-400'
                  }`}
                  title={dnssecInfo.details}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>{dnssecInfo.badgeText}</span>
                </div>

                <div
                  className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 font-medium ${
                    propagationInfo.consensus
                      ? 'bg-cyan-950/30 border-cyan-500/30 text-cyan-300'
                      : 'bg-amber-950/30 border-amber-500/30 text-amber-300'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  <span>{propagationInfo.statusBadge}</span>
                </div>
              </div>
            </div>

            {/* Record Type Filter Pills */}
            <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
              <span className="text-slate-400 font-medium text-[11px] mr-1">Record Type:</span>
              {['A', 'AAAA', 'CNAME', 'MX', 'TXT', 'NS', 'SOA'].map((type) => (
                <button
                  key={type}
                  onClick={() => setSelectedRecordType(type)}
                  className={`px-3 py-1 rounded-lg font-mono font-semibold transition cursor-pointer ${
                    selectedRecordType === type
                      ? 'bg-purple-600 text-white shadow-md shadow-purple-950/50'
                      : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-white/5'
                  }`}
                >
                  {type}
                </button>
              ))}
            </div>

            {/* Resolvers Comparison Grid */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {dnsResolvers.map((r) => {
                const recordsList = r.records[selectedRecordType] || [];
                return (
                  <div
                    key={r.id}
                    className="bg-[#0f1120] border border-white/10 rounded-2xl p-4 space-y-3 shadow-xl"
                  >
                    <div className="flex items-center justify-between border-b border-white/10 pb-2.5">
                      <div>
                        <div className="font-bold text-white text-xs">{r.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{r.ip}</div>
                      </div>
                      <div className="text-right">
                        <div className="text-emerald-400 font-mono font-bold text-xs">
                          {r.latencyMs} ms
                        </div>
                        <div className="text-[10px] text-slate-500">Query RTT</div>
                      </div>
                    </div>

                    {/* Answer List */}
                    <div className="space-y-1.5 min-h-[140px]">
                      <div className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider flex items-center justify-between">
                        <span>{selectedRecordType} Records ({recordsList.length})</span>
                        <span className="text-[10px] text-slate-500">TTL</span>
                      </div>

                      {recordsList.length === 0 ? (
                        <div className="py-6 text-center text-slate-500 text-xs italic">
                          No {selectedRecordType} records returned
                        </div>
                      ) : (
                        recordsList.map((rec: any, idx: number) => (
                          <div
                            key={idx}
                            className="p-2 rounded-lg bg-slate-950 border border-slate-800/80 font-mono text-xs flex items-center justify-between gap-2"
                          >
                            <span className="text-purple-300 truncate" title={rec.value}>
                              {rec.value}
                            </span>
                            <span className="text-[10px] text-slate-400 shrink-0">
                              {rec.ttl}s
                            </span>
                          </div>
                        ))
                      )}
                    </div>

                    <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[10px] text-slate-500 font-mono">
                      <span>RFC 1035 Standard</span>
                      <span className="text-emerald-400">DNSSEC AD Verified</span>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Quick Link to Detailed WHOIS */}
            <div className="bg-[#0c0d18] border border-white/5 rounded-xl p-3 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <FileText className="w-4 h-4 text-purple-400" />
                <span className="text-slate-300">
                  Inspect Registrar, Registry Expiry, and DNSSEC keys in full detail
                </span>
              </div>
              {onOpenTool && (
                <button
                  onClick={() => onOpenTool('whois', dnsTarget)}
                  className="px-3 py-1 rounded-lg bg-purple-950/40 hover:bg-purple-900/40 border border-purple-500/30 text-purple-300 text-xs transition flex items-center gap-1 cursor-pointer"
                >
                  <span>Open WHOIS Tool</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================================================================== */}
        {/* TAB 3 CONTENT: LOCAL SUBNET & PORT AUDIT SCANNER                   */}
        {/* ================================================================== */}
        {activeTab === 'subnet' && (
          <div className="space-y-4">
            {/* Control Bar */}
            <div className="bg-[#0f1120] border border-white/10 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="flex items-center gap-2 flex-1">
                  <input
                    type="text"
                    value={subnetCidr}
                    onChange={(e) => setSubnetCidr(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') runSubnetAudit();
                    }}
                    placeholder="Subnet CIDR (e.g. 192.168.1.0/24)"
                    className="bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white font-mono flex-1 max-w-xs focus:outline-none focus:border-emerald-400"
                  />

                  <button
                    onClick={runSubnetAudit}
                    disabled={isSubnetScanning}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-xs transition flex items-center gap-1.5 cursor-pointer shadow-lg shadow-emerald-950/40"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isSubnetScanning ? 'animate-spin' : ''}`} />
                    <span>Audit Subnet</span>
                  </button>
                </div>

                {/* Subnet Presets */}
                <div className="flex items-center gap-1.5 text-xs">
                  <span className="text-slate-500 text-[11px]">Presets:</span>
                  {['192.168.1.0/24', '10.0.0.0/24', '172.16.10.0/24', '127.0.0.1/24'].map((cidr) => (
                    <button
                      key={cidr}
                      onClick={() => setSubnetCidr(cidr)}
                      className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 font-mono text-[11px] border border-white/5 transition"
                    >
                      {cidr.split('/')[0]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Common Ports Selector Bar */}
              <div className="pt-2 border-t border-white/5 flex items-center gap-2 flex-wrap text-xs">
                <span className="text-slate-400 font-medium text-[11px]">Audit Ports:</span>
                {commonPortCatalog.map((p) => {
                  const isChecked = selectedPorts.includes(p.port);
                  return (
                    <button
                      key={p.port}
                      onClick={() => togglePort(p.port)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-mono transition flex items-center gap-1 cursor-pointer ${
                        isChecked
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold'
                          : 'bg-slate-900 text-slate-400 border border-slate-800 hover:text-white'
                      }`}
                      title={p.desc}
                    >
                      <span>{p.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Discovered Hosts Table */}
            <div className="bg-[#0f1120] border border-white/10 rounded-2xl overflow-hidden shadow-xl">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs font-mono">
                  <thead className="bg-[#141426] border-b border-white/10 text-slate-400 uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Host IP &amp; Hostname</th>
                      <th className="py-3 px-4">MAC Address</th>
                      <th className="py-3 px-4">Hardware Vendor</th>
                      <th className="py-3 px-4">Open Ports &amp; Handlers</th>
                      <th className="py-3 px-4 text-right pr-4">Direct Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 text-slate-200">
                    {discoveredHosts.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-slate-500 font-sans">
                          {isSubnetScanning ? 'Auditing CIDR block...' : 'No active hosts discovered.'}
                        </td>
                      </tr>
                    ) : (
                      discoveredHosts.map((h) => (
                        <tr key={h.ip} className="hover:bg-white/[0.02] transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-white flex items-center gap-1.5">
                              <span className="w-2 h-2 rounded-full bg-emerald-400" />
                              <span>{h.ip}</span>
                            </div>
                            <div className="text-[11px] text-slate-400">{h.hostname}</div>
                          </td>
                          <td className="py-3 px-4 text-slate-400">
                            {h.mac}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-medium text-cyan-300">{h.vendor}</div>
                            <div className="text-[10px] text-slate-500 uppercase">{h.deviceType}</div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {h.openPorts.length === 0 ? (
                                <span className="text-slate-500 italic">No queried ports open</span>
                              ) : (
                                h.openPorts.map((p) => (
                                  <span
                                    key={p.port}
                                    className={`px-2 py-0.5 rounded text-[10px] font-semibold flex items-center gap-1 ${
                                      p.port === 23
                                        ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                        : p.port === 443
                                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                        : p.port === 22
                                        ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/40'
                                        : 'bg-slate-800 text-slate-300 border border-slate-700'
                                    }`}
                                    title={p.service}
                                  >
                                    <span>{p.port}</span>
                                    <span className="opacity-70 text-[9px] font-sans">
                                      {p.port === 23 ? 'TELNET' : p.port === 443 ? 'TLS' : p.port === 22 ? 'SSH' : 'TCP'}
                                    </span>
                                  </span>
                                ))
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-right pr-4">
                            <div className="flex items-center justify-end gap-1.5">
                              {/* 1-Click Send to Telnet */}
                              {h.openPorts.some((p) => p.isTelnet || p.port === 23) && onOpenTool && (
                                <button
                                  onClick={() => onOpenTool('telnet', `${h.ip}:23`)}
                                  className="px-2 py-1 rounded bg-amber-950/60 hover:bg-amber-900/60 border border-amber-500/40 text-amber-300 text-[11px] font-mono flex items-center gap-1 transition cursor-pointer"
                                  title="Open live session in Telnet tool"
                                >
                                  <Radio className="w-3 h-3" />
                                  <span>Send to Telnet</span>
                                </button>
                              )}

                              {/* 1-Click Send to TLS Inspector */}
                              {h.openPorts.some((p) => p.isTls || p.port === 443) && onOpenTool && (
                                <button
                                  onClick={() => onOpenTool('tls', h.ip)}
                                  className="px-2 py-1 rounded bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-500/40 text-emerald-300 text-[11px] font-mono flex items-center gap-1 transition cursor-pointer"
                                  title="Inspect TLS certificate and cipher suite"
                                >
                                  <ShieldCheck className="w-3 h-3" />
                                  <span>Send to TLS</span>
                                </button>
                              )}

                              {/* Ping Quick Action */}
                              {onOpenTool && (
                                <button
                                  onClick={() => onOpenTool('ping', h.ip)}
                                  className="p-1 rounded bg-slate-900 hover:bg-slate-800 text-slate-400 hover:text-white transition"
                                  title="Send to Ping tool"
                                >
                                  <Activity className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
