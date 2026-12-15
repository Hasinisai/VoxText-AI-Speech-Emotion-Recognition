import { api } from './api';
import type { EmotionResult, EmotionModelStatus } from '../types';

/**
 * Check whether the SER model checkpoint is available on the server.
 */
export async function getEmotionModelStatus(): Promise<EmotionModelStatus> {
  const res = await api.get<EmotionModelStatus>('/emotion/status');
  return res.data;
}

/**
 * Analyze emotion from a previously uploaded audio file (by storage_key).
 * This is the primary path — reuses the already-uploaded audio.
 */
export async function analyzeEmotionByStorageKey(
  storageKey: string
): Promise<EmotionResult> {
  const formData = new FormData();
  formData.append('storage_key', storageKey);
  const res = await api.post<EmotionResult>('/emotion/analyze', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

/**
 * Analyze emotion from a raw audio Blob (used in the record-then-analyze flow).
 */
export async function analyzeEmotionFromBlob(
  blob: Blob,
  filename: string = 'recording.webm'
): Promise<EmotionResult> {
  const formData = new FormData();
  formData.append('file', blob, filename);
  const res = await api.post<EmotionResult>('/emotion/analyze', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
  return res.data;
}

