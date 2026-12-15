"""
Emotion analysis API route.

POST /api/v1/emotion/analyze
    Accepts either:
      - multipart file upload  (field: "file")
      - form field             (field: "storage_key") — reuses existing saved audio

GET  /api/v1/emotion/status
    Returns whether the model checkpoint is available.

Both endpoints require authentication (same JWT dependency as transcriptions).
"""

from __future__ import annotations

import logging
import tempfile
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    UploadFile,
    status,
)
from pydantic import BaseModel

from app.api.deps import get_current_user
from app.models.user import User
from app.services.audio_service import get_audio_path, get_wav_path
from app.services.emotion_service import (
    CONFIDENCE_THRESHOLD,
    is_model_available,
    predict_emotion,
)

router = APIRouter(prefix="/emotion", tags=["emotion"])
logger = logging.getLogger("voxtext.emotion_route")


# ---------------------------------------------------------------------------
# Response schemas
# ---------------------------------------------------------------------------

class EmotionResponse(BaseModel):
    emotion:              str
    wheel_label:          str
    emoji:                str
    confidence:           float
    is_low_confidence:    bool
    confidence_threshold: float
    probabilities:        Dict[str, float]
    family:               str
    family_emotions:      List[str]
    related_blends:       List[str]
    disclaimer:           str


class ModelStatusResponse(BaseModel):
    available:  bool
    checkpoint: Optional[str]
    message:    str


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@router.get("/status", response_model=ModelStatusResponse)
def get_emotion_model_status(
    current_user: User = Depends(get_current_user),
):
    """Check whether the SER model checkpoint is ready for inference."""
    from app.services.emotion_service import BEST_CHECKPOINT

    available = is_model_available()
    return ModelStatusResponse(
        available=available,
        checkpoint=str(BEST_CHECKPOINT) if available else None,
        message=(
            "SER model is ready for emotion analysis."
            if available
            else (
                "SER model checkpoint not found. "
                "Run `python -m ser.train` to train the model first."
            )
        ),
    )


@router.post("/analyze", response_model=EmotionResponse)
async def analyze_emotion(
    file: Optional[UploadFile] = File(None),
    storage_key: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
):
    """
    Analyze vocal emotion from an audio clip.

    Supply exactly ONE of:
      - `file`        : raw audio upload (any supported format)
      - `storage_key` : UUID key of a previously uploaded VoxText audio file

    The endpoint reuses the pre-converted 16 kHz Whisper WAV when available
    (same preprocessing pipeline used during training).
    """
    if not is_model_available():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "SER model checkpoint not found. "
                "The model must be trained before emotion analysis is available. "
                "Run: python -m ser.train"
            ),
        )

    if file is None and not storage_key:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either 'file' (audio upload) or 'storage_key' (existing VoxText audio).",
        )

    audio_path: Optional[Path] = None
    tmp_path:   Optional[Path] = None  # for cleanup of temp upload

    try:
        # --- Resolve audio source ---
        if storage_key:
            # Prefer the pre-converted Whisper WAV (16 kHz mono, PCM)
            wav_path = get_wav_path(storage_key)
            orig_path = get_audio_path(storage_key)

            if wav_path.exists():
                audio_path = wav_path
                logger.info(f"Emotion analysis using pre-converted WAV: {wav_path.name}")
            elif orig_path.exists():
                audio_path = orig_path
                logger.info(f"Emotion analysis using original upload: {orig_path.name}")
            else:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Audio file for storage_key '{storage_key}' not found on disk.",
                )

        else:
            # --- Save uploaded file to a temp path ---
            if not file.filename:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Uploaded file must have a filename.",
                )

            ext = Path(file.filename).suffix.lower()
            allowed = {".wav", ".mp3", ".m4a", ".flac", ".ogg", ".webm", ".aac"}
            if ext not in allowed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Unsupported audio format '{ext}'.",
                )

            tmp_name = f"ser_upload_{uuid.uuid4()}{ext}"
            tmp_path = Path(tempfile.gettempdir()) / tmp_name

            content = await file.read()
            if len(content) == 0:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Uploaded file is empty.",
                )

            tmp_path.write_bytes(content)
            audio_path = tmp_path
            logger.info(f"Emotion analysis using temp upload: {tmp_path.name} ({len(content)//1024} KB)")

        # --- Run inference ---
        try:
            result = predict_emotion(audio_path)
        except FileNotFoundError as e:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(e))
        except RuntimeError as e:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Audio processing failed: {e}",
            )
        except Exception as e:
            logger.exception(f"Unexpected error during emotion inference: {e}")
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Emotion analysis failed due to an unexpected server error.",
            )

        logger.info(
            f"Emotion result: {result.emotion} ({result.confidence*100:.1f}%) "
            f"low_conf={result.is_low_confidence}"
        )

        return EmotionResponse(
            emotion=result.emotion,
            wheel_label=result.wheel_label,
            emoji=result.emoji,
            confidence=result.confidence,
            is_low_confidence=result.is_low_confidence,
            confidence_threshold=result.confidence_threshold,
            probabilities=result.probabilities,
            family=result.family,
            family_emotions=result.family_emotions,
            related_blends=result.related_blends,
            disclaimer=result.disclaimer,
        )

    finally:
        # Always clean up the temporary upload file
        if tmp_path and tmp_path.exists():
            try:
                tmp_path.unlink()
            except Exception:
                pass

