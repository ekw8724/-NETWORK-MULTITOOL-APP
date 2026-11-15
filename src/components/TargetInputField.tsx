import React, { useState } from 'react';
import { Star } from 'lucide-react';
import { ValidatedInput } from './ValidatedInput';
import { TargetValidationResult, ValidationCriteria } from '../utils/targetValidator';

interface TargetInputFieldProps {
  value: string;
  onChange: (val: string) => void;
  onEnter?: () => void;
  placeholder?: string;
  autoFocus?: boolean;
  showSaveButton?: boolean;
  onSaveCustomTarget?: (target: string, type: string) => void;
  isSaved?: boolean;
  criteria?: ValidationCriteria;
  label?: string;
  hint?: string;
  storageKey?: string;
}

export const TargetInputField: React.FC<TargetInputFieldProps> = ({
  value,
  onChange,
  onEnter,
  placeholder = 'host, IP or URL (e.g. 192.168.1.1, google.com)',
  autoFocus = false,
  showSaveButton = true,
  onSaveCustomTarget,
  isSaved = false,
  criteria,
  label,
  hint,
  storageKey = 'global_targets',
}) => {
  const [currentResult, setCurrentResult] = useState<TargetValidationResult | null>(null);

  return (
    <div className="w-full relative">
      <div className="flex items-start gap-1.5">
        <div className="flex-1 min-w-0">
          <ValidatedInput
            value={value}
            onChange={onChange}
            onEnter={onEnter}
            placeholder={placeholder}
            autoFocus={autoFocus}
            criteria={criteria}
            label={label}
            hint={hint}
            storageKey={storageKey}
            debounceMs={300}
            onValidationChange={(res) => setCurrentResult(res)}
          />
        </div>

        {/* Bookmark / Star Button */}
        {showSaveButton && onSaveCustomTarget && currentResult?.isValid && (
          <button
            type="button"
            onClick={() => onSaveCustomTarget(currentResult.cleanHost || value, currentResult.type)}
            className={`mt-2.5 p-2 rounded-xl border border-white/5 bg-[#171727] transition-all shrink-0 ${
              isSaved
                ? 'text-amber-400 border-amber-500/30 bg-amber-950/20 shadow-sm'
                : 'text-slate-500 hover:text-amber-400 hover:border-amber-500/20'
            }`}
            title={isSaved ? 'Target already in My Targets' : 'Add to My Saved Targets'}
          >
            <Star className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
          </button>
        )}
      </div>
    </div>
  );
};
