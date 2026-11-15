import React from 'react';

interface SpeedGaugeProps {
  currentSpeed: number; // 0 to 1000
  maxSpeed?: number;
  mode: 'DOWNLOAD' | 'UPLOAD' | 'PING' | 'IDLE';
  downloadSpeed: number;
  uploadSpeed: number;
  latencyMs: number;
  jitterMs: number;
  samples: number[];
  uploadSamples: number[];
}

export const SpeedGauge: React.FC<SpeedGaugeProps> = ({
  currentSpeed,
  maxSpeed = 1000,
  mode,
  downloadSpeed,
  uploadSpeed,
  latencyMs,
  jitterMs,
  samples,
  uploadSamples,
}) => {
  // Convert speed (log-like mapping) to angle 0 - 240 degrees
  // 0 -> -210 deg, 1000 -> 30 deg
  const fraction = Math.min(Math.max(currentSpeed / maxSpeed, 0), 1);
  // Logarithmic feel for network speeds (0, 1, 5, 10, 25, 50, 100, 250, 500, 1000)
  const logFraction = currentSpeed <= 0 ? 0 : Math.min(1, Math.log10(currentSpeed + 1) / 3);

  // SVG Gauge calculations
  const radius = 100;
  const strokeWidth = 12;
  const circumference = 2 * Math.PI * radius;
  // We use 240 degrees of arc (from 150 deg to 390 deg)
  const arcLength = (circumference * 240) / 360;
  const strokeDashoffset = arcLength - logFraction * arcLength;

  // Scale tick marks along the arc
  const ticks = [
    { label: '0', val: 0, angle: 150 },
    { label: '1', val: 1, angle: 165 },
    { label: '5', val: 5, angle: 185 },
    { label: '10', val: 10, angle: 200 },
    { label: '25', val: 25, angle: 220 },
    { label: '50', val: 50, angle: 240 },
    { label: '100', val: 100, angle: 270 },
    { label: '250', val: 250, angle: 300 },
    { label: '500', val: 500, angle: 340 },
    { label: '1k', val: 1000, angle: 390 },
  ];

  // SVG Sparkline path generator for live samples
  const renderSparkline = (data: number[], strokeColor: string) => {
    if (!data || data.length < 2) return null;
    const width = 340;
    const height = 75;
    const maxVal = Math.max(...data, 10);
    const step = width / (data.length - 1);

    const points = data.map((val, idx) => {
      const x = idx * step;
      const y = height - (val / maxVal) * (height - 10) - 5;
      return `${x},${y}`;
    });

    const d = `M ${points.join(' L ')}`;
    return (
      <path
        d={d}
        fill="none"
        stroke={strokeColor}
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    );
  };

  return (
    <div className="flex flex-col items-center w-full max-w-md mx-auto">
      {/* Circular Speedometer */}
      <div className="relative w-64 h-64 flex items-center justify-center">
        <svg className="w-full h-full transform -rotate-[120deg]" viewBox="0 0 250 250">
          {/* Background Track Arc */}
          <circle
            cx="125"
            cy="125"
            r={radius}
            fill="transparent"
            stroke="#1c1c2e"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeLinecap="round"
          />
          {/* Active Gradient Arc */}
          <circle
            cx="125"
            cy="125"
            r={radius}
            fill="transparent"
            stroke="url(#speedGradient)"
            strokeWidth={strokeWidth}
            strokeDasharray={`${arcLength} ${circumference}`}
            strokeDashoffset={strokeDashoffset}
            strokeLinecap="round"
            className="transition-all duration-300 ease-out"
          />
          <defs>
            <linearGradient id="speedGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#818cf8" />
              <stop offset="50%" stopColor="#22d3ee" />
              <stop offset="100%" stopColor="#10b981" />
            </linearGradient>
          </defs>
        </svg>

        {/* Dial Scale Tick Labels */}
        <div className="absolute inset-0 pointer-events-none">
          <span className="absolute left-8 bottom-12 text-[10px] text-slate-500 font-mono">0</span>
          <span className="absolute left-5 bottom-24 text-[10px] text-slate-500 font-mono">1</span>
          <span className="absolute left-7 top-24 text-[10px] text-slate-500 font-mono">5</span>
          <span className="absolute left-14 top-12 text-[10px] text-slate-500 font-mono">10</span>
          <span className="absolute left-24 top-6 text-[10px] text-slate-500 font-mono">25</span>
          <span className="absolute right-24 top-6 text-[10px] text-slate-500 font-mono">50</span>
          <span className="absolute right-14 top-12 text-[10px] text-slate-500 font-mono">100</span>
          <span className="absolute right-7 top-24 text-[10px] text-slate-500 font-mono">250</span>
          <span className="absolute right-5 bottom-24 text-[10px] text-slate-500 font-mono">500</span>
          <span className="absolute right-8 bottom-12 text-[10px] text-slate-500 font-mono">1k</span>
        </div>

        {/* Center Readout */}
        <div className="absolute flex flex-col items-center justify-center text-center">
          <span className="text-5xl font-extrabold text-white tracking-tight tabular-nums">
            {currentSpeed > 0 ? currentSpeed.toFixed(1) : '0.0'}
          </span>
          <span className="text-xs text-slate-400 font-medium tracking-wider mt-1">Mbps</span>
          <span
            className={`text-[10px] font-bold tracking-widest uppercase mt-0.5 ${
              mode === 'UPLOAD' ? 'text-purple-400' : 'text-cyan-400'
            }`}
          >
            {mode}
          </span>
        </div>
      </div>

      {/* Dual Waveform / Sparkline Graph */}
      <div className="w-full px-4 mt-2">
        <div className="relative h-20 w-full bg-[#121221]/70 rounded-xl p-2 border border-white/5 overflow-hidden">
          <svg className="w-full h-full" viewBox="0 0 340 75" preserveAspectRatio="none">
            {/* Download Curve (Cyan) */}
            {renderSparkline(samples, '#22d3ee')}
            {/* Upload Curve (Purple) */}
            {renderSparkline(uploadSamples, '#a855f7')}
          </svg>
          <div className="absolute right-2 top-1 text-[9px] text-slate-500 font-mono">200.0</div>
          <div className="absolute right-2 top-8 text-[9px] text-slate-600 font-mono">100.0</div>
          <div className="absolute right-2 bottom-1 text-[9px] text-slate-700 font-mono">0.00</div>
        </div>
      </div>

      {/* Bottom KPI Metrics Strip */}
      <div className="w-full grid grid-cols-4 gap-2 px-4 mt-3 text-center">
        <div className="flex flex-col items-center">
          <span className="text-base font-bold text-slate-100 tabular-nums">
            {downloadSpeed > 0 ? downloadSpeed.toFixed(1) : '—'}
          </span>
          <span className="text-[10px] text-slate-500 font-medium tracking-tight uppercase">
            Down Mbps
          </span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-base font-bold text-purple-400 tabular-nums">
            {uploadSpeed > 0 ? uploadSpeed.toFixed(1) : '—'}
          </span>
          <span className="text-[10px] text-slate-500 font-medium tracking-tight uppercase">
            Up Mbps
          </span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-base font-bold text-cyan-400 tabular-nums">
            {latencyMs > 0 ? latencyMs.toFixed(1) : '—'}
          </span>
          <span className="text-[10px] text-slate-500 font-medium tracking-tight uppercase">
            Latency ms
          </span>
        </div>
        <div className="flex flex-col items-center">
          <span className="text-base font-bold text-amber-400 tabular-nums">
            {jitterMs > 0 ? jitterMs.toFixed(1) : '—'}
          </span>
          <span className="text-[10px] text-slate-500 font-medium tracking-tight uppercase">
            Jitter ms
          </span>
        </div>
      </div>
    </div>
  );
};
