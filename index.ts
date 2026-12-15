export interface User {
  id: number;
  email: string;
  full_name: string;
  theme_preference: 'light' | 'dark' | 'system';
  default_language: string;
  default_model: string;
  created_at: string;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface Segment {
  id: number;
  start: number;
  end: number;
  text: string;
}

export interface Transcription {
  id: string;
  user_id: number;
  title: string;
  original_filename: string;
  audio_storage_key: string;
  audio_mime_type: string;
  audio_size_bytes: number;
  audio_duration_seconds: number | null;
  selected_language: string;
  detected_language: string | null;
  model_name: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  original_transcript: string;
  edited_transcript: string;
  word_count: number;
  character_count: number;
  segments_json: string | null;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
}

export type TranscriptionResponse = Transcription;

export interface TranscriptionListItem {
  id: string;
  title: string;
  original_filename: string;
  audio_duration_seconds: number | null;
  selected_language: string;
  detected_language: string | null;
  model_name: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  word_count: number;
  created_at: string;
  completed_at: string | null;
}

export interface TranscriptionListResponse {
  items: TranscriptionListItem[];
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface DashboardStats {
  total_transcriptions: number;
  total_duration_seconds: number;
  recent_count: number;
  total_words: number;
}

export interface LanguageItem {
  code: string;
  name: string;
}

export interface ModelItem {
  id: string;
  name: string;
  description: string;
  recommended: boolean;
}

export interface ConfigResponse {
  languages: LanguageItem[];
  models: ModelItem[];
  device: string;
  compute_type: string;
}

// ---------------------------------------------------------------------------
// Speech Emotion Recognition types
// ---------------------------------------------------------------------------

export interface EmotionResult {
  emotion: string;
  wheel_label: string;
  emoji: string;
  confidence: number;
  is_low_confidence: boolean;
  confidence_threshold: number;
  probabilities: Record<string, number>;
  family: string;
  family_emotions: string[];
  related_blends: string[];
  disclaimer: string;
}

export interface EmotionModelStatus {
  available: boolean;
  checkpoint: string | null;
  message: string;
}
