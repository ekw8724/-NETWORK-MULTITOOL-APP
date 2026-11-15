import React, { useState, useEffect } from 'react';
import {
  Play,
  Calendar,
  Building,
  Server,
  CheckCircle2,
  WifiOff,
  Radio,
  Copy,
  Check,
} from 'lucide-react';
import { runWhoisLookup } from '../../services/networkProbes';

interface WhoisViewProps {
  onBack: () => void;
  initialDomain?: string;
}

function extractRegistrarName(data: any): string {
  const entities = Array.isArray(data?.entities) ? data.entities : [];
  for (const ent of entities) {
    const roles: string[] = Array.isArray(ent?.roles) ? ent.roles : [];
    if (roles.includes('registrar') || roles.includes('registrant') || entities.length === 1) {
      const vcard = ent?.vcardArray?.[1];
      if (Array.isArray(vcard)) {
        const fnField = vcard.find((item: any) => Array.isArray(item) && item[0] === 'fn');
        if (fnField && fnField[3]) return String(fnField[3]);
      }
      if (ent?.handle) return String(ent.handle);
    }
  }
  return data?.handle || 'Registration Authority';
}

export const WhoisView: React.FC<WhoisViewProps> = ({ initialDomain = 'cloudflare.com' }) => {
  const [domain, setDomain] = useState(initialDomain);
  const [isLoading, setIsLoading] = useState(false);
  const [whoisData, setWhoisData] = useState<any>(null);
  const [copied, setCopied] = useState(false);

  const fetchWhois = async () => {
    if (!domain.trim()) return;
    setIsLoading(true);
    try {
      const res = await runWhoisLookup(domain);
      setWhoisData(res);
    } catch (err) {
      console.error(err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchWhois();
  }, []);

  const d = whoisData?.data;
  const events = Array.isArray(d?.events) ? d.events : [];
  const regEvent = events.find((e: any) => e.eventAction === 'registration');
  const expEvent = events.find((e: any) => e.eventAction === 'expiration');
  const registrarName = d ? extractRegistrarName(d) : '—';
  const nameservers: string[] = Array.isArray(d?.nameservers)
    ? d.nameservers.map((ns: any) => ns?.ldhName || ns).filter(Boolean)
    : [];
  const statusList: string[] = Array.isArray(d?.status) ? d.status : [];
  const probeSource: 'live' | 'fallback' | 'offline' = whoisData?.probeSource || 'live';

  const handleCopySummary = () => {
    if (!d) return;
    const summary = [
      `Domain/Target: ${d.ldhName || domain}`,
      `Registrar: ${registrarName}`,
      `Created: ${regEvent ? new Date(regEvent.eventDate).toLocaleDateString() : '—'}`,
      `Expires: ${expEvent ? new Date(expEvent.eventDate).toLocaleDateString() : '—'}`,
      `Status: ${statusList.join(', ') || 'active'}`,
      `Nameservers: ${nameservers.join(', ') || '—'}`,
    ].join('\n');
    navigator.clipboard?.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="flex-1 flex flex-col bg-[#07070d] text-slate-100 select-none overflow-y-auto">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-4 space-y-4">
        {/* Primary Input & Action Card */}
        <section className="p-4 rounded-2xl bg-[#0f0f1b] border border-white/10 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Domain or IP Address
            </span>
            {whoisData && (
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[10px] font-semibold uppercase ${
                  probeSource === 'live'
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                    : probeSource === 'offline'
                    ? 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    : 'bg-cyan-500/15 border-cyan-500/30 text-cyan-300'
                }`}
              >
                {probeSource === 'live' ? (
                  <CheckCircle2 className="w-3 h-3" />
                ) : probeSource === 'offline' ? (
                  <WifiOff className="w-3 h-3" />
                ) : (
                  <Radio className="w-3 h-3" />
                )}
                <span>
                  {probeSource === 'live'
                    ? 'LIVE RDAP'
                    : probeSource === 'offline'
                    ? 'OFFLINE FALLBACK'
                    : 'CACHED FALLBACK'}
                </span>
              </span>
            )}
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={domain}
              onChange={(e) => setDomain(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') fetchWhois();
              }}
              aria-label="WHOIS domain or IP"
              placeholder="cloudflare.com, google.com, or 192.168.1.1"
              className="flex-1 min-h-[44px] bg-[#141425] border border-white/10 focus:border-cyan-500/50 focus:outline-none rounded-xl px-3.5 text-white font-mono text-xs"
            />
            <button
              type="button"
              onClick={fetchWhois}
              disabled={isLoading}
              className="min-h-[44px] px-5 rounded-xl bg-cyan-600 hover:bg-cyan-500 disabled:opacity-50 text-white font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer shrink-0"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>{isLoading ? 'Querying...' : 'Lookup'}</span>
            </button>
          </div>

          {whoisData?.statusNote && (
            <div className="text-[11px] text-slate-400 leading-snug">{whoisData.statusNote}</div>
          )}
        </section>

        {isLoading ? (
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 py-14 flex items-center justify-center text-xs text-slate-400 font-mono">
            Querying RDAP registration authority...
          </div>
        ) : d ? (
          <div className="space-y-3">
            {/* Key Dates Card */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-2.5 text-xs">
              <div className="flex items-center justify-between pb-1.5 border-b border-white/5">
                <div className="flex items-center gap-1.5 text-cyan-300 font-semibold">
                  <Calendar className="w-3.5 h-3.5" />
                  <span>Registration Timeline</span>
                </div>
                <button
                  type="button"
                  onClick={handleCopySummary}
                  className="px-2.5 py-1 rounded-lg bg-[#161628] hover:bg-[#202038] border border-white/10 text-slate-300 text-[11px] flex items-center gap-1 cursor-pointer"
                >
                  {copied ? (
                    <Check className="w-3 h-3 text-emerald-400" />
                  ) : (
                    <Copy className="w-3 h-3 text-cyan-400" />
                  )}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
              </div>
              <div className="grid grid-cols-2 gap-3 text-xs font-mono">
                <div>
                  <span className="text-slate-400 text-[10px] uppercase tracking-wider font-sans block">
                    Created
                  </span>
                  <span className="text-white">
                    {regEvent ? new Date(regEvent.eventDate).toLocaleDateString() : '—'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-400 text-[10px] uppercase tracking-wider font-sans block">
                    Expires
                  </span>
                  <span className="text-purple-300">
                    {expEvent ? new Date(expEvent.eventDate).toLocaleDateString() : '—'}
                  </span>
                </div>
              </div>
            </div>

            {/* Registrar & Organization */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-2.5 text-xs">
              <div className="flex items-center gap-1.5 text-emerald-300 font-semibold pb-1.5 border-b border-white/5">
                <Building className="w-3.5 h-3.5" />
                <span>Registrar &amp; Status</span>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase tracking-wider block">
                  Registrar / Authority
                </span>
                <span className="font-mono text-slate-200 break-words">{registrarName}</span>
              </div>
              <div>
                <span className="text-slate-400 text-[10px] uppercase tracking-wider block">
                  Domain Status
                </span>
                <span className="font-mono text-[11px] text-cyan-300 break-words">
                  {statusList.length > 0 ? statusList.join(' · ') : 'active'}
                </span>
              </div>
            </div>

            {/* Authoritative Nameservers */}
            <div className="bg-[#0f0f1b] p-4 rounded-2xl border border-white/10 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 text-slate-300 font-semibold pb-1.5 border-b border-white/5">
                <Server className="w-3.5 h-3.5 text-cyan-400" />
                <span>Authoritative Nameservers ({nameservers.length})</span>
              </div>
              {nameservers.length > 0 ? (
                <div className="space-y-1 font-mono text-[11px] text-slate-300">
                  {nameservers.map((ns) => (
                    <div key={ns} className="break-all">
                      {ns}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-[11px] text-slate-500">No nameservers reported</div>
              )}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
};
