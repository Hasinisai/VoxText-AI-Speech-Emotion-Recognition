import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  Copy,
  Download,
  Save,
  Search,
  Trash2,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  ChevronUp,
  ChevronDown,
  Brain,
} from 'lucide-react';
import { api } from '../../services/api';
import { analyzeEmotionByStorageKey } from '../../services/emotionApi';
import { useToast } from '../../context/ToastContext';
import type { Transcription, Segment, EmotionResult } from '../../types';
import { Modal } from '../../components/ui/Modal';
import { EmotionPopup } from '../../components/emotion/EmotionPopup';

export const TranscriptionEditorPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { toast } = useToast();

  const [transcription, setTranscription] = useState<Transcription | null>(null);
  const [loading, setLoading] = useState(true);
  const [editedText, setEditedText] = useState('');
  const [projectTitle, setProjectTitle] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error'>('saved');

  // Segments for timestamp jumping
  const [segments, setSegments] = useState<Segment[]>([]);

  // Audio player state
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [audioDuration, setAudioDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState<number>(1);

  // Search in transcript state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMatches, setSearchMatches] = useState<number[]>([]);
  const [activeMatchIndex, setActiveMatchIndex] = useState(0);

  // Clear modal
  const [showClearModal, setShowClearModal] = useState(false);

  // Autosave timer
  const autosaveTimerRef = useRef<number | null>(null);

  // Textarea ref for search navigation
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  // Emotion analysis state
  const [showEmotionPopup, setShowEmotionPopup] = useState(false);
  const [isAnalyzingEmotion, setIsAnalyzingEmotion] = useState(false);
  const [emotionResult, setEmotionResult] = useState<EmotionResult | null>(null);
  const [emotionError, setEmotionError] = useState<string | null>(null);

  const fetchTranscription = useCallback(async () => {
    if (!id) return;
    try {
      setLoading(true);
      const res = await api.get<Transcription>(`/transcriptions/${id}`);
      setTranscription(res.data);
      setProjectTitle(res.data.title);
      setEditedText(res.data.edited_transcript || res.data.original_transcript || '');
      setSaveStatus('saved');

      if (res.data.segments_json) {
        try {
          const parsed = JSON.parse(res.data.segments_json);
          setSegments(parsed);
        } catch {
          setSegments([]);
        }
      }
    } catch (err: any) {
      toast.error('Could not load transcription project.');
      navigate('/app');
    } finally {
      setLoading(false);
    }
  }, [id, navigate, toast]);

  useEffect(() => {
    fetchTranscription();
  }, [fetchTranscription]);

  // Debounced Autosave (2.0s)
  const triggerSave = useCallback(
    async (textToSave: string, titleToSave: string) => {
      if (!id) return;
      setSaveStatus('saving');
      try {
        const res = await api.patch<Transcription>(`/transcriptions/${id}`, {
          title: titleToSave,
          edited_transcript: textToSave,
        });
        setTranscription(res.data);
        setSaveStatus('saved');
      } catch {
        setSaveStatus('error');
        toast.error('Failed to autosave changes. Your edits are still in the editor.');
      }
    },
    [id, toast]
  );

  const handleTextChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setEditedText(val);
    setSaveStatus('unsaved');

    if (autosaveTimerRef.current) {
      clearTimeout(autosaveTimerRef.current);
    }

    autosaveTimerRef.current = window.setTimeout(() => {
      triggerSave(val, projectTitle);
    }, 2000);
  };

  const handleTitleBlur = () => {
    if (projectTitle !== transcription?.title) {
      triggerSave(editedText, projectTitle);
    }
  };

  const handleManualSave = () => {
    if (autosaveTimerRef.current) clearTimeout(autosaveTimerRef.current);
    triggerSave(editedText, projectTitle);
    toast.success('Changes saved successfully.');
  };

  // ---------------- TOOLBAR ACTIONS ----------------
  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(editedText);
      toast.success('Transcript copied to clipboard!');
    } catch {
      toast.error('Failed to copy to clipboard.');
    }
  };

  const handleDownload = (format: 'txt' | 'docx' | 'pdf') => {
    if (!id) return;
    window.open(`/api/v1/transcriptions/${id}/download?format=${format}`, '_blank');
  };

  const confirmClearText = () => {
    setEditedText('');
    setSaveStatus('unsaved');
    triggerSave('', projectTitle);
    setShowClearModal(false);
    toast.info('Transcript editor cleared.');
  };

  // ---------------- AUDIO CONTROLS ----------------
  const togglePlayAudio = () => {
    if (!audioRef.current) return;
    if (isPlaying) {
      audioRef.current.pause();
    } else {
      audioRef.current.play();
    }
    setIsPlaying(!isPlaying);
  };

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!audioRef.current) return;
    const time = parseFloat(e.target.value);
    audioRef.current.currentTime = time;
    setCurrentTime(time);
  };

  const changePlaybackRate = (rate: number) => {
    if (audioRef.current) {
      audioRef.current.playbackRate = rate;
      setPlaybackRate(rate);
    }
  };

  const jumpToTime = (seconds: number) => {
    if (audioRef.current) {
      audioRef.current.currentTime = seconds;
      setCurrentTime(seconds);
      if (!isPlaying) {
        audioRef.current.play();
        setIsPlaying(true);
      }
    }
  };

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60);
    const s = Math.floor(secs % 60);
    return `${m < 10 ? '0' : ''}${m}:${s < 10 ? '0' : ''}${s}`;
  };

  // ---------------- SEARCH LOGIC ----------------
  useEffect(() => {
    if (!searchQuery.trim() || !editedText) {
      setSearchMatches([]);
      setActiveMatchIndex(0);
      return;
    }

    const query = searchQuery.toLowerCase();
    const textLower = editedText.toLowerCase();
    const indices: number[] = [];
    let pos = textLower.indexOf(query);

    while (pos !== -1) {
      indices.push(pos);
      pos = textLower.indexOf(query, pos + 1);
    }

    setSearchMatches(indices);
    setActiveMatchIndex(0);
    // Navigate to first match immediately
    if (indices.length > 0 && textareaRef.current) {
      textareaRef.current.focus();
      textareaRef.current.setSelectionRange(indices[0], indices[0] + query.length);
    }
  }, [searchQuery, editedText]);

  const navigateToMatch = (index: number) => {
    if (!textareaRef.current || searchMatches.length === 0) return;
    const matchStart = searchMatches[index];
    textareaRef.current.focus();
    textareaRef.current.setSelectionRange(matchStart, matchStart + searchQuery.length);
    // Scroll textarea to show the match
    const linesBefore = editedText.substring(0, matchStart).split('\n').length;
    const lineHeight = 24; // approximate px per line
    textareaRef.current.scrollTop = Math.max(0, (linesBefore - 3) * lineHeight);
  };

  const navigateNextMatch = () => {
    if (searchMatches.length === 0) return;
    const next = (activeMatchIndex + 1) % searchMatches.length;
    setActiveMatchIndex(next);
    navigateToMatch(next);
  };

  const navigatePrevMatch = () => {
    if (searchMatches.length === 0) return;
    const prev = (activeMatchIndex - 1 + searchMatches.length) % searchMatches.length;
    setActiveMatchIndex(prev);
    navigateToMatch(prev);
  };

  const wordCount = editedText.trim() ? editedText.trim().split(/\s+/).length : 0;
  const charCount = editedText.length;

  // ---------------- EMOTION ANALYSIS ----------------
  const handleAnalyzeEmotion = useCallback(async () => {
    if (!transcription || isAnalyzingEmotion) return;
    setEmotionResult(null);
    setEmotionError(null);
    setIsAnalyzingEmotion(true);
    setShowEmotionPopup(true);
    try {
      const result = await analyzeEmotionByStorageKey(transcription.audio_storage_key);
      setEmotionResult(result);
    } catch (err: any) {
      const msg =
        err?.response?.data?.detail ||
        err?.message ||
        'Emotion analysis failed. Please try again.';
      setEmotionError(msg);
    } finally {
      setIsAnalyzingEmotion(false);
    }
  }, [transcription, isAnalyzingEmotion]);

  if (loading) {
    return (
      <div className="py-24 text-center space-y-3">
        <Loader2 className="w-8 h-8 animate-spin text-blue-600 mx-auto" />
        <p className="text-sm text-slate-500">Loading transcript document...</p>
      </div>
    );
  }

  if (!transcription) return null;

  return (
    <div className="max-w-6xl mx-auto space-y-6">
      {/* Top Breadcrumb & Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            to="/app"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            title="Back to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              onBlur={handleTitleBlur}
              className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white bg-transparent border-b border-transparent hover:border-slate-300 dark:hover:border-slate-700 focus:border-blue-500 focus:outline-none transition-colors px-1"
            />
          </div>
        </div>

        {/* Save Status Pill */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleAnalyzeEmotion}
            disabled={isAnalyzingEmotion}
            aria-label="Analyze voice emotion"
            title="Analyze vocal emotion from this recording"
            className="px-3 py-1.5 rounded-xl text-xs font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 border border-violet-200 dark:border-violet-800 transition-all disabled:opacity-40 flex items-center gap-1.5"
          >
            {isAnalyzingEmotion ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Brain className="w-3.5 h-3.5" />
            )}
            <span>{isAnalyzingEmotion ? 'Analysing…' : 'Analyze Emotion'}</span>
          </button>

          <div className="flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
            {saveStatus === 'saved' && (
              <>
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" />
                <span>Saved</span>
              </>
            )}
            {saveStatus === 'saving' && (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-500" />
                <span>Saving...</span>
              </>
            )}
            {saveStatus === 'unsaved' && (
              <>
                <span className="w-2 h-2 rounded-full bg-amber-500" />
                <span>Unsaved changes</span>
              </>
            )}
            {saveStatus === 'error' && (
              <>
                <AlertCircle className="w-3.5 h-3.5 text-rose-500" />
                <span>Save failed</span>
              </>
            )}
          </div>
        </div>
      </div>

      {/* Metadata Bar */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500 dark:text-slate-400 bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 px-4 py-2.5 rounded-xl shadow-sm">
        <span>File: <strong className="text-slate-700 dark:text-slate-200">{transcription.original_filename}</strong></span>
        <span>•</span>
        <span>Language: <strong className="text-slate-700 dark:text-slate-200 capitalize">{transcription.detected_language || transcription.selected_language}</strong></span>
        <span>•</span>
        <span>Duration: <strong className="text-slate-700 dark:text-slate-200">{formatTime(transcription.audio_duration_seconds || 0)}</strong></span>
        <span>•</span>
        <span>Words: <strong className="text-slate-700 dark:text-slate-200">{wordCount}</strong></span>
        <span>•</span>
        <span>Characters: <strong className="text-slate-700 dark:text-slate-200">{charCount}</strong></span>
      </div>

      {/* Main Two-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left Column: Audio Player & Timestamps */}
        <div className="lg:col-span-4 space-y-4">
          <div className="p-5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-4 sticky top-24">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                Original Audio
              </span>
              <div className="flex items-center gap-1">
                {[1, 1.25, 1.5].map((rate) => (
                  <button
                    key={rate}
                    onClick={() => changePlaybackRate(rate)}
                    className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors ${
                      playbackRate === rate
                        ? 'bg-blue-600 text-white'
                        : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {rate}x
                  </button>
                ))}
              </div>
            </div>

            {/* Hidden audio element streaming from backend */}
            <audio
              ref={audioRef}
              src={`/api/v1/transcriptions/${transcription.id}/audio`}
              onTimeUpdate={() => {
                if (audioRef.current) setCurrentTime(audioRef.current.currentTime);
              }}
              onLoadedMetadata={() => {
                if (audioRef.current) setAudioDuration(audioRef.current.duration);
              }}
              onEnded={() => setIsPlaying(false)}
            />

            {/* Seek Bar */}
            <div className="space-y-1">
              <input
                type="range"
                min={0}
                max={audioDuration || 1}
                step={0.1}
                value={currentTime}
                onChange={handleSeek}
                className="w-full accent-blue-600 cursor-pointer"
              />
              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                <span>{formatTime(currentTime)}</span>
                <span>{formatTime(audioDuration)}</span>
              </div>
            </div>

            {/* Play/Pause & Restart Button */}
            <div className="flex items-center justify-center gap-4 pt-1">
              <button
                onClick={() => jumpToTime(0)}
                className="p-2 rounded-xl text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                title="Restart"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
              <button
                onClick={togglePlayAudio}
                className="w-12 h-12 rounded-full bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white flex items-center justify-center shadow-md shadow-blue-500/25 transition-all"
                aria-label={isPlaying ? 'Pause' : 'Play'}
              >
                {isPlaying ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 ml-0.5" />}
              </button>
            </div>

            {/* Timestamps Segment Jump List */}
            {segments.length > 0 && (
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider block">
                  Click Timestamp to Jump
                </span>
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1 text-xs">
                  {segments.map((seg) => (
                    <button
                      key={seg.id}
                      onClick={() => jumpToTime(seg.start)}
                      className={`w-full text-left p-1.5 rounded-lg flex items-start gap-2 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors ${
                        currentTime >= seg.start && currentTime <= seg.end
                          ? 'bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-medium'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      <span className="font-mono text-[10px] text-blue-600 dark:text-blue-400 mt-0.5">
                        {formatTime(seg.start)}
                      </span>
                      <span className="truncate flex-1">{seg.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Column: Transcript Document Editor */}
        <div className="lg:col-span-8 space-y-3">
          {/* Editor Action Toolbar */}
          <div className="p-2.5 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={handleCopyText}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5"
                title="Copy text to clipboard"
              >
                <Copy className="w-3.5 h-3.5 text-slate-500" />
                <span>Copy</span>
              </button>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={() => handleDownload('txt')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5"
                title="Download plain text (.txt)"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>TXT</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownload('docx')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5"
                title="Download Microsoft Word (.docx)"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>DOCX</span>
              </button>

              <button
                type="button"
                onClick={() => handleDownload('pdf')}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors flex items-center gap-1.5"
                title="Download PDF document (.pdf)"
              >
                <Download className="w-3.5 h-3.5 text-slate-500" />
                <span>PDF</span>
              </button>

              <div className="h-4 w-px bg-slate-200 dark:bg-slate-700 mx-1" />

              <button
                type="button"
                onClick={() => setIsSearchOpen(!isSearchOpen)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors flex items-center gap-1.5 ${
                  isSearchOpen
                    ? 'bg-blue-50 text-blue-600 dark:bg-blue-950 dark:text-blue-300'
                    : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
                title="Find in transcript"
              >
                <Search className="w-3.5 h-3.5 text-slate-500" />
                <span>Find</span>
              </button>

              <button
                type="button"
                onClick={() => setShowClearModal(true)}
                className="px-3 py-1.5 rounded-lg text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition-colors flex items-center gap-1.5"
                title="Clear transcript text"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleManualSave}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 shadow-sm transition-all flex items-center gap-1.5 ml-auto"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Changes</span>
            </button>
          </div>

          {/* Search Dropdown Bar */}
          {isSearchOpen && (
            <div className="p-3 rounded-xl bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center gap-3 text-xs animate-in fade-in">
              <Search className="w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Find in transcript..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                autoFocus
                className="flex-1 bg-white dark:bg-slate-900 px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <span className="text-slate-500 font-mono text-[11px] whitespace-nowrap">
                {searchMatches.length > 0
                  ? `${activeMatchIndex + 1} of ${searchMatches.length} matches`
                  : searchQuery
                  ? '0 matches'
                  : ''}
              </span>
              {searchMatches.length > 0 && (
                <div className="flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={navigatePrevMatch}
                    title="Previous match"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                  >
                    <ChevronUp className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={navigateNextMatch}
                    title="Next match"
                    className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-600 dark:text-slate-300 transition-colors"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
              <button
                onClick={() => setIsSearchOpen(false)}
                className="p-1 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Document Container */}
          <div className="rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm p-6 sm:p-8 min-h-[480px] flex flex-col">
            <textarea
              ref={textareaRef}
              value={editedText}
              onChange={handleTextChange}
              placeholder="Your transcript text will appear here. Start typing to make edits..."
              className="w-full flex-1 min-h-[400px] resize-y bg-transparent text-slate-900 dark:text-slate-100 text-base leading-relaxed focus:outline-none font-sans"
              spellCheck="true"
            />
          </div>
        </div>
      </div>

      {/* Clear Text Confirmation Modal */}
      <Modal
        isOpen={showClearModal}
        onClose={() => setShowClearModal(false)}
        onConfirm={confirmClearText}
        title="Clear Transcript Content?"
        description="Are you sure you want to clear the editor? Your original AI transcription is preserved in the database if you ever need to restore it."
        confirmText="Clear Editor"
        variant="danger"
      />

      {/* Emotion Analysis Popup */}
      <EmotionPopup
        isOpen={showEmotionPopup}
        onClose={() => setShowEmotionPopup(false)}
        onAnalyzeAgain={handleAnalyzeEmotion}
        isLoading={isAnalyzingEmotion}
        result={emotionResult}
        error={emotionError}
      />
    </div>
  );
};
