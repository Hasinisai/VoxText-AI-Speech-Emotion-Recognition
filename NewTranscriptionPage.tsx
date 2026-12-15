import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Mic,
  Upload,
  ArrowLeft,
  Square,
  Play,
  Pause,
  RotateCcw,
  FileAudio,
  AlertCircle,
  AlertTriangle,
  Loader2,
  Sparkles,
  Search,
  Settings2,
  Brain,
} from 'lucide-react';
import { api } from '../../services/api';
import { analyzeEmotionFromBlob, analyzeEmotionByStorageKey } from '../../services/emotionApi';
import { useToast } from '../../context/ToastContext';
import type { LanguageItem, ModelItem, ConfigResponse, TranscriptionResponse, EmotionResult } from '../../types';
import { AudioVisualizer } from '../../components/audio/AudioVisualizer';
import { Modal } from '../../components/ui/Modal';
import { EmotionPopup } from '../../components/emotion/EmotionPopup';

export const NewTranscriptionPage: React.FC = () => {
  const navigate = useNavigate();
  const { toast } = useToast();
  const [searchParams] = useSearchParams();

  // Mode: record or upload
  const initialMode = searchParams.get('mode') === 'upload' ? 'upload' : 'record';
  const [mode, setMode] = useState<'record' | 'upload'>(initialMode);

  // Common configuration
  const [projectTitle, setProjectTitle] = useState('');
  const [selectedLanguage, setSelectedLanguage] = useState('auto');
  const [selectedModel, setSelectedModel] = useState('small');
  const [includeTimestamps, setIncludeTimestamps] = useState(false);

  // Config data
  const [languages, setLanguages] = useState<LanguageItem[]>([]);
  const [models, setModels] = useState<ModelItem[]>([]);
  const [langSearch, setLangSearch] = useState('');
  const [showLangDropdown, setShowLangDropdown] = useState(false);

  // ---------------- RECORDING STATE ----------------
  const [isRecording, setIsRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [recordedBlob, setRecordedBlob] = useState<Blob | null>(null);
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null);
  const [showDiscardModal, setShowDiscardModal] = useState(false);
  const [micPermissionDenied, setMicPermissionDenied] = useState(false);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserNodeRef = useRef<AnalyserNode | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const timerRef = useRef<number | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const pollIntervalRef = useRef<number | null>(null);

  // Audio preview element ref for recorded audio
  const recordedAudioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // ---------------- UPLOAD STATE ----------------
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);
  const [uploadedAudioUrl, setUploadedAudioUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const uploadAudioPlayerRef = useRef<HTMLAudioElement | null>(null);

  // ---------------- PROCESSING STATE ----------------
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState('Preparing audio...');
  const [processingError, setProcessingError] = useState<string | null>(null);

  // ---------------- EMOTION STATE ----------------
  const [showEmotionPopup, setShowEmotionPopup] = useState(false);
  const [isAnalyzingEmotion, setIsAnalyzingEmotion] = useState(false);
  const [emotionResult, setEmotionResult] = useState<EmotionResult | null>(null);
  const [emotionError, setEmotionError] = useState<string | null>(null);
  // Storage key of the most recently completed transcription upload
  const [lastStorageKey, setLastStorageKey] = useState<string | null>(null);

  // Fetch languages & models configuration
  useEffect(() => {
    api.get<ConfigResponse>('/config')
      .then((res) => {
        setLanguages(res.data.languages);
        setModels(res.data.models);
      })
      .catch(() => {
        // Fallback default
        setLanguages([
          { code: 'auto', name: 'Auto-Detect Language' },
          { code: 'en', name: 'English' },
          { code: 'es', name: 'Spanish' },
          { code: 'fr', name: 'French' },
          { code: 'de', name: 'German' },
        ]);
      });
  }, []);

  // Cleanup media stream on unmount
  useEffect(() => {
    return () => {
      stopMediaStream();
      if (timerRef.current) clearInterval(timerRef.current);
      if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
      if (recordedAudioUrl) URL.revokeObjectURL(recordedAudioUrl);
      if (uploadedAudioUrl) URL.revokeObjectURL(uploadedAudioUrl);
    };
  }, []);

  const stopMediaStream = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      audioContextRef.current.close().catch(() => {});
      audioContextRef.current = null;
    }
  };

  // ---------------- RECORDING HANDLERS ----------------
  const startRecording = async () => {
    setMicPermissionDenied(false);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // AudioContext & AnalyserNode for visualizer
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const audioCtx = new AudioCtx();
      audioContextRef.current = audioCtx;
      const analyser = audioCtx.createAnalyser();
      analyser.fftSize = 128;
      analyserNodeRef.current = analyser;

      const source = audioCtx.createMediaStreamSource(stream);
      source.connect(analyser);

      // MediaRecorder
      const options = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? { mimeType: 'audio/webm;codecs=opus' }
        : undefined;

      const mediaRecorder = new MediaRecorder(stream, options);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];

      mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          chunksRef.current.push(e.data);
        }
      };

      mediaRecorder.onstop = () => {
        const mimeType = mediaRecorder.mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type: mimeType });
        setRecordedBlob(blob);
        const url = URL.createObjectURL(blob);
        setRecordedAudioUrl(url);
      };

      mediaRecorder.start(250); // collect chunks every 250ms
      setIsRecording(true);
      setIsPaused(false);
      setRecordingSeconds(0);

      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    } catch (err: any) {
      setMicPermissionDenied(true);
      toast.error('Microphone access was denied. Please allow microphone permissions or upload an audio file.');
    }
  };

  const pauseRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'recording') {
      mediaRecorderRef.current.pause();
      setIsPaused(true);
      if (timerRef.current) clearInterval(timerRef.current);
    }
  };

  const resumeRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === 'paused') {
      mediaRecorderRef.current.resume();
      setIsPaused(false);
      timerRef.current = window.setInterval(() => {
        setRecordingSeconds((prev) => prev + 1);
      }, 1000);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && isRecording) {
      mediaRecorderRef.current.stop();
      setIsRecording(false);
      setIsPaused(false);
      if (timerRef.current) clearInterval(timerRef.current);
      stopMediaStream();
    }
  };

  const confirmDiscardRecording = () => {
    setShowDiscardModal(false);
    setIsRecording(false);
    setIsPaused(false);
    setRecordedBlob(null);
    if (recordedAudioUrl) {
      URL.revokeObjectURL(recordedAudioUrl);
      setRecordedAudioUrl(null);
    }
    setRecordingSeconds(0);
    if (timerRef.current) clearInterval(timerRef.current);
    stopMediaStream();
  };

  // ---------------- UPLOAD HANDLERS ----------------
  const handleFileSelect = (file: File) => {
    const validExtensions = ['.wav', '.mp3', '.m4a', '.flac', '.ogg', '.webm', '.aac'];
    const ext = '.' + file.name.split('.').pop()?.toLowerCase();

    if (!validExtensions.includes(ext)) {
      toast.error(`Unsupported audio format (${ext}). Supported formats: WAV, MP3, M4A, FLAC, OGG, WebM.`);
      return;
    }

    if (file.size > 50 * 1024 * 1024) {
      toast.error('File exceeds the 50MB maximum upload limit.');
      return;
    }

    if (file.size === 0) {
      toast.error('Selected file is empty (0 bytes).');
      return;
    }

    setUploadedFile(file);
    if (uploadedAudioUrl) URL.revokeObjectURL(uploadedAudioUrl);
    const url = URL.createObjectURL(file);
    setUploadedAudioUrl(url);

    if (!projectTitle.trim()) {
      const nameWithoutExt = file.name.substring(0, file.name.lastIndexOf('.')) || file.name;
      setProjectTitle(nameWithoutExt);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  const clearUploadedFile = () => {
    setUploadedFile(null);
    if (uploadedAudioUrl) {
      URL.revokeObjectURL(uploadedAudioUrl);
      setUploadedAudioUrl(null);
    }
  };

  // ---------------- SUBMIT & PROCESS TRANSCRIPTION ----------------
  const handleStartTranscription = async () => {
    let fileToUpload: File | null = null;

    if (mode === 'record') {
      if (!recordedBlob) {
        toast.error('Please record your voice before starting transcription.');
        return;
      }
      const filename = `${projectTitle.trim() || 'Microphone_Recording'}.webm`;
      fileToUpload = new File([recordedBlob], filename, { type: recordedBlob.type || 'audio/webm' });
    } else {
      if (!uploadedFile) {
        toast.error('Please select an audio file before starting transcription.');
        return;
      }
      fileToUpload = uploadedFile;
    }

    setIsProcessing(true);
    setProcessingError(null);
    setProcessingStage('Uploading audio file...');

    const formData = new FormData();
    formData.append('file', fileToUpload);
    if (projectTitle.trim()) {
      formData.append('title', projectTitle.trim());
    }
    formData.append('language', selectedLanguage);
    formData.append('model_name', selectedModel);
    formData.append('include_timestamps', String(includeTimestamps));

    try {
      // 1. Submit job
      const res = await api.post<TranscriptionResponse>('/transcriptions', formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });

      const tx = res.data;
      setProcessingStage('Speech recognition in progress...');
      // Save the storage key so the emotion button can reuse the same upload
      setLastStorageKey(tx.audio_storage_key);

      // 2. Poll job status until completed — stored in ref so it's cleared on unmount
      pollIntervalRef.current = window.setInterval(async () => {
        try {
          const statusRes = await api.get<{ id: string; status: string; error_message?: string }>(
            `/transcriptions/${tx.id}/status`
          );

          if (statusRes.data.status === 'completed') {
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            setProcessingStage('Formatting transcript...');
            toast.success('Transcription completed successfully!');
            setTimeout(() => {
              navigate(`/app/transcription/${tx.id}`);
            }, 600);
          } else if (statusRes.data.status === 'failed') {
            if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
            setIsProcessing(false);
            const err = statusRes.data.error_message || 'Speech recognition failed.';
            setProcessingError(err);
            toast.error(err);
          } else if (statusRes.data.status === 'processing') {
            setProcessingStage('Neural model transcribing audio...');
          }
        } catch (pollErr) {
          if (pollIntervalRef.current) clearInterval(pollIntervalRef.current);
          setIsProcessing(false);
          setProcessingError('Lost connection to server during transcription.');
        }
      }, 1000);
    } catch (err: any) {
      setIsProcessing(false);
      const msg = err.response?.data?.detail || 'Failed to submit transcription job.';
      setProcessingError(msg);
      toast.error(msg);
    }
  };

  // ---------------- EMOTION ANALYSIS HANDLER ----------------
  const handleAnalyzeEmotion = async () => {
    if (isAnalyzingEmotion) return; // prevent duplicate requests

    setEmotionResult(null);
    setEmotionError(null);
    setIsAnalyzingEmotion(true);
    setShowEmotionPopup(true);

    try {
      let result: EmotionResult;

      if (lastStorageKey) {
        // Best path: reuse the server-side WAV that was already uploaded
        result = await analyzeEmotionByStorageKey(lastStorageKey);
      } else if (mode === 'record' && recordedBlob) {
        // Fall back to sending the recorded blob directly
        const filename = `${projectTitle.trim() || 'recording'}.webm`;
        result = await analyzeEmotionFromBlob(recordedBlob, filename);
      } else if (mode === 'upload' && uploadedFile) {
        result = await analyzeEmotionFromBlob(uploadedFile, uploadedFile.name);
      } else {
        throw new Error('No audio available for emotion analysis. Please record or upload audio first.');
      }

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
  };

  const formatTimer = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  };

  const filteredLangs = languages.filter(
    (l) =>
      l.name.toLowerCase().includes(langSearch.toLowerCase()) ||
      l.code.toLowerCase().includes(langSearch.toLowerCase())
  );

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="space-y-1">
          <Link
            to="/app"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Dashboard</span>
          </Link>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
            New Transcription
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Choose your audio source, configure speech recognition settings, and transcribe.
          </p>
        </div>
      </div>

      {/* Project Title Input */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm">
        <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          Project Title (Optional)
        </label>
        <input
          type="text"
          value={projectTitle}
          onChange={(e) => setProjectTitle(e.target.value)}
          placeholder="e.g., Weekly Team Sync, Lecture Notes, Interview #1"
          disabled={isProcessing}
          className="mt-1.5 w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-sm focus:ring-2 focus:ring-blue-500 focus:outline-none"
        />
      </div>

      {/* Input Mode Tabs */}
      <div className="flex items-center p-1 rounded-2xl bg-slate-200/70 dark:bg-slate-800/70 max-w-sm">
        <button
          onClick={() => {
            if (!isRecording && !isProcessing) setMode('record');
          }}
          disabled={isRecording || isProcessing}
          className={`flex-1 py-2 px-4 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
            mode === 'record'
              ? 'bg-white dark:bg-[#111827] text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>Record Audio</span>
        </button>
        <button
          onClick={() => {
            if (!isRecording && !isProcessing) setMode('upload');
          }}
          disabled={isRecording || isProcessing}
          className={`flex-1 py-2 px-4 rounded-xl text-sm font-semibold transition-all flex items-center justify-center gap-2 ${
            mode === 'upload'
              ? 'bg-white dark:bg-[#111827] text-blue-600 dark:text-blue-400 shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900'
          }`}
        >
          <Upload className="w-4 h-4" />
          <span>Upload Audio</span>
        </button>
      </div>

      {/* TAB A — RECORD AUDIO */}
      {mode === 'record' && (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm text-center">
          {micPermissionDenied && (
            <div className="mb-6 p-4 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/50 text-left flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 flex-shrink-0 mt-0.5" />
              <div className="text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <p className="font-semibold">Microphone Permission Blocked</p>
                <p>
                  Please enable microphone access in your browser’s site settings, or switch to the
                  “Upload Audio” tab to transcribe an existing file.
                </p>
              </div>
            </div>
          )}

          {!isRecording && !recordedBlob && (
            <div className="space-y-6 py-6">
              <div className="w-24 h-24 rounded-full bg-blue-50 dark:bg-blue-950/50 border-2 border-dashed border-blue-400 dark:border-blue-700/60 flex items-center justify-center mx-auto text-blue-600 dark:text-blue-400">
                <Mic className="w-10 h-10" />
              </div>
              <div className="space-y-1 max-w-sm mx-auto">
                <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                  Record your voice
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Your browser will request microphone permission. All recording and processing stays on your device.
                </p>
              </div>
              <button
                type="button"
                onClick={startRecording}
                className="px-6 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-semibold text-sm shadow-md shadow-blue-500/20 transition-all inline-flex items-center gap-2"
              >
                <Mic className="w-4 h-4" />
                <span>Start Recording</span>
              </button>
            </div>
          )}

          {/* ACTIVE RECORDING INTERFACE */}
          {isRecording && (
            <div className="space-y-6 py-4">
              <div className="flex items-center justify-center gap-2">
                <span className={`w-3 h-3 rounded-full ${isPaused ? 'bg-amber-500' : 'bg-rose-500 animate-ping'}`} />
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                  {isPaused ? 'Recording Paused' : 'Recording in Progress'}
                </span>
              </div>

              {/* Timer Display */}
              <div className="text-5xl font-mono font-bold tracking-tight text-slate-900 dark:text-white">
                {formatTimer(recordingSeconds)}
              </div>

              {/* Live Canvas Visualizer */}
              <div className="max-w-md mx-auto">
                <AudioVisualizer
                  analyserNode={analyserNodeRef.current}
                  isRecording={isRecording}
                  isPaused={isPaused}
                />
              </div>

              {/* Controls */}
              <div className="flex items-center justify-center gap-4 pt-2">
                {isPaused ? (
                  <button
                    type="button"
                    onClick={resumeRecording}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-2"
                  >
                    <Play className="w-4 h-4 text-blue-600" />
                    <span>Resume</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={pauseRecording}
                    className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors flex items-center gap-2"
                  >
                    <Pause className="w-4 h-4 text-amber-600" />
                    <span>Pause</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={stopRecording}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-sm font-semibold shadow-md transition-colors flex items-center gap-2"
                >
                  <Square className="w-4 h-4 fill-current" />
                  <span>Stop Recording</span>
                </button>

                <button
                  type="button"
                  onClick={() => setShowDiscardModal(true)}
                  className="px-4 py-2.5 rounded-xl text-slate-500 hover:text-rose-600 dark:hover:text-rose-400 text-sm font-medium transition-colors"
                >
                  Discard
                </button>
              </div>
            </div>
          )}

          {/* RECORDED AUDIO PREVIEW */}
          {!isRecording && recordedBlob && (
            <div className="space-y-6 py-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 max-w-md mx-auto space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
                  <span className="font-semibold text-slate-900 dark:text-white">Captured Recording</span>
                  <span>{formatTimer(recordingSeconds)}</span>
                </div>

                {recordedAudioUrl && (
                  <audio
                    ref={recordedAudioPlayerRef}
                    src={recordedAudioUrl}
                    controls
                    className="w-full h-10"
                  />
                )}

                {recordingSeconds < 2 && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-400 flex items-center justify-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Recording is very short. Transcription accuracy might be low.</span>
                  </p>
                )}
              </div>

              <div className="flex items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setShowDiscardModal(true)}
                  className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-rose-600 dark:text-slate-400 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Retake</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB B — UPLOAD AUDIO */}
      {mode === 'upload' && (
        <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm">
          {!uploadedFile ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-10 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/20'
                  : 'border-slate-300 dark:border-slate-700 hover:border-blue-400 hover:bg-slate-50/50 dark:hover:bg-slate-800/40'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".wav,.mp3,.m4a,.flac,.ogg,.webm,.aac"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileSelect(e.target.files[0]);
                  }
                }}
                className="hidden"
              />
              <div className="w-16 h-16 rounded-2xl bg-blue-50 dark:bg-blue-950/50 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center mb-4">
                <Upload className="w-8 h-8" />
              </div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                Upload an audio file
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 max-w-sm mx-auto">
                Drag and drop your audio here, or click to browse your files.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 text-xs font-medium text-slate-400 dark:text-slate-500">
                <span>Supported: WAV, MP3, M4A, FLAC, OGG, WebM (Max 50MB)</span>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center flex-shrink-0">
                    <FileAudio className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white truncate max-w-xs sm:max-w-md">
                      {uploadedFile.name}
                    </p>
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                      {(uploadedFile.size / (1024 * 1024)).toFixed(2)} MB • {uploadedFile.name.split('.').pop()?.toUpperCase()}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-300 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700"
                  >
                    Replace
                  </button>
                  <button
                    type="button"
                    onClick={clearUploadedFile}
                    className="px-3 py-1.5 text-xs font-medium text-rose-600 hover:text-rose-700 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40"
                  >
                    Remove
                  </button>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".wav,.mp3,.m4a,.flac,.ogg,.webm,.aac"
                    onChange={(e) => {
                      if (e.target.files && e.target.files[0]) {
                        handleFileSelect(e.target.files[0]);
                      }
                    }}
                    className="hidden"
                  />
                </div>
              </div>

              {uploadedAudioUrl && (
                <div className="p-3 rounded-xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800">
                  <audio
                    ref={uploadAudioPlayerRef}
                    src={uploadedAudioUrl}
                    controls
                    className="w-full h-10"
                  />
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CONFIGURATION PANEL */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
        <div className="flex items-center gap-2 pb-2 border-b border-slate-100 dark:border-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
          <Settings2 className="w-4 h-4 text-blue-600" />
          <span>Transcription Settings</span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Language Selector */}
          <div className="space-y-1.5 relative">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Spoken Language
            </label>
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowLangDropdown(!showLangDropdown)}
                disabled={isProcessing}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800 text-left text-sm flex items-center justify-between"
              >
                <span>
                  {languages.find((l) => l.code === selectedLanguage)?.name || 'Auto-Detect Language'}
                </span>
                <span className="text-xs text-slate-400 font-mono uppercase">{selectedLanguage}</span>
              </button>

              {showLangDropdown && (
                <div className="absolute left-0 right-0 top-12 z-30 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl p-2 max-h-60 overflow-y-auto">
                  <div className="relative mb-2">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Search language..."
                      value={langSearch}
                      onChange={(e) => setLangSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs bg-slate-50 dark:bg-slate-800 focus:outline-none"
                    />
                  </div>
                  <div className="space-y-0.5">
                    {filteredLangs.map((lang) => (
                      <button
                        key={lang.code}
                        type="button"
                        onClick={() => {
                          setSelectedLanguage(lang.code);
                          setShowLangDropdown(false);
                          setLangSearch('');
                        }}
                        className={`w-full px-2.5 py-1.5 text-left text-xs rounded-lg flex items-center justify-between ${
                          selectedLanguage === lang.code
                            ? 'bg-blue-50 text-blue-600 dark:bg-blue-950 font-semibold'
                            : 'hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        <span>{lang.name}</span>
                        <span className="font-mono text-[10px] text-slate-400 uppercase">
                          {lang.code}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Model Quality Selector */}
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Model Quality & Speed
            </label>
            <div className="grid grid-cols-3 gap-2">
              {models.map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setSelectedModel(m.id)}
                  disabled={isProcessing}
                  className={`p-2.5 rounded-xl border text-left text-xs transition-all ${
                    selectedModel === m.id
                      ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/40 text-blue-900 dark:text-blue-200 ring-2 ring-blue-500/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/40 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <p className="font-semibold truncate">{m.name.split(' ')[0]}</p>
                  <p className="text-[10px] text-slate-400 mt-0.5 truncate">
                    {m.id === 'tiny' ? 'Fastest' : m.id === 'base' ? 'Balanced' : 'High Acc'}
                  </p>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Timestamps Preference */}
        <div className="pt-2 flex items-center justify-between">
          <div>
            <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
              Extract Segment Timestamps
            </p>
            <p className="text-[11px] text-slate-500">
              Include per-phrase timing for seeking during audio playback.
            </p>
          </div>
          <input
            type="checkbox"
            checked={includeTimestamps}
            onChange={(e) => setIncludeTimestamps(e.target.checked)}
            className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
        </div>
      </div>

      {/* SUBMISSION & PROCESSING CARD */}
      <div className="p-6 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 shadow-sm">
        {processingError && (
          <div className="mb-4 p-4 rounded-xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900/60 flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 flex-shrink-0 mt-0.5" />
            <div className="text-xs text-rose-800 dark:text-rose-200">
              <p className="font-semibold">Transcription Error</p>
              <p className="mt-0.5">{processingError}</p>
            </div>
          </div>
        )}

        {isProcessing ? (
          <div className="space-y-4 py-3 text-center">
            <div className="w-12 h-12 rounded-full bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 mx-auto flex items-center justify-center">
              <Loader2 className="w-6 h-6 animate-spin" />
            </div>
            <div>
              <p className="text-sm font-semibold text-slate-900 dark:text-white">
                {processingStage}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                Using local neural model ({selectedModel}). This usually takes a few seconds.
              </p>
            </div>
            {/* Animated indeterminate bar */}
            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden max-w-md mx-auto">
              <div className="h-full bg-blue-600 rounded-full animate-pulse w-3/5 mx-auto" />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            {/* Analyze Voice Emotion button — shown when audio is ready */}
            {(recordedBlob || uploadedFile || lastStorageKey) && (
              <button
                type="button"
                onClick={handleAnalyzeEmotion}
                disabled={isProcessing || isAnalyzingEmotion}
                aria-label="Analyze the emotion in your voice"
                className="w-full py-3 px-4 rounded-xl text-sm font-semibold text-violet-700 dark:text-violet-300 bg-violet-50 dark:bg-violet-950/40 hover:bg-violet-100 dark:hover:bg-violet-900/40 border border-violet-200 dark:border-violet-800 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
              >
                <Brain className="w-4 h-4" />
                <span>Analyze Voice Emotion</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleStartTranscription}
              disabled={
                isProcessing ||
                (mode === 'record' && !recordedBlob) ||
                (mode === 'upload' && !uploadedFile)
              }
              className="w-full py-3.5 px-4 rounded-xl text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 shadow-md shadow-blue-500/25 transition-all disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              <Sparkles className="w-4 h-4" />
              <span>Transcribe Audio</span>
            </button>
          </div>
        )}
      </div>

      {/* Discard Confirmation Modal */}
      <Modal
        isOpen={showDiscardModal}
        onClose={() => setShowDiscardModal(false)}
        onConfirm={confirmDiscardRecording}
        title="Discard Recording?"
        description="Are you sure you want to discard this recording? The captured audio will be removed."
        confirmText="Discard Recording"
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
