import React from 'react';
import { PingSample } from '../types/network';

interface LatencyGraphProps {
  samples: PingSample[];
  sent: number;
  lossPercent: number;
  avgMs: number;
  maxMs: number;
  minMs?: number;
  jitterMs?: number;
}

export const LatencyGraph: React.FC<LatencyGraphProps> = ({
  samples,
  sent,
  lossPercent,
  avgMs,
  maxMs,
  minMs = 0,
  jitterMs = 0,
}) => {
  const times = samples.filter((s) => s.status === 'ok').map((s) => s.timeMs);
  const calculatedMin = times.length > 0 ? (minMs > 0 ? minMs : Math.min(...times)) : 30;
  const minVal = calculatedMin;
  const maxVal = times.length > 0 ? Math.max(...times, minVal + 10) : 60;
  const range = Math.max(maxVal - minVal, 10);

  // SVG dimensions
  const width = 360;
  const height = 110;
  const paddingY = 16;
  const graphH = height - paddingY * 2;

  const points = samples.map((sample, idx) => {
    const x = samples.length <= 1 ? width / 2 : (idx / (samples.length - 1)) * (width - 24) + 12;
    const y =
      sample.status === 'ok'
        ? height - paddingY - ((sample.timeMs - minVal) / range) * graphH
        : height - paddingY;
    return { x, y, sample };
  });

  const pathD =
    points.length >= 2
      ? `M ${points.map((p) => `${p.x},${p.y}`).join(' L ')}`
      : points.length === 1
      ? `M ${points[0].x},${points[0].y}`
      : '';

  return (
    <div className="w-full flex flex-col bg-[#11111d] rounded-2xl p-3.5 border border-white/5">
      {/* 5-KPI Telemetry strip with Jitter and Min */}
      <div className="grid grid-cols-5 gap-1.5 pb-2.5 border-b border-white/5 text-center">
        <div>
          <span className="text-lg font-bold text-white tabular-nums">{sent}</span>
          <div className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">
            Sent
          </div>
        </div>
        <div>
          <span
            className={`text-lg font-bold tabular-nums ${
              lossPercent > 0 ? 'text-rose-400' : 'text-emerald-400'
            }`}
          >
            {lossPercent}%
          </span>
          <div className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">
            Loss
          </div>
        </div>
        <div>
          <span className="text-lg font-bold text-emerald-400 tabular-nums">
            {times.length > 0 ? (minMs > 0 ? minMs : Math.min(...times)).toFixed(1) : '—'}
          </span>
          <div className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">
            Min ms
          </div>
        </div>
        <div>
          <span className="text-lg font-bold text-cyan-400 tabular-nums">
            {avgMs > 0 ? avgMs.toFixed(1) : '—'}
          </span>
          <div className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">
            Avg ms
          </div>
        </div>
        <div>
          <span className="text-lg font-bold text-amber-400 tabular-nums">
            {jitterMs > 0 ? jitterMs.toFixed(1) : times.length > 1 ? (maxMs - (minMs || Math.min(...times))).toFixed(1) : '—'}
          </span>
          <div className="text-[9px] text-slate-500 font-semibold tracking-wider uppercase">
            Jitter
          </div>
        </div>
      </div>

      {/* Latency Waveform Curve */}
      <div className="relative w-full h-[120px] mt-2">
        <svg className="w-full h-full" viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="none">
          {/* Subtle grid lines */}
          <line
            x1="0"
            y1={paddingY}
            x2={width}
            y2={paddingY}
            stroke="#202035"
            strokeDasharray="3 3"
          />
          <line
            x1="0"
            y1={height / 2}
            x2={width}
            y2={height / 2}
            stroke="#202035"
            strokeDasharray="3 3"
          />
          <line
            x1="0"
            y1={height - paddingY}
            x2={width}
            y2={height - paddingY}
            stroke="#202035"
            strokeDasharray="3 3"
          />

          {/* Area fill */}
          {points.length >= 2 && (
            <path
              d={`${pathD} L ${points[points.length - 1].x},${height - paddingY} L ${
                points[0].x
              },${height - paddingY} Z`}
              fill="url(#pingGradientArea)"
              opacity="0.3"
            />
          )}

          {/* Line curve */}
          {pathD && (
            <path
              d={pathD}
              fill="none"
              stroke="#818cf8"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Sample dots */}
          {points.map((p, idx) => (
            <circle
              key={idx}
              cx={p.x}
              cy={p.y}
              r={p.sample.status === 'ok' ? '3' : '4'}
              fill={p.sample.status === 'ok' ? '#22d3ee' : '#f43f5e'}
            />
          ))}

          <defs>
            <linearGradient id="pingGradientArea" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#818cf8" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#818cf8" stopOpacity="0.0" />
            </linearGradient>
          </defs>
        </svg>

        {/* Axis markers */}
        <span className="absolute left-1 top-2 text-[9px] text-slate-500 font-mono">
          {Math.round(maxVal)}
        </span>
        <span className="absolute left-1 top-12 text-[9px] text-slate-600 font-mono">
          {Math.round((maxVal + minVal) / 2)}
        </span>
        <span className="absolute left-1 bottom-2 text-[9px] text-slate-700 font-mono">
          {Math.round(minVal)}
        </span>
      </div>
    </div>
  );
};
