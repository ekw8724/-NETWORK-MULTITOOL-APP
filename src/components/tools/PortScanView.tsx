import React, { useState, useRef } from 'react';
import {
  Play,
  Square,
  Trash2,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Shield,
  Info,
  Sliders,
  ChevronDown,
  Copy,
  Check,
  WifiOff,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import { TargetInputField } from '../TargetInputField';
import { runPortScan } from '../../services/networkProbes';
import { getPortDescription, COMMON_PORTS } from '../../data/commonPorts';
import { PortStatus, ProbeDataSource } from '../../types/network';

interface PortScanViewProps {
  onBack?: () => void;
  initialHost?: string;
}

export const PortScanView: React.FC<PortScanViewProps> = ({ initialHost = '1.1.1.1' }) => {
  const [host, setHost] = useState(initialHost);
  const [preset, setPreset] = useState<'common' | 'web' | 'database' | 'custom'>('common');
  const [customRange, setCustomRange] = useState('20-100');
  const [isScanning, setIsScanning] = useState(false);
  const [wasStopped, setWasStopped] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [results, setResults] = useState<PortStatus[]>([]);
  const [dataSource, setDataSource] = useState<ProbeDataSource | null>(null);
  const [progress, setProgress] = useState({ scanned: 0, total: 0 });
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const abortRef = useRef<boolean>(false);

  const getPortsToScan = (): number[] => {
    if (preset === 'web') return [80, 443, 8080, 8443, 8000, 3000, 5000];
    if (preset === 'database') return [3306, 5432, 1433, 1521, 6379, 27017, 9200];
    if (preset === 'custom') {
      if (customRange.includes(',')) {
        return customRange
          .split(',')
          .map((p) => parseInt(p.trim(), 10))
          .filter((p) => !isNaN(p) && p > 0 && p <= 65535)
          .slice(0, 100);
      }
      const parts = customRange.split('-').map((p) => parseInt(p.trim(), 10));
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        const start = Math.max(1, Math.min(parts[0], parts[1]));
        const end = Math.min(65535, Math.min(Math.max(parts[0], parts[1]), start + 99));
        const list = [];
        for (let p = start; p <= end; p++) list.push(p);
        return list;
      }
    }
    return COMMON_PORTS.filter((p) => p.isCommon)
      .map((p) => p.port)
      .slice(0, 16);
  };

  const handleStop = () => {
    abortRef.current = true;
    setIsScanning(false);
    setWasStopped(true);
  };

  const startScan = async () => {
    if (!host.trim()) return;
    setErrorMessage(null);
    setWasStopped(false);
    abortRef.current = false;
    setIsScanning(true);
    setResults([]);
    setDataSource(null);
    const ports = getPortsToScan();
    setProgress({ scanned: 0, total: ports.length });

    try {
      const chunkSize = 10;
      for (let i = 0; i < ports.length; i += chunkSize) {
        if (abortRef.current) break;
        const chunk = ports.slice(i, i + chunkSize);
        const batchResults = await runPortScan(host.trim(), chunk);
        if (abortRef.current) break;
        if (batchResults.length > 0 && batchResults[0].source) {
          setDataSource(batchResults[0].source);
        }
        setResults((prev) => [...prev, ...batchResults]);
        setProgress({ scanned: Math.min(i + chunkSize, ports.length), total: ports.length });
      }
    } catch (err: any) {
      setErrorMessage(err.message || 'Port scan interrupted');
    } finally {
      setIsScanning(false);
    }
  };

  const openCount = results.filter((r) => r.status === 'open').length;

  const renderStatusBadge = () => {
    if (isScanning) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Scanning ({progress.scanned}/{progress.total})</span>
        </span>
      );
    }
    if (dataSource === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span>Live TCP Scan</span>
        </span>
      );
    }
    if (dataSource === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
          <WifiOff className="w-3 h-3" />
          <span>Offline Fallback</span>
        </span>
      );
    }
    if (dataSource === 'fallback') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
          <AlertTriangle className="w-3 h-3" />
          <span>Sandbox Fallback</span>
        </span>
      );
    }
    return null;
  };

  const handleCopySummary = () => {
    const summary = results.map((r) => `${r.port}: ${r.status}`).join('\n');
    navigator.clipboard?.writeText(`Port Scan on ${host}:\n${summary}`);
    setCopiedSummary(true);
    setTimeout(() => setCopiedSummary(false), 2000);
  };

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-4">
        {/* Primary Focused Input + Single Primary Action */}
        <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Target Host or IP
            </span>
            {renderStatusBadge()}
          </div>

          <TargetInputField
            value={host}
            onChange={setHost}
            onEnter={() => {
              if (!isScanning) startScan();
            }}
            placeholder="Host, IP, or domain (e.g. 1.1.1.1)"
          />

          {isScanning ? (
            <button
              onClick={handleStop}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Scan</span>
            </button>
          ) : (
            <button
              onClick={startScan}
              disabled={!host.trim()}
              className="w-full min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Scan Common Ports</span>
            </button>
          )}
        </section>

        {wasStopped && (
          <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-[11px] flex items-center justify-between">
            <span>Scan stopped by user.</span>
            <button onClick={() => setWasStopped(false)} className="text-amber-300 hover:text-white cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/30 text-rose-200 text-[11px] flex items-center justify-between">
            <span>{errorMessage}</span>
            <button onClick={() => setErrorMessage(null)} className="text-rose-300 hover:text-white cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Results Section */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Scan Results ({progress.scanned}/{progress.total || getPortsToScan().length})
            </span>
            <span className="text-[11px] font-mono text-emerald-400 font-semibold">
              {openCount} open
            </span>
          </div>

          {results.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f0f1b] border border-white/10 flex flex-col items-center justify-center text-slate-400 text-xs text-center space-y-2">
              <Shield className="w-7 h-7 text-slate-600 stroke-[1.5]" />
              <span>Enter a target above and tap Scan Common Ports.</span>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
              {results.map((item) => (
                <div
                  key={item.port}
                  className={`min-h-[54px] px-4 py-3 flex items-center justify-between gap-3 ${
                    item.status === 'open' ? 'bg-emerald-950/15' : ''
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.status === 'open' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                    ) : item.status === 'filtered' ? (
                      <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
                    ) : (
                      <XCircle className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[13px] font-medium text-white font-mono">
                        Port {item.port}{' '}
                        <span className="font-sans text-[11px] text-slate-400 font-normal">
                          · {item.service || getPortDescription(item.port)}
                        </span>
                      </div>
                      {item.banner && (
                        <div className="text-[11px] font-mono text-cyan-300/80 break-all leading-snug">
                          {item.banner}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    <span
                      className={`text-[11px] font-semibold uppercase tracking-wide ${
                        item.status === 'open'
                          ? 'text-emerald-400'
                          : item.status === 'filtered'
                          ? 'text-amber-400'
                          : 'text-slate-400'
                      }`}
                    >
                      {item.status}
                    </span>
                    {item.status === 'open' && (
                      <div className="text-[10px] text-slate-400 font-mono tabular-nums">
                        {item.latencyMs} ms
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Closed-by-default Advanced Options Accordion */}
        <section className="rounded-2xl bg-[#0e0e19] border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => setShowAdvanced((prev) => !prev)}
            className="w-full min-h-[52px] px-4 py-3 flex items-center justify-between text-left hover:bg-white/[0.02] transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-3 min-w-0">
              <Sliders className="w-4 h-4 text-slate-400 shrink-0" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-slate-200">Advanced Options</div>
                <div className="text-[11px] text-slate-400 leading-snug">
                  Port presets ({preset}), custom range, legend &amp; export
                </div>
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ${
                showAdvanced ? 'rotate-180' : ''
              }`}
            />
          </button>

          {showAdvanced && (
            <div className="px-4 pb-4 pt-3 border-t border-white/5 space-y-4">
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Port Preset
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['common', 'web', 'database', 'custom'] as const).map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setPreset(p)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg border capitalize text-xs font-medium cursor-pointer transition-colors ${
                        preset === p
                          ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                          : 'bg-[#151524] border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
                {preset === 'custom' && (
                  <input
                    type="text"
                    value={customRange}
                    onChange={(e) => setCustomRange(e.target.value)}
                    placeholder="e.g. 20-100 or 22,80,443"
                    className="w-full min-h-[40px] bg-[#151524] border border-white/10 rounded-xl px-3 text-xs font-mono text-white outline-none focus:border-cyan-500/40"
                  />
                )}
              </div>

              <div className="p-3 rounded-xl bg-black/30 border border-white/5 text-[11px] text-slate-400 flex items-start gap-2">
                <Info className="w-3.5 h-3.5 text-cyan-400 shrink-0 mt-0.5" />
                <span>
                  Closed = host sent TCP RST (host reachable) · Filtered = dropped by firewall
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={handleCopySummary}
                  disabled={results.length === 0}
                  className="min-h-[42px] px-3 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {copiedSummary ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Summary</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setResults([]);
                    setWasStopped(false);
                    setDataSource(null);
                  }}
                  className="min-h-[42px] px-3 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear Results</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
