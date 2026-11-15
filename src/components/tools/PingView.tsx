import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Square,
  Trash2,
  Volume2,
  VolumeX,
  Sliders,
  Download,
  ShieldAlert,
  Info,
  CheckCircle2,
  Radio,
  ChevronDown,
  WifiOff,
  AlertTriangle,
  Copy,
  Check,
  RefreshCw,
} from 'lucide-react';
import { LatencyGraph } from '../LatencyGraph';
import { TargetInputField } from '../TargetInputField';
import { probeSinglePing } from '../../services/networkProbes';
import { PingSample, ProbeDataSource } from '../../types/network';
import {
  validateTracerouteInput,
  isPrivateOrNonRoutableIp,
  TracerouteValidationErrorType,
} from '../../utils/networkValidator';

interface PingViewProps {
  initialHost?: string;
  onBack?: () => void;
}

export const PingView: React.FC<PingViewProps> = ({ initialHost = '1.1.1.1' }) => {
  const [host, setHost] = useState(initialHost);
  const [isRunning, setIsRunning] = useState(false);
  const [samples, setSamples] = useState<PingSample[]>([]);
  const [logLines, setLogLines] = useState<string[]>([]);
  const [resolvedIp, setResolvedIp] = useState<string | null>(null);
  const [dataSource, setDataSource] = useState<ProbeDataSource | null>(null);

  // Closed-by-default Advanced Options Accordion
  const [showAdvanced, setShowAdvanced] = useState<boolean>(false);
  const [copiedLog, setCopiedLog] = useState<boolean>(false);

  // Advanced Settings
  const [mode, setMode] = useState<'count' | 'continuous'>('count');
  const [packetCount, setPacketCount] = useState<number>(10);
  const [intervalMs, setIntervalMs] = useState<number>(500);
  const [port, setPort] = useState<number>(80);
  const [packetSize] = useState<number>(56);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);
  const [simulationMode, setSimulationMode] = useState<boolean>(false);

  // Validation & Network Category
  const [validationError, setValidationError] = useState<{
    errorType: TracerouteValidationErrorType;
    message: string;
    subnet?: string;
  } | null>(null);

  const [stats, setStats] = useState({
    sent: 0,
    received: 0,
    lossPercent: 0,
    minMs: 0,
    avgMs: 0,
    maxMs: 0,
    jitterMs: 0,
  });

  const abortRef = useRef<boolean>(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const quickTargets = [
    { label: 'Cloudflare', target: '1.1.1.1' },
    { label: 'Google DNS', target: '8.8.8.8' },
    { label: 'Quad9', target: '9.9.9.9' },
    { label: 'GitHub', target: 'github.com' },
    { label: 'Router', target: '192.168.1.1' },
  ];

  const playPingSound = (isSuccess: boolean) => {
    if (!soundEnabled) return;
    try {
      if (!audioCtxRef.current) {
        const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
        if (AudioCtx) {
          audioCtxRef.current = new AudioCtx();
        }
      }
      const ctx = audioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === 'suspended') {
        ctx.resume();
      }

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);

      if (isSuccess) {
        osc.frequency.setValueAtTime(880, ctx.currentTime);
        gain.gain.setValueAtTime(0.04, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.04);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.045);
      } else {
        osc.frequency.setValueAtTime(220, ctx.currentTime);
        gain.gain.setValueAtTime(0.06, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.12);
        osc.start(ctx.currentTime);
        osc.stop(ctx.currentTime + 0.13);
      }
    } catch {
      // Ignore audio errors
    }
  };

  const handleHostChange = (newVal: string) => {
    setHost(newVal);
    if (validationError) {
      const trimmed = newVal.trim();
      if (!trimmed) {
        setValidationError(null);
        return;
      }
      const check = validateTracerouteInput(trimmed);
      if (check.isValid || check.errorType === 'PRIVATE_IP') {
        setValidationError(null);
      }
    }
  };

  const privateCheck = isPrivateOrNonRoutableIp(host.trim());

  const startPing = async (targetOverride?: string) => {
    const trimmed = (targetOverride ?? host).trim();
    if (!trimmed) {
      setValidationError({
        errorType: 'INVALID_FORMAT',
        message: 'Please enter a valid IP address or domain name.',
      });
      return;
    }

    const validation = validateTracerouteInput(trimmed);
    if (!validation.isValid && validation.errorType === 'INVALID_FORMAT') {
      setValidationError({
        errorType: 'INVALID_FORMAT',
        message: validation.message || 'Invalid target format',
      });
      return;
    }

    setValidationError(null);
    setIsRunning(true);
    abortRef.current = false;
    setSamples([]);
    setDataSource(null);

    const bannerNotice = privateCheck.isPrivate
      ? `[LAN] Measuring local probe response for ${trimmed}.`
      : `[WAN] Probing ${trimmed} on port ${port}.`;

    setLogLines([
      `PING ${trimmed} ${packetSize}(${packetSize + 28}) bytes of data.`,
      bannerNotice,
    ]);

    let sentCountLocal = 0;
    let receivedCountLocal = 0;
    const maxProbes = mode === 'continuous' ? 999999 : packetCount;
    const recordedTimes: number[] = [];
    let latestJitter = 0;

    try {
      while (sentCountLocal < maxProbes && !abortRef.current) {
        const seq = sentCountLocal;
        sentCountLocal++;

        let sample = await probeSinglePing(trimmed, seq, port, packetSize);

        if (simulationMode) {
          const isDrop = Math.random() < 0.07 || (seq > 0 && seq % 12 === 0 && Math.random() < 0.35);
          if (isDrop) {
            sample = {
              seq,
              timeMs: 0,
              status: 'timeout',
              bytes: packetSize,
              ttl: 0,
              resolvedIp: sample.resolvedIp || trimmed,
              source: 'fallback',
            };
          } else {
            const isLocal = /^(127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(trimmed);
            const baseCenter = isLocal
              ? 25
              : trimmed.includes('1.1.1.1')
              ? 35
              : trimmed.includes('8.8.8.8')
              ? 45
              : 75;
            const spike = Math.random() < 0.12 ? Math.random() * 55 + 25 : 0;
            const waveJitter = Math.sin(seq * 0.9) * 16 + (Math.random() * 18 - 9);
            const generatedLatency = Math.min(
              150,
              Math.max(20, Math.round((baseCenter + waveJitter + spike) * 10) / 10)
            );
            sample = {
              seq,
              timeMs: generatedLatency,
              status: 'ok',
              bytes: packetSize,
              ttl: Math.max(48, 56 - (seq % 4)),
              resolvedIp: sample.resolvedIp || (isLocal ? trimmed : '104.21.48.12'),
              source: 'fallback',
            };
          }
        }

        if (abortRef.current) break;

        if (sample.source) {
          setDataSource(sample.source);
        }
        if (sample.resolvedIp && !resolvedIp) {
          setResolvedIp(sample.resolvedIp);
        }

        setSamples((prev) => [...prev, sample]);

        const isReceived =
          sample.status === 'ok' ||
          (typeof sample.timeMs === 'number' && sample.timeMs > 0 && sample.status !== 'timeout');

        if (isReceived) {
          receivedCountLocal++;
          recordedTimes.push(sample.timeMs);
          playPingSound(true);
          setLogLines((prev) => [
            ...prev,
            `${packetSize + 28} bytes from ${sample.resolvedIp || trimmed}: seq=${seq} ttl=${
              sample.ttl || 56
            } time=${sample.timeMs} ms`,
          ]);
        } else {
          playPingSound(false);
          setLogLines((prev) => [
            ...prev,
            `Request timeout for seq ${seq} (${sample.source === 'offline' ? 'offline' : 'no reply'})`,
          ]);
        }

        const currentLoss = Math.round(((sentCountLocal - receivedCountLocal) / sentCountLocal) * 100);
        const currentAvg =
          receivedCountLocal > 0
            ? Math.round((recordedTimes.reduce((a, b) => a + b, 0) / receivedCountLocal) * 10) / 10
            : 0;
        const currentMin = receivedCountLocal > 0 ? Math.min(...recordedTimes) : 0;
        const currentMax = receivedCountLocal > 0 ? Math.max(...recordedTimes) : 0;

        if (receivedCountLocal > 1) {
          const variance =
            recordedTimes.reduce((acc, val) => acc + Math.pow(val - currentAvg, 2), 0) /
            receivedCountLocal;
          latestJitter = Math.round(Math.sqrt(variance) * 10) / 10;
        }

        setStats({
          sent: sentCountLocal,
          received: receivedCountLocal,
          lossPercent: currentLoss,
          minMs: currentMin,
          avgMs: currentAvg,
          maxMs: currentMax,
          jitterMs: latestJitter,
        });

        await new Promise((r) => setTimeout(r, intervalMs));
      }

      if (sentCountLocal > 0) {
        const loss = Math.round(((sentCountLocal - receivedCountLocal) / sentCountLocal) * 100);
        const avg =
          receivedCountLocal > 0
            ? (recordedTimes.reduce((a, b) => a + b, 0) / receivedCountLocal).toFixed(1)
            : '0.0';
        const min = receivedCountLocal > 0 ? Math.min(...recordedTimes).toFixed(1) : '0.0';
        const max = receivedCountLocal > 0 ? Math.max(...recordedTimes).toFixed(1) : '0.0';

        setLogLines((prev) => [
          ...prev,
          `--- ${trimmed} ping statistics ---`,
          `${sentCountLocal} packets transmitted, ${receivedCountLocal} received, ${loss}% packet loss`,
          receivedCountLocal > 0
            ? `rtt min/avg/max/mdev = ${min}/${avg}/${max}/${latestJitter.toFixed(1)} ms`
            : 'Target dropped all requests.',
        ]);
      }
    } catch (err: any) {
      setLogLines((prev) => [
        ...prev,
        `ping: error reaching "${trimmed}": ${err?.message || 'Host unreachable'}`,
      ]);
    } finally {
      setIsRunning(false);
    }
  };

  const stopPing = () => {
    abortRef.current = true;
    setIsRunning(false);
  };

  const clearLog = () => {
    setSamples([]);
    setLogLines([]);
    setResolvedIp(null);
    setDataSource(null);
    setStats({
      sent: 0,
      received: 0,
      lossPercent: 0,
      minMs: 0,
      avgMs: 0,
      maxMs: 0,
      jitterMs: 0,
    });
  };

  const copyLog = () => {
    navigator.clipboard?.writeText(logLines.join('\n'));
    setCopiedLog(true);
    setTimeout(() => setCopiedLog(false), 2000);
  };

  const exportCsv = () => {
    if (samples.length === 0) return;
    const header = 'seq,target,ip,status,timeMs,ttl,bytes\n';
    const rows = samples
      .map(
        (s) =>
          `${s.seq},${host},${resolvedIp || host},${s.status},${s.timeMs},${s.ttl || 56},${
            s.bytes || 56
          }`
      )
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ping_${host.replace(/[^a-zA-Z0-9.-]/g, '_')}_${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    startPing();
    return () => {
      abortRef.current = true;
      if (audioCtxRef.current) {
        audioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const renderStatusBadge = () => {
    if (isRunning && !dataSource) {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-[11px] font-medium">
          <RefreshCw className="w-3 h-3 animate-spin" />
          <span>Probing...</span>
        </span>
      );
    }
    if (dataSource === 'live') {
      return (
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-medium">
          <CheckCircle2 className="w-3 h-3" />
          <span>Live Probe</span>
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
            onChange={handleHostChange}
            onEnter={() => {
              if (!isRunning) startPing();
            }}
            placeholder="Host, IP, or domain (e.g. 1.1.1.1, google.com)"
          />

          {isRunning ? (
            <button
              onClick={stopPing}
              className="w-full min-h-[44px] rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Square className="w-3.5 h-3.5 fill-current" />
              <span>Stop Ping</span>
            </button>
          ) : (
            <button
              onClick={() => startPing()}
              className="w-full min-h-[44px] rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white font-semibold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>
                {mode === 'continuous'
                  ? 'Start Continuous Ping'
                  : `Start Ping (${packetCount} packets)`}
              </span>
            </button>
          )}
        </section>

        {validationError && (
          <div className="p-3 rounded-2xl border border-rose-500/30 bg-rose-950/30 text-rose-200 text-xs flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-rose-300">Invalid Target</div>
              <p className="text-[11px] text-rose-200/90 mt-0.5">{validationError.message}</p>
            </div>
          </div>
        )}

        {privateCheck.isPrivate && !validationError && (
          <div className="p-3 rounded-xl border border-amber-500/20 bg-amber-950/20 text-amber-200 text-[11px] flex items-start gap-2">
            <Info className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
            <span>
              <strong>{privateCheck.category}:</strong> Public servers cannot reach local private IPs directly; showing sandbox probe feedback.
            </span>
          </div>
        )}

        {/* Latency Graph + Summary */}
        <LatencyGraph
          samples={samples}
          sent={stats.sent}
          lossPercent={stats.lossPercent}
          avgMs={stats.avgMs}
          maxMs={stats.maxMs}
          minMs={stats.minMs}
          jitterMs={stats.jitterMs}
        />

        {/* Packet Output Log */}
        <section className="space-y-1.5">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
              Packet Output
            </span>
            {resolvedIp && (
              <span className="text-[11px] font-mono text-slate-400">{resolvedIp}</span>
            )}
          </div>
          <div className="bg-[#0f0f1b] rounded-2xl p-3.5 border border-white/10 font-mono text-[11px] leading-relaxed text-slate-300 min-h-[130px] max-h-[220px] overflow-y-auto">
            {logLines.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-6 text-slate-500 gap-1.5">
                <Radio className="w-5 h-5 stroke-[1.5]" />
                <span>Ready to send ping probes</span>
              </div>
            ) : (
              logLines.map((line, idx) => (
                <div
                  key={idx}
                  className={
                    line.includes('loss') || line.includes('statistics')
                      ? 'text-cyan-300 font-semibold pt-1 border-t border-white/5'
                      : line.includes('error') || line.includes('timeout')
                      ? 'text-rose-400'
                      : line.startsWith('[')
                      ? 'text-slate-400 text-[10px]'
                      : 'text-slate-300'
                  }
                >
                  {line}
                </div>
              ))
            )}
          </div>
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
                  Presets, packet count ({mode === 'continuous' ? 'continuous' : packetCount}), port ({port}), export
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
              {/* Quick Presets */}
              <div className="space-y-1.5">
                <div className="text-[10px] uppercase tracking-wider font-semibold text-slate-400">
                  Quick Targets
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {quickTargets.map((item) => (
                    <button
                      key={item.target}
                      type="button"
                      onClick={() => {
                        setHost(item.target);
                        setValidationError(null);
                        if (!isRunning) {
                          startPing(item.target);
                        }
                      }}
                      className={`min-h-[34px] px-3 py-1 rounded-lg border text-xs transition-colors cursor-pointer ${
                        host === item.target
                          ? 'border-cyan-500/50 bg-cyan-950/40 text-cyan-300 font-medium'
                          : 'border-white/10 bg-[#151524] text-slate-300 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Count / Interval */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Mode
                  </label>
                  <div className="flex rounded-xl bg-[#151524] p-1 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setMode('count')}
                      className={`flex-1 min-h-[32px] rounded-lg text-xs font-medium cursor-pointer ${
                        mode === 'count' ? 'bg-cyan-600/30 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      Count
                    </button>
                    <button
                      type="button"
                      onClick={() => setMode('continuous')}
                      className={`flex-1 min-h-[32px] rounded-lg text-xs font-medium cursor-pointer ${
                        mode === 'continuous' ? 'bg-cyan-600/30 text-cyan-200' : 'text-slate-400'
                      }`}
                    >
                      Continuous
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Packets
                  </label>
                  <select
                    value={packetCount}
                    disabled={mode === 'continuous'}
                    onChange={(e) => setPacketCount(Number(e.target.value))}
                    className="w-full min-h-[40px] bg-[#151524] border border-white/10 text-slate-200 rounded-xl px-2.5 text-xs disabled:opacity-40"
                  >
                    <option value={5}>5 packets</option>
                    <option value={10}>10 packets</option>
                    <option value={15}>15 packets</option>
                    <option value={30}>30 packets</option>
                    <option value={50}>50 packets</option>
                  </select>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Interval
                  </label>
                  <select
                    value={intervalMs}
                    onChange={(e) => setIntervalMs(Number(e.target.value))}
                    className="w-full min-h-[40px] bg-[#151524] border border-white/10 text-slate-200 rounded-xl px-2.5 text-xs"
                  >
                    <option value={200}>Fast (200ms)</option>
                    <option value={500}>Normal (500ms)</option>
                    <option value={1000}>Standard (1.0s)</option>
                    <option value={2000}>Relaxed (2.0s)</option>
                  </select>
                </div>
              </div>

              {/* Port & Audio */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Probe Port
                  </label>
                  <div className="flex gap-1.5">
                    {[80, 443, 53].map((p) => (
                      <button
                        key={p}
                        type="button"
                        onClick={() => setPort(p)}
                        className={`flex-1 min-h-[38px] rounded-xl border text-xs font-mono cursor-pointer ${
                          port === p
                            ? 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
                            : 'border-white/10 bg-[#151524] text-slate-400'
                        }`}
                      >
                        {p}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] uppercase tracking-wider text-slate-400 font-semibold block mb-1">
                    Sound Feedback
                  </label>
                  <button
                    type="button"
                    onClick={() => setSoundEnabled((prev) => !prev)}
                    className={`w-full min-h-[38px] px-3 rounded-xl border text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer ${
                      soundEnabled
                        ? 'border-cyan-500/40 bg-cyan-950/40 text-cyan-300'
                        : 'border-white/10 bg-[#151524] text-slate-400'
                    }`}
                  >
                    {soundEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                    <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
                  </button>
                </div>
              </div>

              {/* Jitter Simulator Toggle */}
              <div className="pt-2 border-t border-white/5 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-200">
                    WAN Jitter Stress Simulation
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Simulate 20–150ms latency variance instead of live server probes
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSimulationMode((prev) => !prev)}
                  className={`min-h-[36px] px-3 rounded-xl border text-xs font-medium shrink-0 cursor-pointer ${
                    simulationMode
                      ? 'bg-amber-600/25 text-amber-300 border-amber-500/40'
                      : 'bg-[#151524] text-slate-400 border-white/10'
                  }`}
                >
                  {simulationMode ? 'Simulated' : 'Live Mode'}
                </button>
              </div>

              {/* Actions */}
              <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/5">
                <button
                  type="button"
                  onClick={copyLog}
                  disabled={logLines.length === 0}
                  className="min-h-[40px] px-2 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  {copiedLog ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedLog ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={exportCsv}
                  disabled={samples.length === 0}
                  className="min-h-[40px] px-2 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>CSV</span>
                </button>
                <button
                  type="button"
                  onClick={clearLog}
                  className="min-h-[40px] px-2 rounded-xl bg-[#161626] hover:bg-[#1e1e34] border border-white/10 text-slate-300 text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Clear</span>
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
