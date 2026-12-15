import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mic,
  Upload,
  Cpu,
  FileText,
  Download,
  ShieldCheck,
  ArrowRight,
  Play,
  Pause,
  CheckCircle2,
  ChevronDown,
  Globe,
  Sparkles,
  Search,
} from 'lucide-react';

export const LandingPage: React.FC = () => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeFaq, setActiveFaq] = useState<number | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(true);
  const [langSearch, setLangSearch] = useState('');

  const sampleLanguages = [
    { code: 'en', name: 'English' },
    { code: 'es', name: 'Spanish' },
    { code: 'fr', name: 'French' },
    { code: 'de', name: 'German' },
    { code: 'hi', name: 'Hindi' },
    { code: 'zh', name: 'Chinese' },
    { code: 'ja', name: 'Japanese' },
    { code: 'ar', name: 'Arabic' },
    { code: 'pt', name: 'Portuguese' },
    { code: 'ru', name: 'Russian' },
    { code: 'it', name: 'Italian' },
    { code: 'nl', name: 'Dutch' },
    { code: 'ko', name: 'Korean' },
    { code: 'tr', name: 'Turkish' },
    { code: 'pl', name: 'Polish' },
    { code: 'sv', name: 'Swedish' },
    { code: 'ta', name: 'Tamil' },
    { code: 'te', name: 'Telugu' },
    { code: 'vi', name: 'Vietnamese' },
    { code: 'uk', name: 'Ukrainian' },
  ];

  const filteredLangs = sampleLanguages.filter(
    (l) =>
      l.name.toLowerCase().includes(langSearch.toLowerCase()) ||
      l.code.toLowerCase().includes(langSearch.toLowerCase())
  );

  const faqs = [
    {
      q: 'How do I record my voice?',
      a: 'Click "Start Recording" in the New Transcription workspace. Your browser will prompt for microphone permission. Once granted, speak into your mic, pause or resume as needed, and click stop to review and transcribe.',
    },
    {
      q: 'Can I upload an existing recording?',
      a: 'Yes. Switch to the "Upload Audio" tab to drag and drop or browse files from your computer. VoxText supports common formats including WAV, MP3, M4A, FLAC, OGG, and WebM.',
    },
    {
      q: 'Which audio formats are supported?',
      a: 'VoxText supports WAV, MP3, M4A, FLAC, OGG, AAC, and WebM. File sizes up to 50MB are accepted for fast local transcription.',
    },
    {
      q: 'Can I edit the generated text?',
      a: 'Absolutely. Every transcription opens in an editable document editor. You can alter words, adjust punctuation, format paragraphs, and your edits will be automatically saved to your account.',
    },
    {
      q: 'Where are my transcripts stored?',
      a: 'Transcripts and metadata are stored in your private local SQLite database on your server. Only authenticated users can access their own projects.',
    },
    {
      q: 'Does transcription require an internet connection?',
      a: 'VoxText utilizes local Whisper neural models powered by faster-whisper. Once the model weights are downloaded on first run, inference runs completely locally on your hardware without transmitting audio to external cloud APIs.',
    },
    {
      q: 'Is my audio shared with other users?',
      a: 'Never. VoxText implements strict user data isolation at both database and filesystem levels. Each account only has access to its own audio recordings and transcripts.',
    },
  ];

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100 flex flex-col font-sans transition-colors duration-150">
      {/* Navigation */}
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-[#0B1220]/80 backdrop-blur-md border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          {/* Logo */}
          <Link to="/" className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 flex items-center justify-center text-white shadow-md shadow-blue-500/20">
              <Mic className="w-5 h-5" />
            </div>
            <span className="font-bold text-xl tracking-tight text-slate-900 dark:text-white">
              Vox<span className="text-blue-600 dark:text-blue-500">Text</span>
            </span>
          </Link>

          {/* Desktop Nav Links */}
          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#features" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              How It Works
            </a>
            <a href="#languages" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              Supported Languages
            </a>
            <a href="#faq" className="hover:text-blue-600 dark:hover:text-blue-400 transition-colors">
              FAQ
            </a>
          </nav>

          {/* Auth Actions */}
          <div className="hidden md:flex items-center gap-4">
            <Link
              to="/login"
              className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:text-blue-600 transition-colors"
            >
              Log In
            </Link>
            <Link
              to="/register"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-sm transition-all flex items-center gap-1.5"
            >
              <span>Get Started</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>

          {/* Mobile Menu Toggle */}
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-lg text-slate-600 dark:text-slate-300"
            aria-label="Toggle navigation menu"
          >
            <span className="sr-only">Toggle navigation</span>
            <div className="w-6 h-5 flex flex-col justify-between">
              <span className="h-0.5 w-full bg-current rounded-full" />
              <span className="h-0.5 w-full bg-current rounded-full" />
              <span className="h-0.5 w-full bg-current rounded-full" />
            </div>
          </button>
        </div>

        {/* Mobile Dropdown */}
        {mobileMenuOpen && (
          <div className="md:hidden border-b border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] px-4 pt-2 pb-4 space-y-3">
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-slate-700 dark:text-slate-200 font-medium"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-slate-700 dark:text-slate-200 font-medium"
            >
              How It Works
            </a>
            <a
              href="#languages"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-slate-700 dark:text-slate-200 font-medium"
            >
              Supported Languages
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm text-slate-700 dark:text-slate-200 font-medium"
            >
              FAQ
            </a>
            <div className="pt-2 flex flex-col gap-2">
              <Link
                to="/login"
                className="w-full text-center py-2 text-sm font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-xl"
              >
                Log In
              </Link>
              <Link
                to="/register"
                className="w-full text-center py-2 text-sm font-medium text-white bg-blue-600 rounded-xl"
              >
                Get Started
              </Link>
            </div>
          </div>
        )}
      </header>

      {/* Hero Section */}
      <section className="relative overflow-hidden pt-12 pb-20 lg:pt-20 lg:pb-28">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            {/* Left Column */}
            <div className="lg:col-span-7 space-y-6 text-center lg:text-left">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 dark:bg-blue-950/60 border border-blue-200/60 dark:border-blue-900/40 text-blue-700 dark:text-blue-300 text-xs font-semibold uppercase tracking-wider">
                <Sparkles className="w-3.5 h-3.5" />
                <span>AI-Powered Speech Recognition</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.15]">
                Turn your voice into{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 to-indigo-600 dark:from-blue-400 dark:to-indigo-400">
                  editable text.
                </span>
              </h1>

              <p className="text-lg text-slate-600 dark:text-slate-300 max-w-2xl mx-auto lg:mx-0 leading-relaxed font-normal">
                Record your voice through your device microphone or upload audio files to generate
                accurate, punctuation-aware transcripts in seconds. Edit, format, and export directly to TXT, Word, or PDF.
              </p>

              <div className="pt-2 flex flex-col sm:flex-row items-center justify-center lg:justify-start gap-4">
                <Link
                  to="/app/new"
                  className="w-full sm:w-auto px-6 py-3.5 text-base font-semibold text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-xl shadow-lg shadow-blue-500/25 transition-all flex items-center justify-center gap-2"
                >
                  <Mic className="w-5 h-5" />
                  <span>Start Transcribing</span>
                </Link>
                <a
                  href="#features"
                  className="w-full sm:w-auto px-6 py-3.5 text-base font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800/80 rounded-xl border border-slate-200 dark:border-slate-800 transition-all text-center"
                >
                  Explore Features
                </a>
              </div>

              {/* Supporting Features Badges */}
              <div className="pt-4 flex flex-wrap items-center justify-center lg:justify-start gap-6 text-xs text-slate-500 dark:text-slate-400">
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>Live Mic Capture</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>Multi-format Uploads</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                  <span>TXT, DOCX & PDF Export</span>
                </div>
              </div>
            </div>

            {/* Right Column: Polished Product Preview */}
            <div className="lg:col-span-5">
              <div className="relative mx-auto max-w-md rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] shadow-2xl p-6 overflow-hidden">
                <div className="flex items-center justify-between pb-4 border-b border-slate-100 dark:border-slate-800">
                  <div className="flex items-center gap-2.5">
                    <span className="w-3 h-3 rounded-full bg-rose-500" />
                    <span className="w-3 h-3 rounded-full bg-amber-500" />
                    <span className="w-3 h-3 rounded-full bg-emerald-500" />
                  </div>
                  <span className="text-xs font-mono text-slate-400">VoxText Studio Preview</span>
                </div>

                {/* Simulated Audio Player */}
                <div className="mt-5 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/60 dark:border-slate-700/60 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => setDemoPlaying(!demoPlaying)}
                        className="w-8 h-8 rounded-full bg-blue-600 text-white flex items-center justify-center hover:bg-blue-700 transition-colors"
                        aria-label={demoPlaying ? 'Pause demo' : 'Play demo'}
                      >
                        {demoPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                      <span className="text-xs font-medium text-slate-800 dark:text-slate-200 truncate max-w-[150px]">
                        Project_Demo.wav
                      </span>
                    </div>
                    <span className="text-xs font-mono text-slate-500">00:42 / 01:15</span>
                  </div>

                  {/* Animated Waveform Visualization */}
                  <div className="flex items-center gap-1 h-10 px-1">
                    {[40, 65, 80, 45, 90, 70, 50, 85, 95, 60, 45, 75, 85, 30, 90, 60, 40, 70, 80, 50].map(
                      (h, i) => (
                        <div
                          key={i}
                          style={{ height: demoPlaying ? `${Math.max(15, (h + (i % 3) * 10) % 95)}%` : '20%' }}
                          className={`flex-1 rounded-full transition-all duration-300 ${
                            i < 12 ? 'bg-blue-600 dark:bg-blue-500' : 'bg-slate-300 dark:bg-slate-700'
                          }`}
                        />
                      )
                    )}
                  </div>
                </div>

                {/* Simulated Real Transcript Box */}
                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-300 uppercase tracking-wide">
                      Generated Transcript
                    </span>
                    <span className="text-[11px] px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 font-medium">
                      Completed • English
                    </span>
                  </div>
                  <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/50 dark:border-slate-800 text-xs text-slate-700 dark:text-slate-300 leading-relaxed font-sans">
                    “Good morning, everyone. In today’s session we are introducing VoxText, our AI-powered
                    voice-to-text converter. The system records high-fidelity audio, runs neural speech
                    recognition locally, and generates clean, editable paragraphs in real-time.”
                  </div>
                </div>

                {/* Action Bar */}
                <div className="mt-4 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
                  <span>35 words • 248 chars</span>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                      TXT
                    </span>
                    <span className="px-2 py-1 rounded-md bg-slate-100 dark:bg-slate-800 text-[11px] font-medium">
                      DOCX
                    </span>
                    <span className="px-2 py-1 rounded-md bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[11px] font-medium">
                      PDF
                    </span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Features Section (6 Cards) */}
      <section id="features" className="py-20 bg-white dark:bg-[#111827] border-y border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <h2 className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Comprehensive Capabilities
            </h2>
            <p className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Engineered for seamless voice transcription
            </p>
            <p className="text-base text-slate-600 dark:text-slate-400">
              Everything you need to convert meetings, interviews, lectures, and voice memos into professional documents.
            </p>
          </div>

          <div className="mt-16 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {/* Card 1 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-blue-100 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center">
                <Mic className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                1. Live Voice Recording
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Capture speech directly from your microphone with real-time waveform visualizers, timer, pause, resume, and preview playback.
              </p>
            </div>

            {/* Card 2 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-indigo-100 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                <Upload className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                2. Audio File Upload
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Drag and drop existing audio in WAV, MP3, M4A, FLAC, OGG, or WebM formats with automatic size and content verification.
              </p>
            </div>

            {/* Card 3 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                <Cpu className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                3. AI Speech Recognition
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Powered by state-of-the-art Whisper models running locally on CPU or GPU for maximum privacy, low latency, and zero per-minute fees.
              </p>
            </div>

            {/* Card 4 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center">
                <FileText className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                4. Editable Transcripts
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Refine, format, and search through your text in an in-browser document editor with automatic debounced saving and live word counts.
              </p>
            </div>

            {/* Card 5 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-rose-100 dark:bg-rose-950/60 text-rose-600 dark:text-rose-400 flex items-center justify-center">
                <Download className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                5. Export and Download
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                Export to clean plain text (.txt), structured Word documents (.docx), or professionally styled PDF files with metadata.
              </p>
            </div>

            {/* Card 6 */}
            <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/80 dark:border-slate-800 space-y-3 hover:border-blue-400/50 transition-colors">
              <div className="w-12 h-12 rounded-xl bg-cyan-100 dark:bg-cyan-950/60 text-cyan-600 dark:text-cyan-400 flex items-center justify-center">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                6. Secure Transcription History
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
                All projects are stored in your private account history with search, sorting, filtering, and cross-user data isolation.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* How It Works (3 Steps) */}
      <section id="how-it-works" className="py-20 bg-slate-50 dark:bg-[#0B1220]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-2xl mx-auto space-y-3">
            <h2 className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Simple Workflow
            </h2>
            <p className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Three steps to complete transcripts
            </p>
          </div>

          <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-8">
            <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold text-lg flex items-center justify-center mx-auto">
                1
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Record or Upload
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Speak directly into your browser or upload your existing audio file with instant preview.
              </p>
            </div>

            <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold text-lg flex items-center justify-center mx-auto">
                2
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Configure & Process
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Choose your language or let auto-detect decide. Select your model and let the neural engine transcribe.
              </p>
            </div>

            <div className="p-8 rounded-2xl bg-white dark:bg-[#111827] border border-slate-200 dark:border-slate-800 text-center space-y-4 shadow-sm">
              <div className="w-12 h-12 rounded-full bg-blue-600 text-white font-bold text-lg flex items-center justify-center mx-auto">
                3
              </div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-white">
                Edit & Export
              </h3>
              <p className="text-sm text-slate-600 dark:text-slate-400">
                Review in the document editor, make edits, and download as TXT, Word document, or PDF.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Supported Languages Section */}
      <section id="languages" className="py-20 bg-white dark:bg-[#111827] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="text-center max-w-3xl mx-auto space-y-4">
            <div className="inline-flex items-center gap-2 text-blue-600 dark:text-blue-400 text-xs font-semibold uppercase tracking-wider">
              <Globe className="w-4 h-4" />
              <span>Multilingual Engine</span>
            </div>
            <h2 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white">
              Transcribe in over 90 languages
            </h2>
            <p className="text-base text-slate-600 dark:text-slate-400">
              Whisper models support automatic language detection and native transcription across dozens of world languages.
            </p>

            <div className="pt-4 max-w-md mx-auto">
              <div className="relative">
                <Search className="w-4 h-4 absolute left-3.5 top-3.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search supported language..."
                  value={langSearch}
                  onChange={(e) => setLangSearch(e.target.value)}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>
          </div>

          <div className="mt-10 grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 gap-3 max-w-4xl mx-auto">
            {filteredLangs.map((lang) => (
              <div
                key={lang.code}
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/40 border border-slate-200/70 dark:border-slate-800 flex items-center justify-between text-xs"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">{lang.name}</span>
                <span className="font-mono text-slate-400 uppercase text-[10px]">{lang.code}</span>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="py-20 bg-slate-50 dark:bg-[#0B1220] border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
          <div className="text-center space-y-3">
            <h2 className="text-xs font-semibold text-blue-600 dark:text-blue-400 uppercase tracking-wider">
              Frequently Asked Questions
            </h2>
            <p className="text-3xl font-bold tracking-tight text-slate-900 dark:text-white">
              Got questions? We have answers.
            </p>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, index) => {
              const isOpen = activeFaq === index;
              return (
                <div
                  key={index}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] overflow-hidden transition-all shadow-sm"
                >
                  <button
                    onClick={() => setActiveFaq(isOpen ? null : index)}
                    className="w-full p-5 text-left flex items-center justify-between text-sm sm:text-base font-semibold text-slate-900 dark:text-white"
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-slate-400 transition-transform duration-200 ${
                        isOpen ? 'rotate-180 text-blue-600' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-5 pb-5 text-sm text-slate-600 dark:text-slate-400 leading-relaxed border-t border-slate-100 dark:border-slate-800/60 pt-3">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="mt-auto border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-[#111827] py-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-6">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center text-white">
              <Mic className="w-4 h-4" />
            </div>
            <span className="font-bold text-lg text-slate-900 dark:text-white">VoxText</span>
          </div>

          <div className="flex items-center gap-6 text-xs text-slate-500 dark:text-slate-400">
            <a href="#features" className="hover:text-blue-600">Features</a>
            <a href="#how-it-works" className="hover:text-blue-600">How It Works</a>
            <a href="#faq" className="hover:text-blue-600">FAQ</a>
            <span>Privacy Policy</span>
            <span>Terms of Use</span>
            <span>Documentation</span>
          </div>

          <p className="text-xs text-slate-400">
            © {new Date().getFullYear()} VoxText — AI Voice-to-Text Converter. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
};
