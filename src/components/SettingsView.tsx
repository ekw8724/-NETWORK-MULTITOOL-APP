import React, { useState, useEffect } from 'react';
import {
  ShieldAlert,
  Trash2,
  Smartphone,
  Monitor,
  FileBarChart,
  Wifi,
  WifiOff,
  ChevronRight,
  CheckCircle2,
  BookOpen,
} from 'lucide-react';
import { ToolId } from '../types/network';

interface SettingsViewProps {
  isMobileView: boolean;
  onToggleMobileView: () => void;
  onOpenViva: () => void;
  onOpenTool: (id: ToolId, target?: string) => void;
  onClearedRecent?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  isMobileView,
  onToggleMobileView,
  onOpenViva,
  onOpenTool,
  onClearedRecent,
}) => {
  const [clearedMessage, setClearedMessage] = useState<string | null>(null);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [defaultRouter, setDefaultRouter] = useState<string>(() => {
    try {
      return localStorage.getItem('nettoolkit_house_router') || '192.168.1.1';
    } catch {
      return '192.168.1.1';
    }
  });
  const [savedRouterNotice, setSavedRouterNotice] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const handleSaveRouter = (e: React.FormEvent) => {
    e.preventDefault();
    if (!defaultRouter.trim()) return;
    try {
      localStorage.setItem('nettoolkit_house_router', defaultRouter.trim());
    } catch {}
    setSavedRouterNotice(true);
    setTimeout(() => setSavedRouterNotice(false), 2000);
  };

  const handleClearData = () => {
    try {
      localStorage.clear();
    } catch {}
    onClearedRecent?.();
    setClearedMessage('Saved Wi-Fi names, presets, and recent tools cleared.');
    setTimeout(() => setClearedMessage(null), 3000);
  };

  return (
    <div className="w-full flex-1 flex flex-col bg-[#07070d] text-slate-100">
      <div className="max-w-3xl mx-auto w-full px-4 sm:px-6 py-5 space-y-6">
        {/* App Identity Card */}
        <section className="rounded-2xl bg-[#0f0f1b] border border-white/10 p-4 flex items-center gap-3.5">
          <img
            src="/assets/aistudio/image_2c946cee.png"
            alt="NetToolkit Network Security Suite"
            className="w-12 h-12 rounded-xl object-cover border border-cyan-500/30 shrink-0"
          />
          <div className="min-w-0">
            <div className="text-[14px] font-bold text-white leading-snug">
              NetToolkit
            </div>
            <div className="text-[11px] text-slate-400 leading-snug">
              Network Security &amp; Diagnostic Suite
            </div>
          </div>
        </section>

        {/* Connection Status Section */}
        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            Connection &amp; Fallback
          </div>
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            <div className="px-4 py-3.5 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    isOnline
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-amber-500/15 text-amber-400'
                  }`}
                >
                  {isOnline ? <Wifi className="w-4 h-4" /> : <WifiOff className="w-4 h-4" />}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white">
                    Network Status
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    {isOnline
                      ? 'Online · Live probes active with offline dictionary backup'
                      : 'Offline · Using built-in OUI & DNS fallback dictionaries'}
                  </div>
                </div>
              </div>
              <span
                className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border shrink-0 flex items-center gap-1 ${
                  isOnline
                    ? 'bg-emerald-500/10 text-emerald-300 border-emerald-500/30'
                    : 'bg-amber-500/10 text-amber-300 border-amber-500/30'
                }`}
              >
                {isOnline ? (
                  <>
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Online</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="w-3 h-3" />
                    <span>Offline</span>
                  </>
                )}
              </span>
            </div>

            <form onSubmit={handleSaveRouter} className="px-4 py-3.5 space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="default-router-ip"
                  className="text-[13px] font-medium text-white"
                >
                  Default Router Gateway
                </label>
                {savedRouterNotice && (
                  <span className="text-[11px] text-emerald-400 font-medium">Saved</span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <input
                  id="default-router-ip"
                  type="text"
                  value={defaultRouter}
                  onChange={(e) => setDefaultRouter(e.target.value)}
                  placeholder="192.168.1.1"
                  className="flex-1 min-h-[44px] bg-black/40 border border-white/10 rounded-xl px-3.5 text-sm font-mono text-white outline-none focus:border-cyan-500/50"
                />
                <button
                  type="submit"
                  className="min-h-[44px] px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shrink-0 cursor-pointer transition-colors"
                >
                  Save
                </button>
              </div>
              <p className="text-[11px] text-slate-400">
                Used automatically when opening Router Health Check.
              </p>
            </form>
          </div>
        </section>

        {/* Display & Diagnostics Section */}
        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            Preferences &amp; Resources
          </div>
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 divide-y divide-white/5 overflow-hidden">
            <button
              onClick={onToggleMobileView}
              className="w-full min-h-[56px] px-4 py-3 hidden md:flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-purple-500/15 text-purple-400 flex items-center justify-center shrink-0">
                  {isMobileView ? (
                    <Monitor className="w-4 h-4" />
                  ) : (
                    <Smartphone className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white">
                    {isMobileView ? 'Switch to Desktop Layout' : 'Preview in Mobile Frame'}
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Toggle handheld preview frame on wide monitors
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              onClick={() => onOpenTool('agentdocs')}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white">
                    Local CLI Scanner Agent
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Download desktop agent for raw 802.11 Wi-Fi scans
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>

            <button
              onClick={onOpenViva}
              className="w-full min-h-[56px] px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <div className="flex items-center gap-3 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center shrink-0">
                  <FileBarChart className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-white">
                    Technical Project Report
                  </div>
                  <div className="text-[11px] text-slate-400 leading-snug">
                    Architecture notes and capability overview
                  </div>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-500 shrink-0" />
            </button>
          </div>
        </section>

        {/* Storage & Responsible Use Section */}
        <section className="space-y-2">
          <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400 px-1">
            Storage &amp; Safety
          </div>
          <div className="rounded-2xl bg-[#0f0f1b] border border-white/10 p-4 space-y-4">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <div className="text-[13px] font-medium text-white">Responsible Use</div>
                <p className="text-[11px] text-slate-400 leading-relaxed mt-0.5">
                  Only run network scans and port checks on your own Wi-Fi, router, or networks you are authorized to test.
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-white/5 space-y-2">
              <button
                onClick={handleClearData}
                className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/25 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>Clear Saved History &amp; Cache</span>
              </button>
              {clearedMessage && (
                <p className="text-[11px] text-emerald-400 text-center font-medium">
                  {clearedMessage}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
