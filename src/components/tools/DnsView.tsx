import React, { useState, useEffect } from 'react';
import {
  Play,
  Layers,
  ChevronDown,
  Sliders,
  CheckCircle2,
  WifiOff,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import { TargetInputField } from '../TargetInputField';
import { runDnsQuery } from '../../services/networkProbes';
import { DnsRecordResult } from '../../types/network';

interface DnsViewProps {
  onBack?: () => void;
  initialHost?: string;
}

export const DnsView: React.FC<DnsViewProps> = ({ initialHost = 'cloudflare.com' }) => {
  const [host, setHost] = useState(initialHost);
  const [recordType, setRecordType] = useState('A');
  const [resolver, setResolver] = useState('1.1.1.1');
  const [result, setResult] = useState<DnsRecordResult | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);

  const recordTypes = ['A', 'AAAA', 'MX', 'TXT', 'NS', 'CNAME', 'SOA', 'PTR'];
  const resolvers = [
    { label: 'Cloudflare (1.1.1.1)', ip: '1.1.1.1' },
    { label: 'Google (8.8.8.8)', ip: '8.8.8.8' },
    { label: 'Quad9 (9.9.9.9)', ip: '9.9.9.9' },
  ];

  const executeLookup = async () => {
    if (!host.trim()) return;
    setIsLoading(true);
    try {
      const res = await runDnsQuery(host.trim(), recordType, resolver);
      setResult(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    executeLookup();
  }, [recordType, resolver]);

  const handleCopyJson = () => {
    if (!result) return;
    navigator.clipboard?.writeText(JSON.stringify(result, null, 2));
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const renderStatusBadge = () => {
    if (isLoading) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Resolving...</span>
        </span>
      );
    }
    if (!result) return null;

    if (result.source === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span>Live DNS</span>
        </span>
      );
    }

    if (result.source === 'offline') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
          <WifiOff className="w-3 h-3" />
          <span>Offline Fallback</span>
        </span>
      );
    }

    return (
      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-300 text-[11px] font-medium">
        <AlertTriangle className="w-3 h-3" />
        <span>Built-in Fallback</span>
      </span>
    );
  };

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 sm:py-6 space-y-4">
        {/* Primary Focused Input + Single Primary Action */}
        <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Domain or Host
            </span>
            {renderStatusBadge()}
          </div>

          <TargetInputField
            value={host}
            onChange={setHost}
            onEnter={executeLookup}
            placeholder="e.g. cloudflare.com or 1.1.1.1"
          />

          <button
            onClick={executeLookup}
            disabled={isLoading || !host.trim()}
            className="w-full min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Resolve {recordType} Records</span>
          </button>
        </section>

        {/* Results Section */}
        <section className="space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              {recordType} Records ({result?.records?.length || 0})
            </span>
            {result && (
              <span className="text-[11px] text-slate-400 font-mono tabular-nums">
                {result.elapsedMs} ms · {result.resolver}
              </span>
            )}
          </div>

          {result?.statusNote && result.source !== 'live' && (
            <div className="p-3 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
              <WifiOff className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{result.statusNote}</span>
            </div>
          )}

          {isLoading ? (
            <div className="p-8 rounded-2xl bg-[#0f0f1b] border border-white/10 text-center text-xs text-slate-400 font-mono">
              Querying {recordType} records for {host}...
            </div>
          ) : !result || !result.records || result.records.length === 0 ? (
            <div className="p-8 rounded-2xl bg-[#0f0f1b] border border-white/10 flex flex-col items-center justify-center text-slate-400 text-xs">
              <Layers className="w-7 h-7 text-slate-600 mb-2 stroke-[1.5]" />
              <span>No {recordType} records returned for this target.</span>
            </div>
          ) : (
            <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
              {result.records.map((rec: any, idx: number) => {
                const val =
                  typeof rec === 'string'
                    ? rec
                    : rec.address ||
                      rec.exchange ||
                      rec.nsname ||
                      rec.value ||
                      (Array.isArray(rec) ? rec.join(' ') : JSON.stringify(rec));
                const ttl = rec?.ttl || 300;
                const priority = typeof rec?.priority === 'number' ? `Pref ${rec.priority}` : null;

                return (
                  <div
                    key={idx}
                    className="min-h-[54px] px-4 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="px-2 py-0.5 rounded bg-[#1a1a2e] text-cyan-300 font-mono font-bold text-[10px] shrink-0">
                        {recordType}
                      </span>
                      <span className="font-mono text-[13px] font-medium text-white break-all">
                        {val}
                      </span>
                    </div>
                    <div className="text-right shrink-0 font-mono text-[11px] text-slate-400">
                      {priority ? `${priority} · ` : ''}TTL {ttl}s
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Collapsible Advanced Options Accordion (Closed by Default) */}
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
                  Record type ({recordType}), resolver ({resolver}), JSON export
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
                  DNS Record Type
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {recordTypes.map((type) => (
                    <button
                      key={type}
                      type="button"
                      onClick={() => setRecordType(type)}
                      className={`min-h-[36px] px-3 py-1 rounded-lg border font-mono text-xs font-semibold transition-colors cursor-pointer ${
                        recordType === type
                          ? 'bg-cyan-500/20 border-cyan-500/40 text-cyan-200'
                          : 'bg-[#151524] border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {type}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dns-resolver-select"
                  className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 block"
                >
                  Upstream Resolver
                </label>
                <select
                  id="dns-resolver-select"
                  value={resolver}
                  onChange={(e) => setResolver(e.target.value)}
                  className="w-full min-h-[42px] bg-[#151524] border border-white/10 text-white text-xs rounded-xl px-3 outline-none font-mono"
                >
                  {resolvers.map((r) => (
                    <option key={r.ip} value={r.ip}>
                      {r.label}
                    </option>
                  ))}
                </select>
              </div>

              <button
                type="button"
                onClick={handleCopyJson}
                disabled={!result}
                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-2 cursor-pointer disabled:opacity-40"
              >
                {copiedJson ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied DNS JSON</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Raw JSON Result</span>
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
