"""
Audio preprocessing for Speech Emotion Recognition.

Produces a fixed-size standardized log-Mel spectrogram tensor from any audio file.
CRITICAL: These parameters must be identical at training time and inference time.
"""

from __future__ import annotations

import logging
import warnings
from pathlib import Path
from typing import Optional, Union

import numpy as np

logger = logging.getLogger("voxtext.ser.preprocessing")

# ---------------------------------------------------------------------------
# Spectrogram hyperparameters — frozen after training
# ---------------------------------------------------------------------------
SAMPLE_RATE: int = 16_000       # Hz — matches Whisper WAV output
N_FFT: int = 1024               # FFT window size
HOP_LENGTH: int = 256           # samples between successive frames (16 ms step)
N_MELS: int = 128               # number of Mel filter-bank channels
FMIN: float = 0.0               # lowest Mel frequency
FMAX: Optional[float] = 8_000.0 # highest Mel frequency (Nyquist)
TARGET_FRAMES: int = 200        # fixed time dimension (200 frames * 256 / 16000 = 3.2 s active speech)
TOP_DB: float = 80.0            # dynamic range for log-amplitude clipping
SILENCE_TOP_DB: float = 25.0    # threshold for leading/trailing silence trimming


def load_audio_numpy(path: Union[str, Path], target_sr: int = SAMPLE_RATE) -> np.ndarray:
    """
    Load an audio file as a 1-D float32 NumPy array at `target_sr` Hz.
    Supports WAV, FLAC, MP3, WebM, OGG, M4A, etc. using soundfile, PyAV, and librosa.
    """
    path = Path(path)
    if not path.exists():
        raise FileNotFoundError(f"Audio file not found: {path}")

    # Path 1: soundfile (fast C implementation for WAV/FLAC)
    try:
        import soundfile as sf
        samples, sr = sf.read(str(path), always_2d=False, dtype="float32")
        if samples.ndim == 2:
            samples = samples.mean(axis=1)
        if sr == target_sr and len(samples) > 0:
            return samples
        elif sr != target_sr and len(samples) > 0:
            import librosa
            return librosa.resample(samples, orig_sr=sr, target_sr=target_sr).astype(np.float32)
    except Exception as e:
        logger.debug(f"soundfile load failed ({e}), trying PyAV")

    # Path 2: PyAV (decodes WebM, Opus, OGG, M4A, AAC, MP3 with bundled FFmpeg)
    try:
        import av
        resampler = av.audio.resampler.AudioResampler(
            format="fltp",
            layout="mono",
            rate=target_sr,
        )
        chunks = []
        with av.open(str(path)) as container:
            for frame in container.decode(audio=0):
                frame.pts = None
                for resampled in resampler.resample(frame):
                    chunks.append(resampled.to_ndarray().flatten())
            for resampled in resampler.resample(None):
                chunks.append(resampled.to_ndarray().flatten())

        if chunks:
            samples = np.concatenate(chunks).astype(np.float32)
            if len(samples) > 0:
                return samples
    except Exception as e:
        logger.debug(f"PyAV load failed ({e}), falling back to librosa")

    # Path 3: librosa fallback
    try:
        import librosa
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            samples, sr = librosa.load(str(path), sr=target_sr, mono=True, res_type="kaiser_fast")
        if len(samples) == 0:
            raise ValueError("librosa returned empty array")
        return samples.astype(np.float32)
    except Exception as e2:
        raise RuntimeError(
            f"Could not load audio '{path.name}' with soundfile, PyAV, or librosa: {e2}"
        ) from e2


def apply_spec_augment(log_mel: np.ndarray) -> np.ndarray:
    """
    Apply SpecAugment (time & frequency masking) on standardized log-Mel spectrogram.
    """
    log_mel = log_mel.copy()
    rng = np.random.default_rng()

    # Time masking: mask 1-2 time strips (up to 20 frames each)
    num_t_masks = rng.integers(1, 3)
    for _ in range(num_t_masks):
        t_mask = int(rng.integers(5, 22))
        t_start = int(rng.integers(0, max(1, TARGET_FRAMES - t_mask)))
        log_mel[:, t_start : t_start + t_mask] = 0.0

    # Frequency masking: mask 1-2 frequency strips (up to 16 mel bands)
    num_f_masks = rng.integers(1, 3)
    for _ in range(num_f_masks):
        f_mask = int(rng.integers(5, 18))
        f_start = int(rng.integers(0, max(1, N_MELS - f_mask)))
        log_mel[f_start : f_start + f_mask, :] = 0.0

    # Subtle Gaussian noise
    log_mel += rng.normal(0, 0.015, log_mel.shape).astype(np.float32)
    return log_mel.astype(np.float32)


def extract_log_mel(
    samples: np.ndarray,
    sr: int = SAMPLE_RATE,
    augment: bool = False,
) -> np.ndarray:
    """
    Convert a 1-D float32 audio array to a standardized log-Mel spectrogram.
    Returns a 2-D float32 array of shape (N_MELS, TARGET_FRAMES) = (128, 200).

    Pipeline:
      1. Trim leading and trailing silence (top_db=25) so speech is captured.
      2. Peak normalize amplitude to [-1, 1].
      3. Compute Mel spectrogram (n_fft=1024, hop=256, n_mels=128).
      4. Convert power to decibels (log-mel).
      5. Standardize features: (log_mel - mean) / (std + 1e-6).
      6. Center-pad or center-crop to TARGET_FRAMES.
      7. (Optional) Apply SpecAugment when augment=True.
    """
    import librosa

    # 1. Trim silence (if audio is long enough)
    if len(samples) > sr * 0.2:
        try:
            trimmed, _ = librosa.effects.trim(samples, top_db=SILENCE_TOP_DB)
            if len(trimmed) > sr * 0.2:  # at least 200ms left
                samples = trimmed
        except Exception:
            pass

    # 2. Peak normalization
    max_val = np.max(np.abs(samples))
    if max_val > 1e-6:
        samples = samples / max_val

    # 3. Mel spectrogram
    mel = librosa.feature.melspectrogram(
        y=samples,
        sr=sr,
        n_fft=N_FFT,
        hop_length=HOP_LENGTH,
        n_mels=N_MELS,
        fmin=FMIN,
        fmax=FMAX,
        power=2.0,
    )

    # 4. Decibel scaling
    log_mel = librosa.power_to_db(mel, ref=np.max, top_db=TOP_DB)

    # 5. Standardize (z-score normalization for stable gradients)
    mean = np.mean(log_mel)
    std = np.std(log_mel)
    log_mel = (log_mel - mean) / (std + 1e-6)

    # 6. Center-pad or center-crop to TARGET_FRAMES
    n_frames = log_mel.shape[1]
    if n_frames < TARGET_FRAMES:
        pad_left = (TARGET_FRAMES - n_frames) // 2
        pad_right = TARGET_FRAMES - n_frames - pad_left
        log_mel = np.pad(log_mel, ((0, 0), (pad_left, pad_right)), mode="constant", constant_values=0.0)
    elif n_frames > TARGET_FRAMES:
        start = (n_frames - TARGET_FRAMES) // 2
        log_mel = log_mel[:, start : start + TARGET_FRAMES]

    # 7. Data augmentation
    if augment:
        log_mel = apply_spec_augment(log_mel)

    return log_mel.astype(np.float32)


def preprocess_file(
    path: Union[str, Path],
    augment: bool = False,
) -> np.ndarray:
    """
    Convenience wrapper: load audio file -> extract standardized log-Mel spectrogram.
    Returns float32 array (N_MELS, TARGET_FRAMES) = (128, 200).
    """
    samples = load_audio_numpy(path)

    if np.max(np.abs(samples)) < 1e-6:
        raise RuntimeError(f"Audio file '{Path(path).name}' appears to be completely silent.")

    return extract_log_mel(samples, sr=SAMPLE_RATE, augment=augment)
