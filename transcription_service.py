import json
import logging
import threading
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Dict, Any, List

from faster_whisper import WhisperModel

from app.core.config import settings
from app.database.session import SessionLocal
from app.models.transcription import Transcription
from app.services.audio_service import get_audio_path, get_wav_path

logger = logging.getLogger("voxtext.transcription")

# ---------------------------------------------------------------------------
# Supported Whisper languages
# ---------------------------------------------------------------------------
WHISPER_LANGUAGES = {
    "auto": "Auto-Detect Language",
    "en": "English",
    "zh": "Chinese",
    "de": "German",
    "es": "Spanish",
    "ru": "Russian",
    "ko": "Korean",
    "fr": "French",
    "ja": "Japanese",
    "pt": "Portuguese",
    "tr": "Turkish",
    "pl": "Polish",
    "ca": "Catalan",
    "nl": "Dutch",
    "ar": "Arabic",
    "sv": "Swedish",
    "it": "Italian",
    "id": "Indonesian",
    "hi": "Hindi",
    "fi": "Finnish",
    "vi": "Vietnamese",
    "he": "Hebrew",
    "uk": "Ukrainian",
    "el": "Greek",
    "ms": "Malay",
    "cs": "Czech",
    "ro": "Romanian",
    "da": "Danish",
    "hu": "Hungarian",
    "ta": "Tamil",
    "no": "Norwegian",
    "th": "Thai",
    "ur": "Urdu",
    "hr": "Croatian",
    "bg": "Bulgarian",
    "lt": "Lithuanian",
    "la": "Latin",
    "mi": "Maori",
    "ml": "Malayalam",
    "cy": "Welsh",
    "sk": "Slovak",
    "te": "Telugu",
    "fa": "Persian",
    "lv": "Latvian",
    "bn": "Bengali",
    "sr": "Serbian",
    "az": "Azerbaijani",
    "sl": "Slovenian",
    "kn": "Kannada",
    "et": "Estonian",
    "mk": "Macedonian",
    "br": "Breton",
    "eu": "Basque",
    "is": "Icelandic",
    "hy": "Armenian",
    "ne": "Nepali",
    "mn": "Mongolian",
    "bs": "Bosnian",
    "kk": "Kazakh",
    "sq": "Albanian",
    "sw": "Swahili",
    "gl": "Galician",
    "mr": "Marathi",
    "pa": "Punjabi",
    "si": "Sinhala",
    "km": "Khmer",
    "sn": "Shona",
    "yo": "Yoruba",
    "so": "Somali",
    "af": "Afrikaans",
    "oc": "Occitan",
    "ka": "Georgian",
    "be": "Belarusian",
    "tg": "Tajik",
    "sd": "Sindhi",
    "gu": "Gujarati",
    "am": "Amharic",
    "yi": "Yiddish",
    "lo": "Lao",
    "uz": "Uzbek",
    "fo": "Faroese",
    "ht": "Haitian Creole",
    "ps": "Pashto",
    "tk": "Turkmen",
    "nn": "Nynorsk",
    "mt": "Maltese",
    "sa": "Sanskrit",
    "lb": "Luxembourgish",
    "my": "Burmese",
    "bo": "Tibetan",
    "tl": "Tagalog",
    "mg": "Malagasy",
    "as": "Assamese",
    "tt": "Tatar",
    "haw": "Hawaiian",
    "ln": "Lingala",
    "ha": "Hausa",
    "ba": "Bashkir",
    "jw": "Javanese",
    "su": "Sundanese",
    "yue": "Cantonese",
}

AVAILABLE_MODELS = [
    {
        "id": "tiny",
        "name": "Fast (Tiny)",
        "description": "Fastest inference, ultra-low resource usage. Best for quick drafts or short recordings.",
        "recommended": False,
    },
    {
        "id": "base",
        "name": "Balanced (Base)",
        "description": "Good balance between speed and accuracy for everyday English speech.",
        "recommended": False,
    },
    {
        "id": "small",
        "name": "High Accuracy (Small)",
        "description": (
            "Best recognition quality with broad vocabulary support. "
            "Recommended for Tamil, Telugu, Hindi, Malayalam and other Indian languages. "
            "~4× slower than Tiny but significantly more accurate."
        ),
        "recommended": True,
    },
]

# ---------------------------------------------------------------------------
# Model manager — singleton with per-size caching
# ---------------------------------------------------------------------------

class WhisperModelManager:
    """Thread-safe singleton that loads and caches WhisperModel instances."""

    _instance = None
    _lock = threading.Lock()

    def __new__(cls):
        with cls._lock:
            if cls._instance is None:
                cls._instance = super().__new__(cls)
                cls._instance._models: Dict[str, WhisperModel] = {}
                cls._instance._model_lock = threading.Lock()
        return cls._instance

    def get_model(self, model_size: str = "small") -> WhisperModel:
        model_size = model_size.lower().strip()
        if model_size not in {"tiny", "base", "small"}:
            logger.warning(
                f"Unknown model size '{model_size}', falling back to 'small'."
            )
            model_size = "small"

        with self._model_lock:
            if model_size not in self._models:
                logger.info(
                    f"Loading Whisper model '{model_size}' "
                    f"device={settings.TRANSCRIPTION_DEVICE} "
                    f"compute_type={settings.TRANSCRIPTION_COMPUTE_TYPE} ..."
                )
                t0 = time.time()
                self._models[model_size] = WhisperModel(
                    model_size,
                    device=settings.TRANSCRIPTION_DEVICE,
                    compute_type=settings.TRANSCRIPTION_COMPUTE_TYPE,
                )
                logger.info(
                    f"Model '{model_size}' loaded in {time.time() - t0:.1f}s."
                )
            return self._models[model_size]


whisper_manager = WhisperModelManager()


# ---------------------------------------------------------------------------
# Paragraph formatter
# ---------------------------------------------------------------------------

def format_paragraphs(segments: List[Dict[str, Any]]) -> str:
    """
    Group transcription segments into readable paragraphs.

    A new paragraph starts when the gap between the previous segment end
    and the current segment start exceeds PARA_GAP_SECONDS.
    """
    if not segments:
        return ""

    PARA_GAP_SECONDS = 2.0  # seconds of silence → new paragraph

    paragraphs: List[List[str]] = []
    current_para: List[str] = []
    last_end = 0.0

    for seg in segments:
        text = seg.get("text", "").strip()
        if not text:
            continue

        seg_start = seg.get("start", last_end)
        gap = seg_start - last_end

        if current_para and gap > PARA_GAP_SECONDS:
            paragraphs.append(" ".join(current_para))
            current_para = [text]
        else:
            current_para.append(text)

        last_end = seg.get("end", seg_start)

    if current_para:
        paragraphs.append(" ".join(current_para))

    return "\n\n".join(paragraphs)


# ---------------------------------------------------------------------------
# Transcription runner (called in background thread)
# ---------------------------------------------------------------------------

def _get_audio_path_for_transcription(storage_key: str) -> Path:
    """
    Return the best available audio path for Whisper:
      1. Pre-converted 16kHz WAV (preferred — guaranteed compatible)
      2. Original uploaded file (fallback)
    """
    wav_path = get_wav_path(storage_key)
    if wav_path.exists():
        logger.debug(f"Using pre-converted WAV: {wav_path.name}")
        return wav_path

    original = get_audio_path(storage_key)
    if original.exists():
        logger.warning(
            f"Pre-converted WAV not found; using original file: {original.name}. "
            "This may fail for some formats."
        )
        return original

    return original  # will trigger 'not found' error in caller


def run_transcription_sync(transcription_id: str) -> None:
    """Synchronous transcription worker — runs in a background thread."""
    t_start = time.time()
    db = SessionLocal()
    try:
        tx = db.query(Transcription).filter(
            Transcription.id == transcription_id
        ).first()
        if not tx:
            logger.error(f"Transcription job {transcription_id} not found.")
            return

        tx.status = "processing"
        tx.updated_at = datetime.now(timezone.utc)
        db.commit()
        logger.info(
            f"[{transcription_id}] Starting transcription "
            f"model={tx.model_name} lang={tx.selected_language} "
            f"file={tx.audio_storage_key}"
        )

        # ---- Resolve audio file ----
        audio_path = _get_audio_path_for_transcription(tx.audio_storage_key)
        if not audio_path.exists():
            tx.status = "failed"
            tx.error_message = (
                "Audio file could not be found on storage. "
                "It may have been deleted or the upload failed."
            )
            tx.updated_at = datetime.now(timezone.utc)
            db.commit()
            return

        logger.info(
            f"[{transcription_id}] Audio file: {audio_path.name} "
            f"({audio_path.stat().st_size / 1024:.1f} KB)"
        )

        # ---- Load model ----
        model = whisper_manager.get_model(tx.model_name)

        # ---- Language parameter ----
        lang_param = None if tx.selected_language in ("auto", "", None) else tx.selected_language

        logger.info(
            f"[{transcription_id}] Running Whisper "
            f"(lang={'auto-detect' if lang_param is None else lang_param}) ..."
        )

        # ---- Transcribe ----
        # Parameters chosen for accuracy on CPU while remaining practical:
        #   beam_size=5:        Standard beam search width, good accuracy/speed trade-off
        #   best_of=5:          Number of candidates sampled when temperature>0
        #   temperature=0:      Start greedy; fall back with higher temps on failure
        #   vad_filter=True:    Strip silence before passing audio to model
        #   vad_parameters:     Conservative — don't cut speech that starts quietly
        #   condition_on_previous_text=True: Use prior segments as context
        #   compression_ratio_threshold=2.4: Discard likely-hallucinated segments
        #   log_prob_threshold=-1.0: Don't skip low-confidence segments by default
        #   no_speech_threshold=0.6: Mark silent chunks as no-speech
        segments_generator, info = model.transcribe(
            str(audio_path),
            language=lang_param,
            task="transcribe",          # always transcribe, never translate
            beam_size=5,
            best_of=5,
            temperature=[0.0, 0.2, 0.4, 0.6, 0.8, 1.0],
            condition_on_previous_text=True,
            compression_ratio_threshold=2.4,
            log_prob_threshold=-1.0,
            no_speech_threshold=0.6,
            word_timestamps=True,
            vad_filter=True,
            vad_parameters={
                "min_silence_duration_ms": 300,   # shorter = less likely to cut speech
                "speech_pad_ms": 400,             # pad edges so speech isn't clipped
                "threshold": 0.35,                # lower = more sensitive to quiet speech
            },
        )

        # ---- Collect segments (force evaluation of the generator) ----
        segments_data = []
        for i, segment in enumerate(segments_generator):
            seg_text = segment.text.strip()
            if not seg_text:
                continue
            segments_data.append({
                "id": i,
                "start": round(segment.start, 2),
                "end": round(segment.end, 2),
                "text": seg_text,
            })

        detected_lang = getattr(info, "language", None) or tx.selected_language
        detected_lang_prob = round(getattr(info, "language_probability", 0.0), 3)
        detected_lang_name = WHISPER_LANGUAGES.get(detected_lang, detected_lang)

        logger.info(
            f"[{transcription_id}] Detected language: {detected_lang} "
            f"(prob={detected_lang_prob}) | {len(segments_data)} segments"
        )

        full_transcript = format_paragraphs(segments_data)
        word_count = len(full_transcript.split()) if full_transcript.strip() else 0

        t_elapsed = round(time.time() - t_start, 1)
        logger.info(
            f"[{transcription_id}] Completed in {t_elapsed}s — "
            f"{word_count} words, lang={detected_lang}"
        )

        tx.detected_language = detected_lang_name
        tx.original_transcript = full_transcript
        tx.edited_transcript = full_transcript
        tx.word_count = word_count
        tx.character_count = len(full_transcript)
        tx.segments_json = json.dumps(segments_data)
        tx.status = "completed"
        tx.completed_at = datetime.now(timezone.utc)
        tx.updated_at = datetime.now(timezone.utc)
        db.commit()

    except Exception as exc:
        t_elapsed = round(time.time() - t_start, 1)
        logger.exception(
            f"[{transcription_id}] Transcription failed after {t_elapsed}s: {exc}"
        )
        try:
            tx = db.query(Transcription).filter(
                Transcription.id == transcription_id
            ).first()
            if tx:
                tx.status = "failed"
                tx.error_message = f"Transcription error: {str(exc)}"
                tx.updated_at = datetime.now(timezone.utc)
                db.commit()
        except Exception:
            pass
    finally:
        db.close()
