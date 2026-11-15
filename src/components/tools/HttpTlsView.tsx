import React, { useState, useEffect } from 'react';
import {
  Play,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  WifiOff,
  Radio,
  ChevronDown,
  Sliders,
} from 'lucide-react';
import { runHttpCheck, runTlsInspect } from '../../services/networkProbes';
import { HttpCheckResult, TlsCertResult } from '../../types/network';

interface HttpTlsViewProps {
  onBack: () => void;
  defaultMode?: 'http' | 'tls';
  initialTarget?: string;
}

export const HttpTlsView: React.FC<HttpTlsViewProps> = ({
  defaultMode = 'http',
  initialTarget = 'cloudflare.com',
}) => {
  const [activeTab, setActiveTab] = useState<'http' | 'tls'>(defaultMode);
  const [target, setTarget] = useState(initialTarget);
  const [tlsPort, setTlsPort] = useState<number>(443);
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState(false);
  const [httpResult, setHttpResult] = useState<HttpCheckResult | null>(null);
  const [tlsResult, setTlsResult] = useState<TlsCertResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const executeCheck = async () => {
    if (!target.trim()) return;
    setIsLoading(true);
    setErrorMsg(null);

    try {
      if (activeTab === 'http') {
        const res = await runHttpCheck(target);
        setHttpResult(res);
      } else {
        const res = await runTlsInspect(target, tlsPort);
        setTlsResult(res);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Operation failed');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    executeCheck();
  }, [activeTab]);

  const activeSource = activeTab === 'http' ? httpResult?.source : tlsResult?.source;
  const activeNote = activeTab === 'http' ? httpResult?.statusNote : tlsResult?.statusNote;

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 select-none overflow-y-auto">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
        {/* Primary Input & Mode Switch Card */}
        <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 bg-[#151526] rounded-xl border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setActiveTab('http')}
                className={`min-h-[32px] px-3 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'http' ? 'bg-cyan-600/25 text-cyan-300' : 'text-slate-400'
                }`}
              >
                HTTP Check
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('tls')}
                className={`min-h-[32px] px-3 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'tls' ? 'bg-purple-600/25 text-purple-300' : 'text-slate-400'
                }`}
              >
                SSL / TLS
              </button>
            </div>

            {activeSource && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${
                  activeSource === 'live'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : activeSource === 'offline'
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                }`}
              >
                {activeSource === 'live' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : activeSource === 'offline' ? (
                  <WifiOff className="w-3 h-3" />
                ) : (
                  <Radio className="w-3 h-3" />
                )}
                <span>
                  {activeSource === 'live'
                    ? 'LIVE'
                    : activeSource === 'offline'
                    ? 'OFFLINE FALLBACK'
                    : 'SANDBOX FALLBACK'}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') executeCheck();
              }}
              aria-label="Target URL or hostname"
              placeholder={activeTab === 'http' ? 'https://cloudflare.com' : 'cloudflare.com'}
              className="flex-1 min-h-[44px] bg-[#141425] border border-white/10 focus:border-cyan-500/50 focus:outline-none rounded-xl px-3.5 text-white font-mono text-xs"
            />

            <button
              type="button"
              onClick={executeCheck}
              disabled={isLoading}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isLoading ? 'Checking...' : activeTab === 'http' ? 'Check HTTP' : 'Inspect TLS'}</span>
            </button>
          </div>

          {activeNote && (
            <div className="text-[11px] text-slate-400 leading-snug">{activeNote}</div>
          )}
        </section>

        {errorMsg && (
          <div className="bg-rose-950/20 border border-rose-500/30 p-3 rounded-2xl flex items-center gap-2 text-rose-300 text-xs">
            <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            <span>{errorMsg}</span>
          </div>
        )}

        {isLoading ? (
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 py-14 flex items-center justify-center text-xs text-slate-400 font-mono">
            Probing {target}...
          </div>
        ) : activeTab === 'http' && httpResult ? (
          <div className="space-y-3">
            {/* HTTP Status & TTFB */}
            <div className="grid grid-cols-2 gap-2.5">
              <div className="bg-[#0f0f1b] p-3.5 rounded-2xl border border-white/10 space-y-1">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Response Status
                </div>
                <div className="flex flex-wrap items-center gap-2 pt-0.5">
                  <span
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-xs font-mono font-bold ${
                      httpResult.status >= 200 && httpResult.status < 300
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                        : httpResult.status >= 300 && httpResult.status < 400
                        ? 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                        : 'bg-rose-500/15 border-rose-500/35 text-rose-300'
                    }`}
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {httpResult.status} {httpResult.statusText || 'OK'}
                    </span>
                  </span>
                </div>
              </div>

              <div className="bg-[#0f0f1b] p-3.5 rounded-2xl border border-white/10 space-y-1">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  TTFB Latency
                </div>
                <div className="text-lg font-bold font-mono text-cyan-300">
                  {httpResult.ttfbMs} ms
                </div>
              </div>
            </div>

            {/* Response Headers Table */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-2">
              <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                Response Headers ({Object.keys(httpResult.headers).length})
              </div>
              <div className="space-y-1.5 font-mono text-[11px] max-h-[260px] overflow-y-auto divide-y divide-white/5">
                {Object.entries(httpResult.headers).map(([key, val]) => (
                  <div key={key} className="flex flex-col pt-1.5 first:pt-0">
                    <span className="text-cyan-300 font-medium">{key}</span>
                    <span className="text-slate-400 break-all leading-snug">{val}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : activeTab === 'tls' && tlsResult ? (
          <div className="space-y-3">
            {/* Validity Banner */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                    tlsResult.authorized
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-[13px] font-medium text-white">
                      {tlsResult.authorized ? 'Valid Certificate' : 'Self-Signed / Untrusted'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[10px] font-bold uppercase ${
                        tlsResult.authorized
                          ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                          : 'bg-amber-500/15 border-amber-500/35 text-amber-300'
                      }`}
                    >
                      {tlsResult.authorized ? 'SECURE' : 'UNTRUSTED'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-400 font-mono leading-snug mt-0.5">
                    {tlsResult.protocol} · {tlsResult.cipher}
                  </div>
                </div>
              </div>

              <div className="text-right shrink-0">
                <div className="text-base font-bold font-mono text-cyan-300">
                  {tlsResult.daysRemaining} days
                </div>
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Remaining</div>
              </div>
            </div>

            {/* Subject and Issuer Info */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-2.5 text-xs">
              <div>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 block">
                  Subject CN
                </span>
                <span className="font-mono text-white font-semibold break-all">
                  {tlsResult.subject.CN || '—'}
                </span>
              </div>
              <div>
                <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 block">
                  Issuer
                </span>
                <span className="font-mono text-slate-300 break-words">
                  {tlsResult.issuer.O || tlsResult.issuer.CN || '—'}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-3 pt-2 border-t border-white/5 text-[11px] font-mono">
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-sans text-slate-400 block">
                    Valid From
                  </span>
                  <span className="text-slate-300">
                    {new Date(tlsResult.validFrom).toLocaleDateString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] uppercase tracking-wider font-sans text-slate-400 block">
                    Expires On
                  </span>
                  <span className="text-slate-300">
                    {new Date(tlsResult.validTo).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </div>

            {/* Fingerprint */}
            <div className="bg-[#0f0f1b] p-3.5 rounded-2xl border border-white/10 font-mono text-[11px] space-y-1">
              <span className="text-[10px] uppercase tracking-wider font-sans font-semibold text-slate-400 block">
                SHA-256 Fingerprint
              </span>
              <span className="text-slate-300 break-all leading-snug">
                {tlsResult.fingerprint256 || tlsResult.fingerprint}
              </span>
            </div>
          </div>
        ) : null}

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
                  Custom TLS port ({tlsPort}) and quick web targets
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
                  TLS Inspection Port
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[443, 8443, 993, 465].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => setTlsPort(p)}
                      className={`min-h-[34px] px-3 rounded-lg border text-xs font-mono cursor-pointer ${
                        tlsPort === p
                          ? 'bg-purple-600/20 border-purple-500/40 text-purple-300'
                          : 'bg-[#151526] border-white/10 text-slate-300'
                      }`}
                    >
                      :{p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Sample Targets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {['cloudflare.com', 'google.com', 'github.com'].map((hostPreset) => (
                    <button
                      key={hostPreset}
                      type="button"
                      onClick={() => setTarget(hostPreset)}
                      className="min-h-[34px] px-3 rounded-lg bg-[#151526] hover:bg-[#1e1e36] border border-white/10 text-xs font-mono text-slate-300 cursor-pointer"
                    >
                      {hostPreset}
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
