import os
import io
import uuid
import logging
import struct
import wave
from pathlib import Path
from typing import Optional, Tuple

import av
import numpy as np
from fastapi import UploadFile, HTTPException, status

from app.core.config import settings

logger = logging.getLogger("voxtext.audio")

# Supported extensions
ALLOWED_EXTENSIONS = set(settings.ALLOWED_AUDIO_EXTENSIONS)


def get_file_extension(filename: str) -> str:
    return Path(filename).suffix.lower()


def is_allowed_extension(filename: str) -> bool:
    return get_file_extension(filename) in ALLOWED_EXTENSIONS


def get_audio_path(storage_key: str) -> Path:
    """Return path to the original uploaded audio file."""
    safe_filename = Path(storage_key).name
    full_path = Path(settings.UPLOAD_DIR) / safe_filename
    return full_path


def get_wav_path(storage_key: str) -> Path:
    """Return path to the preprocessed 16kHz mono WAV file for Whisper."""
    safe_stem = Path(storage_key).stem
    return Path(settings.UPLOAD_DIR) / f"{safe_stem}_whisper.wav"


def delete_audio_file(storage_key: str) -> bool:
    """Delete both the original upload and the preprocessed WAV."""
    deleted = False
    for path in [get_audio_path(storage_key), get_wav_path(storage_key)]:
        try:
            if path.exists():
                path.unlink()
                deleted = True
        except Exception as e:
            logger.warning(f"Error deleting audio file {path}: {e}")
    return deleted


def calculate_audio_duration(file_path: Path) -> Optional[float]:
    """Calculate audio duration using mutagen or PyAV."""
    try:
        from mutagen import File as MutagenFile
        audio_info = MutagenFile(str(file_path))
        if audio_info and audio_info.info and hasattr(audio_info.info, "length"):
            return float(audio_info.info.length)
    except Exception:
        pass

    try:
        with av.open(str(file_path)) as container:
            if container.duration:
                # av container.duration is in microseconds
                return float(container.duration) / 1_000_000.0
    except Exception:
        pass

    try:
        import soundfile as sf
        info = sf.info(str(file_path))
        return float(info.duration)
    except Exception:
        pass

    return None


def convert_to_whisper_wav(input_path: Path, output_path: Path) -> float:
    """
    Convert any audio file to 16 kHz mono PCM WAV suitable for Whisper.

    Uses PyAV (which bundles FFmpeg) for decoding — no system FFmpeg required.
    Normalises amplitude to avoid clipping.

    Returns the duration in seconds of the converted audio.
    Raises RuntimeError if the audio cannot be decoded or is silent/empty.
    """
    logger.info(f"Converting '{input_path.name}' → 16kHz mono WAV for Whisper...")

    TARGET_SR = 16000

    resampler = av.audio.resampler.AudioResampler(
        format="s16",
        layout="mono",
        rate=TARGET_SR,
    )

    raw_buffer = io.BytesIO()
    frames_read = 0

    try:
        with av.open(str(input_path)) as container:
            for frame in container.decode(audio=0):
                frame.pts = None  # ignore timestamp discontinuities
                try:
                    for resampled in resampler.resample(frame):
                        raw_buffer.write(resampled.to_ndarray().tobytes())
                        frames_read += resampled.samples
                except Exception as fe:
                    logger.debug(f"Frame decode error (skipped): {fe}")
                    continue

        # Flush resampler
        for resampled in resampler.resample(None):
            raw_buffer.write(resampled.to_ndarray().tobytes())
            frames_read += resampled.samples

    except Exception as e:
        raise RuntimeError(f"Failed to decode audio '{input_path.name}': {e}") from e

    if frames_read == 0:
        raise RuntimeError(f"Audio file '{input_path.name}' produced no decodable audio frames.")

    raw_bytes = raw_buffer.getvalue()
    samples = np.frombuffer(raw_bytes, dtype=np.int16)

    if len(samples) == 0:
        raise RuntimeError(f"Audio file '{input_path.name}' produced zero audio samples after decoding.")

    # Check if audio is completely silent
    max_amp = np.max(np.abs(samples.astype(np.int32)))
    if max_amp == 0:
        logger.warning(f"Audio '{input_path.name}' appears to be completely silent (all zeros).")
        # Still write it — Whisper + VAD will handle it gracefully

    # Mild peak normalisation: bring to 90% of full scale to avoid clipping
    # but only if audio isn't already quiet (quiet speech should stay quiet)
    if max_amp > 0:
        target_peak = 29491  # ~90% of 32767
        if max_amp < 3276:   # very quiet: below 10% of full scale — boost it
            scale = target_peak / max_amp
            samples = np.clip(samples.astype(np.float32) * scale, -32768, 32767).astype(np.int16)
            logger.info(f"Audio normalised (was very quiet, peak={max_amp}, scale={scale:.2f})")

    duration_seconds = len(samples) / TARGET_SR

    # Write as PCM WAV
    with wave.open(str(output_path), "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)  # 16-bit
        wf.setframerate(TARGET_SR)
        wf.writeframes(samples.tobytes())

    logger.info(
        f"Converted '{input_path.name}' → '{output_path.name}' "
        f"({duration_seconds:.2f}s, {len(samples)} samples, peak_amp={max_amp})"
    )
    return duration_seconds


async def save_uploaded_audio(upload_file: UploadFile) -> Tuple[str, int, Optional[float]]:
    """
    Validate and store the uploaded audio file.
    Also pre-converts it to a 16kHz mono WAV for Whisper transcription.

    Returns (storage_key, size_bytes, duration_seconds)
    """
    if not upload_file.filename:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Filename is required"
        )

    ext = get_file_extension(upload_file.filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Unsupported audio format '{ext}'. "
                f"Supported formats: {', '.join(sorted(ALLOWED_EXTENSIONS))}"
            )
        )

    storage_key = f"{uuid.uuid4()}{ext}"
    target_path = get_audio_path(storage_key)
    wav_path = get_wav_path(storage_key)

    max_bytes = settings.MAX_UPLOAD_SIZE_MB * 1024 * 1024
    total_bytes = 0

    # --- Save original file ---
    try:
        with open(target_path, "wb") as f:
            while chunk := await upload_file.read(64 * 1024):
                total_bytes += len(chunk)
                if total_bytes > max_bytes:
                    f.close()
                    if target_path.exists():
                        target_path.unlink()
                    raise HTTPException(
                        status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
                        detail=f"File exceeds maximum upload size of {settings.MAX_UPLOAD_SIZE_MB}MB."
                    )
                f.write(chunk)
    except HTTPException:
        raise
    except Exception as e:
        if target_path.exists():
            target_path.unlink()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save audio file: {str(e)}"
        )

    if total_bytes == 0:
        if target_path.exists():
            target_path.unlink()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty (0 bytes)."
        )

    logger.info(f"Saved original audio: {storage_key} ({total_bytes / 1024:.1f} KB, ext={ext})")

    # --- Pre-convert to WAV for Whisper ---
    try:
        duration = convert_to_whisper_wav(target_path, wav_path)
    except RuntimeError as e:
        # Clean up both files on pre-processing failure
        if target_path.exists():
            target_path.unlink()
        if wav_path.exists():
            wav_path.unlink()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Audio preprocessing failed: {str(e)}"
        )
    except Exception as e:
        logger.warning(
            f"Audio preprocessing failed for {storage_key} ({e}). "
            "Will attempt direct transcription of original file."
        )
        # Don't fail hard — fall back to duration estimation from original
        duration = calculate_audio_duration(target_path)

    return storage_key, total_bytes, duration
