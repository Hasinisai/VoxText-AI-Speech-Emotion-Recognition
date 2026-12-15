import React, { useEffect, useCallback } from 'react';
import { X, RotateCcw, AlertTriangle, Info } from 'lucide-react';
import type { EmotionResult } from '../../types';

// ---------------------------------------------------------------------------
// Confidence bar color helper
// ---------------------------------------------------------------------------
function confidenceColor(confidence: number): string {
  if (confidence >= 0.70) return 'bg-emerald-500';
  if (confidence >= 0.40) return 'bg-amber-500';
  return 'bg-rose-500';
}

// ---------------------------------------------------------------------------
// Probability bar for the 8-class breakdown
// ---------------------------------------------------------------------------
function ProbabilityBar({ label, value, isTop }: { label: string; value: number; isTop: boolean }) {
  const pct = Math.round(value * 100);
  return (
    <div className="flex items-center gap-2 text-xs">
      <span
        className={`w-20 text-right font-medium capitalize shrink-0 ${
          isTop ? 'text-slate-900 dark:text-white' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        {label}
      </span>
      <div className="flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
        <div
          className={`h-full rounded-full transition-all ${isTop ? 'bg-blue-500' : 'bg-slate-400 dark:bg-slate-600'}`}
          style={{ width: `${pct}%` }}
        />
      </div>
      <span
        className={`w-9 text-right tabular-nums shrink-0 ${
          isTop ? 'text-slate-800 dark:text-slate-200 font-semibold' : 'text-slate-400 dark:text-slate-500'
        }`}
      >
        {pct}%
      </span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// EmotionPopup props
// ---------------------------------------------------------------------------
interface EmotionPopupProps {
  /** Whether the popup is visible */
  isOpen: boolean;
  /** Called when the user clicks Close or presses Escape */
  onClose: () => void;
  /** Called when the user clicks "Analyze Again" */
  onAnalyzeAgain: () => void;
  /** True while the API call is in-flight */
  isLoading: boolean;
  /** The result returned by the emotion API, or null while loading/on error */
  result: EmotionResult | null;
  /** Human-readable error message, or null when no error */
  error: string | null;
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export const EmotionPopup: React.FC<EmotionPopupProps> = ({
  isOpen,
  onClose,
  onAnalyzeAgain,
  isLoading,
  result,
  error,
}) => {
  // Keyboard close
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isLoading) onClose();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, isLoading, onClose]);

  // Lock body scroll when open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  const handleBackdropClick = useCallback(
    (e: React.MouseEvent<HTMLDivElement>) => {
      if (!isLoading && e.target === e.currentTarget) onClose();
    },
    [isLoading, onClose]
  );

  if (!isOpen) return null;

  // Sort probabilities high → low for display
  const sortedProbs = result
    ? Object.entries(result.probabilities).sort(([, a], [, b]) => b - a)
    : [];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
      onClick={handleBackdropClick}
      role="dialog"
      aria-modal="true"
      aria-labelledby="emotion-popup-title"
      aria-describedby="emotion-popup-desc"
    >
      <div className="w-full max-w-md bg-white dark:bg-[#111827] rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden animate-in zoom-in-95 duration-200">

        {/* ---- Header ---- */}
        <div className="flex items-center justify-between px-5 pt-5 pb-3 border-b border-slate-100 dark:border-slate-800">
          <h3
            id="emotion-popup-title"
            className="text-base font-semibold text-slate-900 dark:text-white"
          >
            What does your voice express?
          </h3>
          <button
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close emotion popup"
            className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* ---- Body ---- */}
        <div className="px-5 py-5 space-y-5 max-h-[80vh] overflow-y-auto">

          {/* --- Loading state --- */}
          {isLoading && (
            <div className="flex flex-col items-center gap-4 py-8" aria-live="polite" aria-busy="true">
              <div className="w-16 h-16 rounded-full bg-blue-50 dark:bg-blue-950/50 flex items-center justify-center">
                <div className="w-8 h-8 border-4 border-blue-500 border-t-transparent rounded-full animate-spin" />
              </div>
              <div className="text-center space-y-1">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Analysing vocal patterns…
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Running the SER model on your audio
                </p>
              </div>
            </div>
          )}

          {/* --- Error state --- */}
          {!isLoading && error && (
            <div className="flex flex-col items-center gap-4 py-6" role="alert">
              <div className="w-16 h-16 rounded-full bg-rose-50 dark:bg-rose-950/50 flex items-center justify-center text-rose-500">
                <AlertTriangle className="w-8 h-8" />
              </div>
              <div className="text-center space-y-1 max-w-xs">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  Analysis failed
                </p>
                <p className="text-xs text-rose-600 dark:text-rose-400">{error}</p>
              </div>
            </div>
          )}

          {/* --- Result state --- */}
          {!isLoading && result && !error && (
            <>
              {/* Primary emotion card */}
              <div className="flex flex-col items-center gap-2 py-4 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800">
                {/* Emoji */}
                <span
                  className="text-6xl select-none"
                  role="img"
                  aria-label={result.wheel_label}
                >
                  {result.emoji}
                </span>

                {/* Label */}
                <p className="text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
                  {result.wheel_label}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 capitalize">
                  Detected vocal pattern: <span className="font-medium">{result.emotion}</span>
                </p>

                {/* Confidence */}
                <div className="w-full max-w-xs mt-2 space-y-1 px-4">
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                    <span>Confidence</span>
                    <span
                      className={`font-semibold tabular-nums ${
                        result.is_low_confidence
                          ? 'text-amber-600 dark:text-amber-400'
                          : 'text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      {Math.round(result.confidence * 100)}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${confidenceColor(result.confidence)}`}
                      style={{ width: `${Math.round(result.confidence * 100)}%` }}
                    />
                  </div>
                  {result.is_low_confidence && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center gap-1 mt-1">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      Low confidence — result may be uncertain
                    </p>
                  )}
                </div>
              </div>

              {/* Emotion wheel family */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Emotion Family · {result.family}
                </p>
                <div className="flex flex-wrap gap-2">
                  {result.family_emotions.map((emo) => (
                    <span
                      key={emo}
                      className={`px-3 py-1 rounded-full text-xs font-medium border ${
                        emo === result.wheel_label
                          ? 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border-blue-300 dark:border-blue-700'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      {emo}
                    </span>
                  ))}
                </div>
              </div>

              {/* Related blends (clearly labelled as possibilities) */}
              {result.related_blends.length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Info className="w-3.5 h-3.5 text-slate-400" />
                    Related wheel emotions
                    <span className="normal-case font-normal text-slate-400">(unconfirmed possibilities)</span>
                  </p>
                  <div className="flex flex-col gap-1">
                    {result.related_blends.map((blend) => (
                      <p
                        key={blend}
                        className="text-xs text-slate-500 dark:text-slate-400 pl-2 border-l-2 border-slate-200 dark:border-slate-700"
                      >
                        {blend}
                      </p>
                    ))}
                  </div>
                </div>
              )}

              {/* Probability breakdown */}
              <div className="space-y-2">
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  All class probabilities
                </p>
                <div className="space-y-1.5">
                  {sortedProbs.map(([label, value]) => (
                    <ProbabilityBar
                      key={label}
                      label={label}
                      value={value}
                      isTop={label === result.emotion}
                    />
                  ))}
                </div>
              </div>

              {/* Disclaimer */}
              <div
                id="emotion-popup-desc"
                className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/50 flex items-start gap-2"
                role="note"
              >
                <Info className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <p className="text-[11px] text-amber-800 dark:text-amber-300 leading-relaxed">
                  {result.disclaimer}
                </p>
              </div>
            </>
          )}
        </div>

        {/* ---- Footer ---- */}
        <div className="px-5 pb-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={onAnalyzeAgain}
            disabled={isLoading}
            aria-label="Run emotion analysis again"
            className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-xl transition-colors disabled:opacity-40 flex items-center gap-1.5"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Analyze Again
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={isLoading}
            aria-label="Close emotion popup"
            className="px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-sm transition-all disabled:opacity-40"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
};

