import React, { useState, useRef } from 'react';
import {
  Play,
  Square,
  Trash2,
  Share2,
  GitFork,
  AlertCircle,
  CheckCircle2,
  WifiOff,
  Radio,
  ChevronDown,
  Sliders,
} from 'lucide-react';
import { TargetInputField } from '../TargetInputField';
import { runTraceroute } from '../../services/networkProbes';
import { TracerouteHop } from '../../types/network';
import { isValidIpv4, isValidDomain } from '../../utils/networkValidator';

interface TracerouteViewProps {
  onBack: () => void;
  initialHost?: string;
}

export const TracerouteView: React.FC<TracerouteViewProps> = ({ initialHost = '1.1.1.1' }) => {
  const [host, setHost] = useState(initialHost);
  const [hops, setHops] = useState<TracerouteHop[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [maxHops, setMaxHops] = useState<number>(12);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [copiedNotice, setCopiedNotice] = useState(false);
  const [validationError, setValidationError] = useState<string | null>(null);
  const stopRef = useRef<boolean>(false);

  const handleHostChange = (newVal: string) => {
    setHost(newVal);
    if (validationError && (isValidIpv4(newVal.trim()) || isValidDomain(newVal.trim()))) {
      setValidationError(null);
    }
  };

  const startTrace = async () => {
    const trimmed = host.trim();
    if (!trimmed || (!isValidIpv4(trimmed) && !isValidDomain(trimmed))) {
      setValidationError(
        `Enter a valid IPv4 address (e.g. 1.1.1.1, 192.168.1.1) or hostname (e.g. cloudflare.com).`
      );
      return;
    }

    setValidationError(null);
    stopRef.current = false;
    setIsRunning(true);
    setHops([]);

    try {
      await runTraceroute(
        trimmed,
        maxHops,
        (hop) => {
          setHops((prev) => [...prev, hop]);
        },
        () => stopRef.current
      );
    } catch (err) {
      console.error(err);
    } finally {
      setIsRunning(false);
    }
  };

  const stopTrace = () => {
    stopRef.current = true;
    setIsRunning(false);
  };

  const latestSource = hops[0]?.source;
  const latestNote = hops[0]?.statusNote;

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 select-none overflow-y-auto">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
        {/* Primary Input & Action Card */}
        <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Destination Host or IP
            </span>
            {hops.length > 0 && latestSource && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${
                  latestSource === 'live'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : latestSource === 'offline'
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                }`}
              >
                {latestSource === 'live' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : latestSource === 'offline' ? (
                  <WifiOff className="w-3 h-3" />
                ) : (
                  <Radio className="w-3 h-3" />
                )}
                <span>
                  {latestSource === 'live'
                    ? 'LIVE'
                    : latestSource === 'offline'
                    ? 'OFFLINE FALLBACK'
                    : 'SANDBOX FALLBACK'}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="flex-1">
              <TargetInputField
                value={host}
                onChange={handleHostChange}
                onEnter={() => {
                  if (!isRunning) startTrace();
                }}
                placeholder="1.1.1.1, 192.168.1.1, or cloudflare.com"
              />
            </div>

            {isRunning ? (
              <button
                type="button"
                onClick={stopTrace}
                className="min-h-[44px] px-4 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/35 text-rose-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={startTrace}
                className="min-h-[44px] px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                <Play className="w-3.5 h-3.5 fill-current" />
                <span>Trace Route</span>
              </button>
            )}
          </div>

          {validationError && (
            <div className="p-2.5 rounded-xl border border-rose-500/30 bg-rose-950/30 text-rose-200 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-snug">{validationError}</span>
            </div>
          )}

          {latestNote && hops.length > 0 && (
            <div className="text-[11px] text-slate-400 leading-snug">{latestNote}</div>
          )}
        </section>

        {/* Hops Timeline */}
        <section className="rounded-2xl bg-[#0f0f1b] border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Route Hops ({hops.length})
            </span>
            {hops.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const lines = hops
                      .map((h) => `${h.hop}: ${h.ip} (${h.hostname || '—'}) ${h.timeMs}ms`)
                      .join('\n');
                    navigator.clipboard?.writeText(`Traceroute to ${host}:\n` + lines);
                    setCopiedNotice(true);
                    setTimeout(() => setCopiedNotice(false), 1800);
                  }}
                  className="px-2.5 py-1 rounded-lg bg-[#161628] hover:bg-[#202038] border border-white/10 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Share2 className="w-3 h-3 text-cyan-400" />
                  <span>{copiedNotice ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setHops([])}
                  className="px-2.5 py-1 rounded-lg bg-[#161628] hover:bg-[#202038] border border-white/10 text-slate-400 hover:text-white text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear</span>
                </button>
              </div>
            )}
          </div>

          {hops.length === 0 ? (
            <div className="py-10 flex flex-col items-center justify-center text-slate-500 text-xs text-center space-y-2">
              <GitFork className="w-7 h-7 text-slate-600 stroke-[1.5]" />
              <span>Trace public domains or local gateway routes step by step</span>
            </div>
          ) : (
            <div className="space-y-2">
              {hops.map((hop) => (
                <div
                  key={hop.hop}
                  className="relative pl-6 pb-1 before:absolute before:left-2.5 before:top-4 before:bottom-0 before:w-0.5 before:bg-[#202035] last:before:hidden"
                >
                  <div
                    className={`absolute left-1 top-3 w-3.5 h-3.5 rounded-full flex items-center justify-center text-[8px] font-bold ${
                      hop.status === 'ok'
                        ? 'bg-cyan-500 text-black'
                        : 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                    }`}
                  >
                    {hop.hop}
                  </div>

                  <div className="bg-[#141425] rounded-xl p-3 border border-white/5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-[13px] font-mono font-medium text-white flex flex-wrap items-center gap-1.5">
                        <span>{hop.ip}</span>
                        {hop.asNumber && (
                          <span className="text-[10px] px-1.5 py-0.5 bg-[#1d1d32] text-cyan-300 rounded font-normal">
                            {hop.asNumber}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono leading-snug break-words">
                        {hop.hostname || (hop.status === 'timeout' ? 'Request timed out (*)' : '—')}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      {hop.status === 'ok' ? (
                        <div className="text-xs font-bold font-mono text-cyan-300">
                          {hop.timeMs} ms
                        </div>
                      ) : (
                        <div className="text-xs font-mono text-rose-400">* * *</div>
                      )}
                      {hop.location && (
                        <div className="text-[10px] text-slate-500">{hop.location}</div>
                      )}
                    </div>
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
                  Max hop limit ({maxHops} hops) and quick local/public presets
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
                  Maximum Hop Depth
                </div>
                <div className="flex items-center gap-2">
                  {[6, 12, 20, 30].map((limit) => (
                    <button
                      key={limit}
                      type="button"
                      onClick={() => setMaxHops(limit)}
                      className={`min-h-[34px] px-3 rounded-lg border text-xs font-mono cursor-pointer ${
                        maxHops === limit
                          ? 'bg-cyan-600/20 border-cyan-500/40 text-cyan-300'
                          : 'bg-[#151526] border-white/10 text-slate-300'
                      }`}
                    >
                      {limit} hops
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Quick Presets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['1.1.1.1', 'cloudflare.com', '192.168.1.1', '10.0.0.1'].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setHost(preset)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#151526] hover:bg-[#1e1e36] border border-white/10 text-xs font-mono text-slate-300 cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
