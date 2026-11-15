import React, { useState, useEffect } from 'react';
import { Play, Square, Trash2, Share2, Globe, AlertTriangle } from 'lucide-react';
import { SpeedGauge } from '../SpeedGauge';
import {
  realSpeedTestService,
  SpeedTestProgress,
} from '../../services/realSpeedTestService';

interface SpeedTestViewProps {
  onBack: () => void;
}

export const SpeedTestView: React.FC<SpeedTestViewProps> = ({ onBack }) => {
  const [provider, setProvider] = useState<'Cloudflare' | 'URL'>('Cloudflare');
  const [customUrl, setCustomUrl] = useState('');
  const [publicIp, setPublicIp] = useState('127.0.0.1');

  const [progress, setProgress] = useState<SpeedTestProgress>(() =>
    realSpeedTestService.getProgress()
  );
  const [downloadSamples, setDownloadSamples] = useState<number[]>([]);
  const [uploadSamples, setUploadSamples] = useState<number[]>([]);

  // Fetch actual client public IP on mount
  useEffect(() => {
    fetch('/api/myip')
      .then(async (r) => {
        if (!r.ok) return null;
        const text = await r.text();
        if (!text || text.trim().startsWith('<')) return null;
        try { return JSON.parse(text); } catch { return null; }
      })
      .then((data) => {
        if (data?.ip) setPublicIp(data.ip);
      })
      .catch(() => {});
  }, []);

  // Subscribe to real speed test engine
  useEffect(() => {
    const unsubscribe = realSpeedTestService.subscribe((p) => {
      setProgress(p);

      if (p.stage === 'DOWNLOAD' && p.currentSpeedMbps > 0) {
        setDownloadSamples((prev) => [...prev.slice(-12), p.currentSpeedMbps]);
      } else if (p.stage === 'UPLOAD' && p.currentSpeedMbps > 0) {
        setUploadSamples((prev) => [...prev.slice(-12), p.currentSpeedMbps]);
      }
    });
    return unsubscribe;
  }, []);

  const runSpeedTest = () => {
    setDownloadSamples([]);
    setUploadSamples([]);
    realSpeedTestService.startTest().catch(() => {});
  };

  const stopTest = () => {
    realSpeedTestService.stopTest();
  };

  const resetMetrics = () => {
    stopTest();
    setDownloadSamples([]);
    setUploadSamples([]);
  };

  const isTesting =
    progress.stage !== 'IDLE' &&
    progress.stage !== 'COMPLETE' &&
    progress.stage !== 'ERROR';

  return (
    <div className="flex-1 flex flex-col bg-[#0d0d17] text-slate-100 select-none overflow-hidden">
      {/* Sub-toolbar */}
      <div className="flex items-center justify-between px-4 py-2 bg-[#121222] border-b border-white/5">
        <div className="text-[11px] text-slate-400 font-mono truncate">
          Live HTTP Benchmark · {progress.latencyMs > 0 ? `${progress.latencyMs} ms RTT` : 'Ready'}
        </div>

        <button
          onClick={() => {
            navigator.clipboard?.writeText(
              `Net Toolkit Real Speed Test: Download ${progress.downloadMbps} Mbps, Upload ${progress.uploadMbps} Mbps, Latency ${progress.latencyMs} ms, Jitter ${progress.jitterMs} ms`
            );
          }}
          className="p-1.5 text-slate-400 hover:text-white rounded-md transition-colors cursor-pointer shrink-0"
          title="Share results"
        >
          <Share2 className="w-4 h-4" />
        </button>
      </div>

      {/* Segmented Provider Switcher */}
      <div className="px-4 pt-3 flex items-center justify-start gap-2">
        <div className="flex items-center gap-1 p-1 bg-[#161625] rounded-xl border border-white/5">
          <button
            onClick={() => setProvider('Cloudflare')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              provider === 'Cloudflare'
                ? 'bg-[#22223a] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Direct Engine
          </button>
          <button
            onClick={() => setProvider('URL')}
            className={`px-3 py-1 text-xs font-medium rounded-lg transition-colors cursor-pointer ${
              provider === 'URL'
                ? 'bg-[#22223a] text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            Custom Endpoint
          </button>
        </div>

        {provider === 'URL' && (
          <div className="flex-1 flex items-center bg-[#161625] px-2.5 py-1.5 rounded-xl border border-white/5">
            <Globe className="w-3.5 h-3.5 text-slate-500 mr-1.5" />
            <input
              type="text"
              value={customUrl}
              onChange={(e) => setCustomUrl(e.target.value)}
              placeholder="https://speed.hetzner.de"
              className="w-full bg-transparent text-xs text-white outline-none"
            />
          </div>
        )}
      </div>

      {/* Scrollable Center Area */}
      <div className="flex-1 overflow-y-auto py-2 flex flex-col justify-around">
        {progress.stage === 'ERROR' && (
          <div className="mx-4 my-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{progress.errorMessage || 'Speed test encountered a connection timeout.'}</span>
          </div>
        )}

        {/* SVG Speedometer Gauge */}
        <SpeedGauge
          currentSpeed={
            isTesting
              ? progress.currentSpeedMbps
              : progress.stage === 'COMPLETE'
              ? progress.downloadMbps
              : progress.downloadMbps || 0
          }
          mode={progress.stage === 'UPLOAD' ? 'UPLOAD' : 'DOWNLOAD'}
          downloadSpeed={progress.downloadMbps}
          uploadSpeed={progress.uploadMbps}
          latencyMs={progress.latencyMs}
          jitterMs={progress.jitterMs}
          samples={downloadSamples}
          uploadSamples={uploadSamples}
        />

        {/* Public Address Metadata */}
        <div className="px-5 py-2 text-left">
          <div className="text-xs text-slate-300 font-mono">
            Public address <span className="text-cyan-400 font-semibold">{publicIp}</span>
          </div>
          <div className="text-[10px] text-slate-500 mt-0.5">
            Real wire throughput benchmarked via stream byte transfer. Zero simulated data.
          </div>
        </div>
      </div>

      {/* Bottom Action Bar */}
      <div className="p-3 bg-[#121222] border-t border-white/5 flex items-center gap-2">
        {isTesting ? (
          <button
            onClick={stopTest}
            className="flex-1 h-11 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            <span>Stop ({progress.progressPercent}%)</span>
          </button>
        ) : (
          <button
            onClick={runSpeedTest}
            className="flex-1 h-11 rounded-xl bg-cyan-600/20 hover:bg-cyan-600/30 border border-cyan-500/30 text-cyan-200 font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>Start Real Speed Test</span>
          </button>
        )}

        <button
          onClick={resetMetrics}
          className="w-11 h-11 rounded-xl bg-[#1a1a2e] hover:bg-[#25253e] text-slate-400 hover:text-slate-200 border border-white/5 flex items-center justify-center transition-colors cursor-pointer"
          title="Reset"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
