"""
RAVDESS emotion label definitions and Plutchik wheel mapping.

RAVDESS filename convention (speech files):
  Modality-VocalChannel-Emotion-Intensity-Statement-Repetition-Actor.wav
  Field index (1-based): 3rd field is the emotion code.

This module is the single source of truth for all label ↔ index ↔ UI mappings.
"""

from __future__ import annotations
from typing import Dict, List

# ---------------------------------------------------------------------------
# Primary RAVDESS class definitions
# index = position in model output vector (0-based)
# ---------------------------------------------------------------------------

RAVDESS_EMOTIONS: Dict[str, Dict] = {
    "neutral":   {"code": "01", "index": 0},
    "calm":      {"code": "02", "index": 1},
    "happy":     {"code": "03", "index": 2},
    "sad":       {"code": "04", "index": 3},
    "angry":     {"code": "05", "index": 4},
    "fearful":   {"code": "06", "index": 5},
    "disgust":   {"code": "07", "index": 6},
    "surprised": {"code": "08", "index": 7},
}

# code → label name (used during dataset parsing)
CODE_TO_LABEL: Dict[str, str] = {
    v["code"]: k for k, v in RAVDESS_EMOTIONS.items()
}

# label → model output index
LABEL_TO_INDEX: Dict[str, int] = {
    k: v["index"] for k, v in RAVDESS_EMOTIONS.items()
}

# model output index → label name
INDEX_TO_LABEL: Dict[int, str] = {
    v["index"]: k for k, v in RAVDESS_EMOTIONS.items()
}

NUM_CLASSES: int = len(RAVDESS_EMOTIONS)

# ---------------------------------------------------------------------------
# Plutchik emotion wheel UI mapping
# Maps each RAVDESS class to its primary Plutchik wheel family and emoji.
# Secondary blends are listed as *related possibilities*, not confirmed.
# ---------------------------------------------------------------------------

WHEEL_MAP: Dict[str, Dict] = {
    "neutral": {
        "wheel_label":       "Neutral",
        "emoji":             "😐",
        "family":            "Neutral",
        "family_emotions":   ["Neutral"],
        "related_blends":    [],
    },
    "calm": {
        "wheel_label":       "Serenity",
        "emoji":             "😌",
        "family":            "Joy",
        "family_emotions":   ["Serenity", "Joy", "Ecstasy"],
        "related_blends":    ["Love (Joy + Trust)", "Optimism (Anticipation + Joy)"],
    },
    "happy": {
        "wheel_label":       "Joy",
        "emoji":             "😊",
        "family":            "Joy",
        "family_emotions":   ["Serenity", "Joy", "Ecstasy"],
        "related_blends":    ["Love (Joy + Trust)", "Optimism (Anticipation + Joy)"],
    },
    "sad": {
        "wheel_label":       "Sadness",
        "emoji":             "😢",
        "family":            "Sadness",
        "family_emotions":   ["Pensiveness", "Sadness", "Grief"],
        "related_blends":    ["Disapproval (Surprise + Sadness)", "Remorse (Sadness + Disgust)"],
    },
    "angry": {
        "wheel_label":       "Anger",
        "emoji":             "😠",
        "family":            "Anger",
        "family_emotions":   ["Annoyance", "Anger", "Rage"],
        "related_blends":    ["Contempt (Disgust + Anger)", "Aggressiveness (Anger + Anticipation)"],
    },
    "fearful": {
        "wheel_label":       "Fear",
        "emoji":             "😨",
        "family":            "Fear",
        "family_emotions":   ["Apprehension", "Fear", "Terror"],
        "related_blends":    ["Submission (Trust + Fear)", "Awe (Fear + Surprise)"],
    },
    "disgust": {
        "wheel_label":       "Disgust",
        "emoji":             "🤢",
        "family":            "Disgust",
        "family_emotions":   ["Boredom", "Disgust", "Loathing"],
        "related_blends":    ["Remorse (Sadness + Disgust)", "Contempt (Disgust + Anger)"],
    },
    "surprised": {
        "wheel_label":       "Surprise",
        "emoji":             "😲",
        "family":            "Surprise",
        "family_emotions":   ["Distraction", "Surprise", "Amazement"],
        "related_blends":    ["Awe (Fear + Surprise)", "Disapproval (Surprise + Sadness)"],
    },
}

# Disclaimer shown in all UI responses — per spec §8
DISCLAIMER: str = (
    "This feature estimates vocal emotion from acoustic patterns only. "
    "It does not reflect your true feelings, diagnose any condition, "
    "or infer personality. RAVDESS contains acted speech, so accuracy "
    "on natural conversation may differ from dataset results."
)

# Labels list in index order — used to build DataLoader class lists
ORDERED_LABELS: List[str] = [
    INDEX_TO_LABEL[i] for i in range(NUM_CLASSES)
]

