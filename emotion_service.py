"""
Emotion inference service for VoxText.

Loads the trained SERModel checkpoint on first use (lazy singleton) and
exposes a single public function:

    predict_emotion(audio_path) -> EmotionResult

Thread-safe: checkpoint is loaded once under a lock.
"""

from __future__ import annotations

import json
import logging
import os
import threading
from dataclasses import dataclass
from pathlib import Path
from typing import Dict, List, Optional

logger = logging.getLogger("voxtext.ser.inference")

# ---------------------------------------------------------------------------
# Configuration
# ---------------------------------------------------------------------------
def _find_checkpoint_files():
    candidates = [
        Path(__file__).resolve().parent.parent.parent / "ser" / "checkpoints",
        Path(__file__).resolve().parent.parent / "ser" / "checkpoints",
        Path.cwd() / "Voxtext" / "backend" / "ser" / "checkpoints",
        Path.cwd() / "backend" / "ser" / "checkpoints",
        Path.cwd() / "ser" / "checkpoints",
        Path("C:/Users/gotlu/Downloads/Voxtext/Voxtext/backend/ser/checkpoints"),
    ]
    for d in candidates:
        ckpt = d / "best_model.pt"
        if ckpt.exists():
            return d, ckpt, d / "metadata.json"
    primary = candidates[0]
    return primary, primary / "best_model.pt", primary / "metadata.json"

CHECKPOINT_DIR, BEST_CHECKPOINT, METADATA_FILE = _find_checkpoint_files()

# Confidence threshold — predictions below this are flagged as uncertain.
# Can be overridden via env var SER_CONFIDENCE_THRESHOLD (0.0–1.0).
_DEFAULT_THRESHOLD = 0.40
try:
    CONFIDENCE_THRESHOLD: float = float(os.environ.get("SER_CONFIDENCE_THRESHOLD", _DEFAULT_THRESHOLD))
    CONFIDENCE_THRESHOLD = max(0.0, min(1.0, CONFIDENCE_THRESHOLD))
except (TypeError, ValueError):
    CONFIDENCE_THRESHOLD = _DEFAULT_THRESHOLD


# ---------------------------------------------------------------------------
# Result dataclass
# ---------------------------------------------------------------------------
@dataclass
class EmotionResult:
    emotion:              str                # primary RAVDESS label (e.g. "happy")
    wheel_label:          str                # Plutchik wheel name (e.g. "Joy")
    emoji:                str                # UI emoji
    confidence:           float              # softmax probability of top class
    is_low_confidence:    bool               # True when confidence < threshold
    confidence_threshold: float
    probabilities:        Dict[str, float]   # all 8 class probabilities
    family:               str                # Plutchik family (e.g. "Joy")
    family_emotions:      List[str]          # intensity ladder in that family
    related_blends:       List[str]          # adjacent blends (labelled as possibilities)
    disclaimer:           str


# ---------------------------------------------------------------------------
# Lazy singleton model loader
# ---------------------------------------------------------------------------
class _ModelHolder:
    """Thread-safe singleton holding the loaded SERModel."""

    _instance: Optional["_ModelHolder"] = None
    _lock = threading.Lock()

    def __init__(self):
        self._model = None
        self._model_lock = threading.Lock()
        self._metadata: Optional[dict] = None
        self._loaded = False

    @classmethod
    def get(cls) -> "_ModelHolder":
        with cls._lock:
            if cls._instance is None:
                cls._instance = cls()
        return cls._instance

    def load(self) -> None:
        """Load checkpoint + metadata (idempotent after first load)."""
        with self._model_lock:
            if self._loaded:
                return

            if not BEST_CHECKPOINT.exists():
                raise FileNotFoundError(
                    f"SER checkpoint not found at '{BEST_CHECKPOINT}'. "
                    "Run `python -m ser.train` to train the model first."
                )

            import torch
            from ser.model import build_model

            logger.info(f"Loading SER checkpoint: {BEST_CHECKPOINT}")
            device = torch.device("cpu")  # always CPU for inference
            model = build_model()
            state = torch.load(BEST_CHECKPOINT, map_location=device, weights_only=True)
            model.load_state_dict(state)
            model.eval()
            self._model = model

            if METADATA_FILE.exists():
                self._metadata = json.loads(METADATA_FILE.read_text(encoding="utf-8"))
                logger.info(
                    f"SER model loaded — test_acc={self._metadata.get('training', {}).get('test_acc', 'N/A')}"
                )
            else:
                logger.warning("metadata.json not found; model loaded without metadata")
                self._metadata = {}

            self._loaded = True

    @property
    def model(self):
        if not self._loaded:
            self.load()
        return self._model


_holder = _ModelHolder.get()


# ---------------------------------------------------------------------------
# Public inference function
# ---------------------------------------------------------------------------
def predict_emotion(audio_path: Path) -> EmotionResult:
    """
    Run SER inference on an audio file.

    Parameters
    ----------
    audio_path : Path
        Path to any supported audio file (WAV preferred; the preprocessed
        16 kHz Whisper WAV is ideal).

    Returns
    -------
    EmotionResult
        Dataclass with primary emotion, wheel mapping, probabilities, etc.

    Raises
    ------
    FileNotFoundError  if `audio_path` does not exist
    FileNotFoundError  if the model checkpoint has not been trained yet
    RuntimeError       if audio cannot be decoded or is silent
    """
    import torch
    import torch.nn.functional as F
    import numpy as np
    from ser.preprocessing import preprocess_file
    from ser.labels import INDEX_TO_LABEL, WHEEL_MAP, ORDERED_LABELS, DISCLAIMER

    audio_path = Path(audio_path)
    if not audio_path.exists():
        raise FileNotFoundError(f"Audio file not found: {audio_path}")

    # Ensure model is loaded
    model = _holder.model

    # Preprocess — same pipeline as training, augment=False
    spec = preprocess_file(audio_path, augment=False)  # (128, 128) float32

    # Add batch + channel dims: (128, 128) → (1, 1, 128, 128)
    tensor = torch.from_numpy(spec).unsqueeze(0).unsqueeze(0)

    with torch.no_grad():
        logits = model(tensor)                        # (1, 8)
        probs  = F.softmax(logits, dim=1)[0]          # (8,)

    probs_np = probs.cpu().numpy().astype(float)

    top_idx    = int(np.argmax(probs_np))
    confidence = float(probs_np[top_idx])
    emotion    = INDEX_TO_LABEL[top_idx]

    # Build ordered probability dict
    probabilities = {ORDERED_LABELS[i]: round(float(probs_np[i]), 6) for i in range(len(ORDERED_LABELS))}

    wheel = WHEEL_MAP[emotion]

    return EmotionResult(
        emotion=emotion,
        wheel_label=wheel["wheel_label"],
        emoji=wheel["emoji"],
        confidence=round(confidence, 6),
        is_low_confidence=(confidence < CONFIDENCE_THRESHOLD),
        confidence_threshold=CONFIDENCE_THRESHOLD,
        probabilities=probabilities,
        family=wheel["family"],
        family_emotions=wheel["family_emotions"],
        related_blends=wheel["related_blends"],
        disclaimer=DISCLAIMER,
    )


def is_model_available() -> bool:
    """Return True if the checkpoint exists and can be used for inference."""
    global CHECKPOINT_DIR, BEST_CHECKPOINT, METADATA_FILE
    if not BEST_CHECKPOINT.exists():
        CHECKPOINT_DIR, BEST_CHECKPOINT, METADATA_FILE = _find_checkpoint_files()
    return BEST_CHECKPOINT.exists()

