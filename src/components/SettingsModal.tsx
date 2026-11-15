import React from 'react';
import { X, ShieldAlert, Trash2, Info, Smartphone, Monitor, FileBarChart } from 'lucide-react';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  isMobileView?: boolean;
  onToggleMobileView?: () => void;
  onOpenViva?: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  isMobileView = false,
  onToggleMobileView,
  onOpenViva,
}) => {
  const [clearedMessage, setClearedMessage] = React.useState<string | null>(null);

  if (!isOpen) return null;

  const handleClearData = () => {
    localStorage.clear();
    setClearedMessage('Saved Wi-Fi names and history cleared.');
    setTimeout(() => setClearedMessage(null), 3000);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm select-none">
      <div className="w-full max-w-sm bg-[#121222] border border-white/10 rounded-3xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Info className="w-4 h-4 text-cyan-400" />
            <h2 className="text-sm font-bold text-white">Settings &amp; Info</h2>
          </div>
          <button
            onClick={onClose}
            className="min-h-[36px] min-w-[36px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg cursor-pointer"
            aria-label="Close settings"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4 text-xs text-slate-300 overflow-y-auto max-h-[75vh]">
          {/* Safety Notice */}
          <div className="bg-[#18182b] p-3.5 rounded-2xl border border-amber-500/20 space-y-1.5">
            <div className="flex items-center gap-1.5 text-amber-400 font-semibold text-xs">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Responsible Use</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              Only run network scans and port checks on your own Wi-Fi, router, or networks you have permission to test.
            </p>
          </div>

          {/* Display & Project Tools (tucked away from main navigation) */}
          {(onToggleMobileView || onOpenViva) && (
            <div className="space-y-2 pt-1">
              <div className="font-semibold text-white text-xs">Display &amp; Documentation</div>
              {onToggleMobileView && (
                <button
                  onClick={() => {
                    onToggleMobileView();
                    onClose();
                  }}
                  className="hidden md:flex w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-[#18182b] hover:bg-[#20203a] border border-white/10 text-slate-200 text-xs font-medium items-center justify-between transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-2">
                    {isMobileView ? (
                      <Monitor className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <Smartphone className="w-4 h-4 text-purple-400" />
                    )}
                    <span>{isMobileView ? 'Switch to Full-Screen View' : 'Preview in Phone Frame'}</span>
                  </span>
                </button>
              )}

              {onOpenViva && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenViva();
                  }}
                  className="w-full min-h-[42px] px-3.5 py-2.5 rounded-xl bg-[#18182b] hover:bg-[#20203a] border border-white/10 text-slate-200 text-xs font-medium flex items-center gap-2 transition-colors cursor-pointer"
                >
                  <FileBarChart className="w-4 h-4 text-cyan-400" />
                  <span>View Technical Project Report</span>
                </button>
              )}
            </div>
          )}

          {/* Clear Storage */}
          <div className="pt-2 border-t border-white/5 space-y-2">
            <button
              onClick={handleClearData}
              className="w-full min-h-[42px] py-2.5 px-3 rounded-xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 text-rose-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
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

        {/* Footer */}
        <div className="px-5 py-3 bg-[#0d0d17] border-t border-white/5 flex items-center justify-between text-[11px] text-slate-500">
          <span>Net Toolkit</span>
          <span>Zero Cloud Tracking</span>
        </div>
      </div>
    </div>
  );
};
