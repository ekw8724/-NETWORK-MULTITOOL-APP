import React, { ReactNode } from 'react';
import { Monitor } from 'lucide-react';

interface DeviceFrameProps {
  children: ReactNode;
  isMobileView: boolean;
  onToggleView: () => void;
}

export const DeviceFrame: React.FC<DeviceFrameProps> = ({
  children,
  isMobileView,
  onToggleView,
}) => {
  if (!isMobileView) {
    return (
      <div className="min-h-screen w-full bg-[#07070d] text-slate-100 flex flex-col overflow-x-clip">
        {children}
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-[#07070d] text-slate-100 flex flex-col items-center justify-center p-4 overflow-x-hidden">
      <div className="mb-3 flex items-center justify-end w-full max-w-[420px]">
        <button
          onClick={onToggleView}
          className="min-h-[38px] flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#161625] hover:bg-[#202035] border border-white/10 text-slate-200 text-xs font-medium transition-colors cursor-pointer"
        >
          <Monitor className="w-3.5 h-3.5 text-cyan-400" />
          <span>Exit Phone Preview</span>
        </button>
      </div>

      {/* Mobile Device Frame Mockup */}
      <div className="w-full max-w-[420px] h-[840px] bg-[#0d0d17] rounded-[44px] shadow-2xl shadow-cyan-950/30 ring-1 ring-white/10 overflow-hidden flex flex-col border-[6px] border-[#1c1c2a]">
        <div className="flex-1 overflow-y-auto overflow-x-hidden flex flex-col relative bg-[#07070d]">
          {children}
        </div>
        <div className="h-5 flex items-center justify-center shrink-0 bg-[#07070d]">
          <div className="w-28 h-1 bg-white/20 rounded-full" />
        </div>
      </div>
    </div>
  );
};
