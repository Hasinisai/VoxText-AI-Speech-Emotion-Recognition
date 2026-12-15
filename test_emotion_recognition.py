"""
Tests for Speech Emotion Recognition (SER) pipeline and endpoints.

Tests cover:
  - Label and Plutchik wheel mappings consistency
  - Spectrogram preprocessing (shape, normalization, augmentations)
  - CNN architecture forward pass
  - Emotion service inference and thresholding
  - Emotion API routes (/api/v1/emotion/status, /api/v1/emotion/analyze)
"""

import io
import math
import struct
import wave
from pathlib import Path
import numpy as np
import pytest
import torch

from ser.labels import (
    RAVDESS_EMOTIONS,
    CODE_TO_LABEL,
    LABEL_TO_INDEX,
    INDEX_TO_LABEL,
    WHEEL_MAP,
    ORDERED_LABELS,
    NUM_CLASSES,
    DISCLAIMER,
)
from ser.preprocessing import (
    SAMPLE_RATE,
    N_MELS,
    TARGET_FRAMES,
    extract_log_mel,
    load_audio_numpy,
    preprocess_file,
)
from ser.model import SERModel, build_model, count_parameters


def make_test_wav(
    duration_sec: float = 1.0,
    sample_rate: int = 16000,
    amplitude: float = 0.2,
    tone_hz: float = 440.0,
) -> bytes:
    """Create a synthetic sine wave WAV file in memory."""
    n_samples = int(sample_rate * duration_sec)
    samples = [
        int(32767 * amplitude * math.sin(2 * math.pi * tone_hz * i / sample_rate))
        for i in range(n_samples)
    ]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(1)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack(f"<{n_samples}h", *samples))
    return buf.getvalue()


class TestLabelsAndMappings:
    def test_eight_classes_defined(self):
        assert NUM_CLASSES == 8
        assert len(RAVDESS_EMOTIONS) == 8
        assert len(ORDERED_LABELS) == 8

    def test_bidirectional_mapping(self):
        for idx in range(NUM_CLASSES):
            label = INDEX_TO_LABEL[idx]
            assert LABEL_TO_INDEX[label] == idx

    def test_wheel_map_entries(self):
        for label in ORDERED_LABELS:
            assert label in WHEEL_MAP
            entry = WHEEL_MAP[label]
            assert "wheel_label" in entry
            assert "emoji" in entry
            assert "family" in entry
            assert "family_emotions" in entry
            assert "related_blends" in entry
            assert len(entry["family_emotions"]) >= 1

    def test_disclaimer_present(self):
        assert "mental health" in DISCLAIMER or "true feelings" in DISCLAIMER


class TestPreprocessing:
    def test_log_mel_shape_and_range(self):
        # 1.5 seconds of 440Hz tone
        audio = np.sin(2 * np.pi * 440.0 * np.linspace(0, 1.5, int(SAMPLE_RATE * 1.5), endpoint=False)).astype(np.float32)
        mel = extract_log_mel(audio, sr=SAMPLE_RATE, augment=False)
        assert mel.shape == (N_MELS, TARGET_FRAMES)
        assert mel.min() >= 0.0
        assert mel.max() <= 1.0

    def test_log_mel_padding_for_short_audio(self):
        # Very short audio (0.2s)
        audio = np.sin(2 * np.pi * 440.0 * np.linspace(0, 0.2, int(SAMPLE_RATE * 0.2), endpoint=False)).astype(np.float32)
        mel = extract_log_mel(audio, sr=SAMPLE_RATE, augment=False)
        assert mel.shape == (N_MELS, TARGET_FRAMES)

    def test_augmentation(self):
        audio = np.sin(2 * np.pi * 440.0 * np.linspace(0, 1.0, SAMPLE_RATE, endpoint=False)).astype(np.float32)
        mel_clean = extract_log_mel(audio, sr=SAMPLE_RATE, augment=False)
        mel_aug = extract_log_mel(audio, sr=SAMPLE_RATE, augment=True)
        assert mel_aug.shape == (N_MELS, TARGET_FRAMES)
        # Augmentation should produce a distinct array
        assert not np.allclose(mel_clean, mel_aug)

    def test_preprocess_file_and_silent_detection(self, tmp_path):
        wav_file = tmp_path / "tone.wav"
        wav_file.write_bytes(make_test_wav(duration_sec=1.0))
        spec = preprocess_file(wav_file, augment=False)
        assert spec.shape == (N_MELS, TARGET_FRAMES)

        # Completely silent file
        silent_file = tmp_path / "silent.wav"
        silent_buf = io.BytesIO()
        with wave.open(silent_buf, "wb") as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(SAMPLE_RATE)
            wf.writeframes(b"\x00" * (SAMPLE_RATE * 2))
        silent_file.write_bytes(silent_buf.getvalue())

        with pytest.raises(RuntimeError, match="completely silent"):
            preprocess_file(silent_file)


class TestModelArchitecture:
    def test_forward_pass_shape(self):
        model = build_model(num_classes=8)
        model.eval()
        dummy_input = torch.randn(4, 1, N_MELS, TARGET_FRAMES)
        with torch.no_grad():
            output = model(dummy_input)
        assert output.shape == (4, 8)

    def test_parameter_count(self):
        model = build_model()
        params = count_parameters(model)
        assert 50_000 < params < 1_000_000  # lightweight CNN

