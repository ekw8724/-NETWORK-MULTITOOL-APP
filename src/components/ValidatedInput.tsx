import React, { useState, useEffect, useRef, useId } from 'react';
import {
  CheckCircle2,
  AlertCircle,
  X,
  History,
  ChevronDown,
  Loader2,
} from 'lucide-react';
import {
  validateWithCriteria,
  TargetValidationResult,
  ValidationCriteria,
} from '../utils/targetValidator';

export interface ValidatedInputProps {
  value: string;
  onChange: (value: string) => void;
  criteria?: ValidationCriteria;
  placeholder?: string;
  label?: string;
  hint?: string;
  autoFocus?: boolean;
  disabled?: boolean;
  name?: string;
  id?: string;
  className?: string;
  inputClassName?: string;
  debounceMs?: number; // Defaults to 300ms
  required?: boolean;
  clearable?: boolean;
  prefixIcon?: React.ReactNode;
  storageKey?: string; // Saves last 10 valid inputs in localStorage
  suggestions?: string[];
  onEnter?: () => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onValidationChange?: (result: TargetValidationResult) => void;
}

export const ValidatedInput: React.FC<ValidatedInputProps> = ({
  value,
  onChange,
  criteria,
  placeholder = 'Enter host, IP, URL, or CIDR...',
  label,
  hint,
  autoFocus = false,
  disabled = false,
  name,
  id: customId,
  className = '',
  inputClassName = '',
  debounceMs = 300,
  required = false,
  clearable = true,
  prefixIcon,
  storageKey,
  suggestions = [],
  onEnter,
  onKeyDown,
  onBlur,
  onFocus,
  onValidationChange,
}) => {
  const generatedId = useId();
  const inputId = customId || generatedId;
  const inputRef = useRef<HTMLInputElement>(null);

  // Initial validation computation
  const [validation, setValidation] = useState<TargetValidationResult>(() =>
    validateWithCriteria(value, criteria)
  );
  const [isDebouncing, setIsDebouncing] = useState<boolean>(false);
  const [isFocused, setIsFocused] = useState<boolean>(false);
  const [showHistoryDropdown, setShowHistoryDropdown] = useState<boolean>(false);
  const [historyItems, setHistoryItems] = useState<string[]>([]);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestValueRef = useRef<string>(value);
  latestValueRef.current = value;

  // Load history from localStorage if storageKey is supplied
  useEffect(() => {
    if (!storageKey) return;
    try {
      const stored = localStorage.getItem(`nettoolkit_history_${storageKey}`);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed)) {
          setHistoryItems(parsed.slice(0, 10));
        }
      }
    } catch {
      // Ignore storage errors
    }
  }, [storageKey]);

  // Helper to record valid input to history
  const recordToHistory = (val: string) => {
    if (!storageKey || !val.trim()) return;
    const clean = val.trim();
    try {
      const updated = [clean, ...historyItems.filter((item) => item !== clean)].slice(0, 10);
      setHistoryItems(updated);
      localStorage.setItem(`nettoolkit_history_${storageKey}`, JSON.stringify(updated));
    } catch {
      // Ignore storage errors
    }
  };

  // Run validation synchronously immediately
  const runImmediateValidation = (text: string) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setIsDebouncing(false);

    const result = validateWithCriteria(text, criteria);
    setValidation(result);
    onValidationChange?.(result);

    if (result.isValid && text.trim()) {
      recordToHistory(text.trim());
    }
    return result;
  };

  // 300ms Debounced validation on value or criteria change
  useEffect(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const trimmed = (value || '').trim();

    // If input is cleared, clear errors immediately with zero debounce delay
    if (!trimmed) {
      setIsDebouncing(false);
      const emptyResult = validateWithCriteria('', criteria);
      setValidation(emptyResult);
      onValidationChange?.(emptyResult);
      return;
    }

    // Set debouncing indicator
    setIsDebouncing(true);

    // Debounce by 300ms
    timerRef.current = setTimeout(() => {
      setIsDebouncing(false);
      const result = validateWithCriteria(latestValueRef.current, criteria);
      setValidation(result);
      onValidationChange?.(result);

      if (result.isValid && latestValueRef.current.trim()) {
        recordToHistory(latestValueRef.current.trim());
      }
    }, debounceMs);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, [value, criteria, debounceMs]);

  // Combine custom suggestions and recorded history
  const activeSuggestions = Array.from(
    new Set([...suggestions, ...historyItems])
  ).filter((item) => {
    if (!value) return true;
    return item.toLowerCase().includes(value.toLowerCase()) && item !== value;
  }).slice(0, 6);

  // Status visual classification
  const isNeutral = validation.type === 'empty';
  const isValid = !isNeutral && validation.isValid;
  const isInvalid = !isNeutral && !validation.isValid && !isDebouncing;

  return (
    <div className={`w-full relative select-none font-sans ${className}`}>
      {/* Optional Top Label & Hint */}
      {(label || hint) && (
        <div className="flex items-center justify-between mb-1.5 px-0.5">
          {label && (
            <label
              htmlFor={inputId}
              className="text-xs font-semibold text-slate-300 tracking-wide flex items-center gap-1.5"
            >
              {label}
              {required && <span className="text-rose-400 text-xs">*</span>}
            </label>
          )}
          {hint && <span className="text-[11px] text-slate-400 font-mono">{hint}</span>}
        </div>
      )}

      {/* Main Wrapped Input Box */}
      <div
        className={`relative flex items-center bg-[#171727] rounded-xl px-3.5 py-2.5 border transition-all duration-150 ${
          isNeutral
            ? 'border-white/10 hover:border-white/20 focus-within:border-cyan-500/60 focus-within:ring-1 focus-within:ring-cyan-500/20'
            : isValid
            ? 'border-emerald-500/80 shadow-sm shadow-emerald-950/40 ring-1 ring-emerald-500/30'
            : isInvalid
            ? 'border-rose-500/80 shadow-sm shadow-rose-950/40 ring-1 ring-rose-500/30'
            : 'border-cyan-500/40 ring-1 ring-cyan-500/20' // while debouncing active input
        }`}
      >
        {/* Leading Prompt / Icon */}
        <div className="mr-2.5 shrink-0 flex items-center justify-center text-slate-400">
          {prefixIcon || <span className="font-mono text-sm text-slate-500">&gt;</span>}
        </div>

        {/* Text Input */}
        <input
          ref={inputRef}
          id={inputId}
          name={name}
          type="text"
          value={value}
          disabled={disabled}
          autoFocus={autoFocus}
          placeholder={placeholder}
          autoComplete="off"
          spellCheck="false"
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => {
            setIsFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setIsFocused(false);
            // Close dropdown shortly after blur so click can register
            setTimeout(() => setShowHistoryDropdown(false), 200);
            // Flush debounce immediately on blur
            runImmediateValidation(e.target.value);
            onBlur?.(e);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              // Flush debounce immediately on Enter
              const res = runImmediateValidation(value);
              if (res.isValid && onEnter) {
                onEnter();
              }
            } else if (e.key === 'Escape') {
              setShowHistoryDropdown(false);
            }
            onKeyDown?.(e);
          }}
          className={`flex-1 bg-transparent text-white font-mono text-xs sm:text-sm outline-none placeholder:text-slate-500 disabled:opacity-50 disabled:cursor-not-allowed min-w-0 ${inputClassName}`}
        />

        {/* Trailing Indicators & Badges */}
        <div className="flex items-center gap-2 shrink-0 ml-2">
          {/* Debouncing Spinner */}
          {isDebouncing && value.trim() && (
            <div className="flex items-center gap-1 text-[10px] font-mono text-cyan-400 animate-pulse">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span className="hidden sm:inline">checking...</span>
            </div>
          )}

          {/* Valid Type Label Badge */}
          {isValid && validation.typeLabel && (
            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-semibold bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 flex items-center gap-1 animate-fadeIn">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 inline-block"></span>
              {validation.typeLabel}
            </span>
          )}

          {/* Status Check / Alert Icons */}
          {!isNeutral && !isDebouncing && (
            <>
              {isValid ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 animate-pulse" />
              )}
            </>
          )}

          {/* Clear Button */}
          {clearable && value && !disabled && (
            <button
              type="button"
              onClick={() => {
                onChange('');
                inputRef.current?.focus();
              }}
              className="text-slate-500 hover:text-slate-300 p-0.5 rounded transition-colors"
              title="Clear input"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {/* Suggestions Dropdown Toggle */}
          {activeSuggestions.length > 0 && (
            <button
              type="button"
              onClick={() => setShowHistoryDropdown((prev) => !prev)}
              className="text-slate-500 hover:text-slate-300 p-0.5 rounded transition-colors"
              title="Recent / suggested targets"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Invalid Error Message (Red Border feedback) */}
      {isInvalid && (
        <div className="flex items-start gap-1.5 px-1 pt-1.5 text-xs text-rose-400 font-medium leading-snug animate-fadeIn">
          <span className="shrink-0 text-rose-500 font-bold">✕</span>
          <div className="flex-1">
            <span>{validation.message}</span>
            {validation.errorDetail && (
              <span className="text-rose-300/90 font-normal ml-1">
                ({validation.errorDetail})
              </span>
            )}
          </div>
        </div>
      )}

      {/* Valid Feedback Message */}
      {isValid && (
        <div className="flex items-center justify-between px-1 pt-1.5 text-[11px] text-emerald-400/90 font-medium leading-snug animate-fadeIn">
          <div className="flex items-center gap-1.5">
            <span className="font-bold">✓</span>
            <span>{validation.message}</span>
            {validation.cleanHost && validation.cleanHost !== value.trim() && (
              <span className="text-slate-400 font-mono text-[10px]">
                [Normalized: {validation.cleanHost}]
              </span>
            )}
          </div>
          {onEnter && (
            <span className="text-[10px] text-slate-500 font-mono hidden sm:inline">
              Press ↵ to run
            </span>
          )}
        </div>
      )}

      {/* Suggestions / History Dropdown */}
      {showHistoryDropdown && activeSuggestions.length > 0 && (
        <div className="absolute z-30 left-0 right-0 mt-1 bg-[#151528] border border-white/10 rounded-xl shadow-xl overflow-hidden py-1 backdrop-blur-md">
          <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-slate-400 border-b border-white/5 flex items-center gap-1.5">
            <History className="w-3 h-3 text-cyan-400" />
            <span>Recent Valid Targets</span>
          </div>
          <div className="max-h-48 overflow-y-auto divide-y divide-white/5">
            {activeSuggestions.map((item, idx) => (
              <button
                key={`${item}-${idx}`}
                type="button"
                onMouseDown={(e) => {
                  e.preventDefault(); // prevents blur before selection
                  onChange(item);
                  runImmediateValidation(item);
                  setShowHistoryDropdown(false);
                }}
                className="w-full text-left px-3 py-2 text-xs font-mono text-slate-200 hover:bg-cyan-500/10 hover:text-cyan-300 flex items-center justify-between transition-colors"
              >
                <span>{item}</span>
                <span className="text-[10px] text-slate-500">select ↵</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
