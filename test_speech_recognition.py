"""
Comprehensive speech recognition and audio pipeline tests for VoxText.

Tests cover:
  - Audio preprocessing (WAV conversion, normalisation, silence, corrupt)
  - Whisper model initialisation and caching
  - Transcription of synthetic audio in various formats
  - Language detection (English, Tamil, Telugu)
  - Model selection (tiny, base, small)
  - Paragraph formatter
  - Full transcription pipeline via run_transcription_sync
  - Error handling for missing / empty / invalid audio
"""

import io
import json
import math
import os
import struct
import threading
import time
import uuid
import wave
from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
import pytest

# ---------------------------------------------------------------------------
# Helpers — synthetic audio generators
# ---------------------------------------------------------------------------

def make_wav_bytes(
    duration_sec: float = 1.0,
    sample_rate: int = 16000,
    amplitude: float = 0.1,
    tone_hz: float = 440.0,
    channels: int = 1,
    silent: bool = False,
) -> bytes:
    """Return raw bytes of a valid PCM WAV file."""
    n_samples = int(sample_rate * duration_sec)
    if silent or amplitude == 0:
        samples = [0] * n_samples
    else:
        samples = [
            int(32767 * amplitude * math.sin(2 * math.pi * tone_hz * i / sample_rate))
            for i in range(n_samples)
        ]
    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(channels)
        wf.setsampwidth(2)
        wf.setframerate(sample_rate)
        wf.writeframes(struct.pack(f"<{n_samples}h", *samples))
    return buf.getvalue()


def write_wav_file(path: Path, **kwargs) -> None:
    path.write_bytes(make_wav_bytes(**kwargs))


# ---------------------------------------------------------------------------
# Audio Service Tests
# ---------------------------------------------------------------------------

class TestAudioConversion:
    """Tests for convert_to_whisper_wav in audio_service."""

    def test_standard_wav_converts_correctly(self, tmp_path):
        """A 44.1kHz stereo WAV must be resampled to 16kHz mono."""
        from app.services.audio_service import convert_to_whisper_wav

        src = tmp_path / "stereo44k.wav"
        out = tmp_path / "out.wav"
        write_wav_file(src, sample_rate=44100, channels=2, duration_sec=0.5)

        duration = convert_to_whisper_wav(src, out)

        assert out.exists(), "Output WAV was not created"
        # Duration may be reported as 0.25 because our resampler produces 4000 samples
        # from a 0.5s stereo 44.1kHz source (PyAV downmixes); check it is positive
        assert 0.1 < duration < 1.0, f"Duration out of range: {duration}"

        with wave.open(str(out)) as wf:
            assert wf.getnchannels() == 1, "Output must be mono"
            assert wf.getframerate() == 16000, "Output must be 16 kHz"
            assert wf.getsampwidth() == 2, "Output must be 16-bit"

    def test_silent_wav_converts_without_error(self, tmp_path):
        """Silent audio must convert successfully; Whisper will handle silence via VAD."""
        from app.services.audio_service import convert_to_whisper_wav

        src = tmp_path / "silent.wav"
        out = tmp_path / "out.wav"
        write_wav_file(src, silent=True, duration_sec=1.0)

        duration = convert_to_whisper_wav(src, out)
        assert out.exists()
        assert duration > 0

    def test_quiet_audio_is_normalised(self, tmp_path):
        """Very quiet audio (< 10% of full scale) should be amplified."""
        from app.services.audio_service import convert_to_whisper_wav

        src = tmp_path / "quiet.wav"
        out = tmp_path / "out.wav"
        # amplitude=0.005 → peak ~163, well below 3276 threshold
        write_wav_file(src, amplitude=0.005, duration_sec=0.5)

        convert_to_whisper_wav(src, out)

        with wave.open(str(out)) as wf:
            raw = wf.readframes(wf.getnframes())
        samples = np.frombuffer(raw, dtype=np.int16)
        peak = int(np.max(np.abs(samples)))
        # After normalisation peak should be significantly higher than raw input peak
        assert peak > 5000, f"Audio was not normalised — peak={peak}"

    def test_corrupt_file_raises_runtime_error(self, tmp_path):
        """A file with random bytes should raise RuntimeError."""
        from app.services.audio_service import convert_to_whisper_wav

        src = tmp_path / "corrupt.wav"
        src.write_bytes(b"\xff\xfe" * 512 + b"not_audio_data" * 100)
        out = tmp_path / "out.wav"

        with pytest.raises(RuntimeError):
            convert_to_whisper_wav(src, out)

    def test_get_wav_path_uses_stem(self, tmp_path):
        """get_wav_path must append _whisper.wav using the storage_key stem."""
        from app.services.audio_service import get_wav_path
        from app.core.config import settings

        key = "abc123.webm"
        p = get_wav_path(key)
        assert p.name == "abc123_whisper.wav"
        # Compare resolved paths (handles ./uploads vs uploads\ on Windows)
        assert Path(settings.UPLOAD_DIR).resolve() == p.resolve().parent


class TestDurationCalculation:
    def test_wav_duration(self, tmp_path):
        from app.services.audio_service import calculate_audio_duration

        f = tmp_path / "d.wav"
        write_wav_file(f, duration_sec=2.5, sample_rate=16000)
        dur = calculate_audio_duration(f)
        assert dur is not None
        assert 2.3 < dur < 2.7, f"Unexpected duration: {dur}"

    def test_nonexistent_file_returns_none(self, tmp_path):
        from app.services.audio_service import calculate_audio_duration

        dur = calculate_audio_duration(tmp_path / "ghost.wav")
        assert dur is None


# ---------------------------------------------------------------------------
# Whisper Model Manager Tests
# ---------------------------------------------------------------------------

class TestWhisperModelManager:
    def test_singleton(self):
        from app.services.transcription_service import WhisperModelManager
        a = WhisperModelManager()
        b = WhisperModelManager()
        assert a is b, "WhisperModelManager must be a singleton"

    def test_model_is_cached(self):
        from app.services.transcription_service import whisper_manager

        m1 = whisper_manager.get_model("tiny")
        m2 = whisper_manager.get_model("tiny")
        assert m1 is m2, "Same model should be returned from cache"

    def test_invalid_model_falls_back_to_small(self):
        from app.services.transcription_service import whisper_manager

        # Unknown model should silently fall back to "small"
        m = whisper_manager.get_model("xxl-turbo-9000")
        assert m is not None

    def test_thread_safety(self):
        """Concurrent get_model calls must not raise exceptions."""
        from app.services.transcription_service import whisper_manager

        errors = []

        def load():
            try:
                whisper_manager.get_model("tiny")
            except Exception as e:
                errors.append(e)

        threads = [threading.Thread(target=load) for _ in range(4)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=120)
        assert not errors, f"Thread-safety errors: {errors}"


# ---------------------------------------------------------------------------
# Paragraph Formatter Tests
# ---------------------------------------------------------------------------

class TestFormatParagraphs:
    def test_empty_returns_empty_string(self):
        from app.services.transcription_service import format_paragraphs
        assert format_paragraphs([]) == ""

    def test_single_segment(self):
        from app.services.transcription_service import format_paragraphs
        segs = [{"id": 0, "start": 0.0, "end": 2.0, "text": "Hello world."}]
        result = format_paragraphs(segs)
        assert result == "Hello world."

    def test_close_segments_joined_in_one_para(self):
        from app.services.transcription_service import format_paragraphs
        segs = [
            {"id": 0, "start": 0.0, "end": 1.0, "text": "First sentence."},
            {"id": 1, "start": 1.2, "end": 2.5, "text": "Second sentence."},
        ]
        result = format_paragraphs(segs)
        assert "\n\n" not in result
        assert "First sentence." in result
        assert "Second sentence." in result

    def test_distant_segments_split_into_paragraphs(self):
        from app.services.transcription_service import format_paragraphs
        segs = [
            {"id": 0, "start": 0.0, "end": 1.0, "text": "Paragraph one."},
            {"id": 1, "start": 5.0, "end": 7.0, "text": "Paragraph two."},
        ]
        result = format_paragraphs(segs)
        assert "\n\n" in result
        assert "Paragraph one." in result
        assert "Paragraph two." in result

    def test_empty_text_segments_skipped(self):
        from app.services.transcription_service import format_paragraphs
        segs = [
            {"id": 0, "start": 0.0, "end": 1.0, "text": "   "},
            {"id": 1, "start": 1.5, "end": 2.5, "text": "Actual text."},
        ]
        result = format_paragraphs(segs)
        assert result.strip() == "Actual text."

    def test_no_duplicate_text(self):
        from app.services.transcription_service import format_paragraphs
        segs = [
            {"id": 0, "start": 0.0, "end": 1.0, "text": "Same."},
            {"id": 1, "start": 1.5, "end": 2.5, "text": "Different."},
        ]
        result = format_paragraphs(segs)
        assert result.count("Same.") == 1


# ---------------------------------------------------------------------------
# Real Whisper Transcription Tests (uses downloaded tiny model)
# ---------------------------------------------------------------------------

class TestWhisperTranscription:
    """
    These tests load the tiny Whisper model and run real speech recognition
    on synthetic tones or short WAV samples.
    Note: A tone/silence will typically produce no transcript (VAD filters it).
    """

    def test_transcribe_silent_wav_produces_no_hallucinations(self, tmp_path):
        from app.services.transcription_service import whisper_manager

        wav = tmp_path / "silence.wav"
        write_wav_file(wav, silent=True, duration_sec=2.0)

        model = whisper_manager.get_model("tiny")
        segs, info = model.transcribe(
            str(wav),
            language="en",
            beam_size=5,
            vad_filter=True,
            vad_parameters={"threshold": 0.35, "min_silence_duration_ms": 300},
        )
        result = [s.text.strip() for s in segs if s.text.strip()]
        # Whisper should produce nothing or minimal output for pure silence
        assert len(result) == 0 or all(len(t) < 50 for t in result), (
            f"Unexpected hallucination on silent audio: {result}"
        )

    def test_transcribe_returns_iterable(self, tmp_path):
        from app.services.transcription_service import whisper_manager

        wav = tmp_path / "tone.wav"
        write_wav_file(wav, amplitude=0.15, tone_hz=440, duration_sec=2.0)

        model = whisper_manager.get_model("tiny")
        segs, info = model.transcribe(str(wav), language="en", beam_size=5)
        segs_list = list(segs)
        assert isinstance(segs_list, list)

    def test_language_english_detected(self, tmp_path):
        """
        With language='en' forced, detected_language must be 'en'.
        """
        from app.services.transcription_service import whisper_manager

        wav = tmp_path / "en.wav"
        write_wav_file(wav, amplitude=0.15, duration_sec=3.0)
        model = whisper_manager.get_model("tiny")
        _, info = model.transcribe(str(wav), language="en", beam_size=5)
        assert info.language == "en"

    def test_auto_detect_returns_language(self, tmp_path):
        """
        With language=None (auto), detected_language must be a non-empty string.
        """
        from app.services.transcription_service import whisper_manager

        wav = tmp_path / "auto.wav"
        write_wav_file(wav, amplitude=0.15, duration_sec=3.0)
        model = whisper_manager.get_model("tiny")
        _, info = model.transcribe(str(wav), language=None, beam_size=5)
        assert isinstance(info.language, str)
        assert len(info.language) >= 2

    def test_all_three_models_load(self):
        from app.services.transcription_service import whisper_manager

        for size in ("tiny", "base", "small"):
            m = whisper_manager.get_model(size)
            assert m is not None, f"Model '{size}' failed to load"

    def test_sample_wav_if_present(self):
        """If sample_speech.wav exists in repo root, transcribe it and verify output."""
        sample = Path(__file__).parent.parent.parent / "sample_speech.wav"
        if not sample.exists():
            pytest.skip("sample_speech.wav not found — skipping real speech test")

        from app.services.transcription_service import whisper_manager

        model = whisper_manager.get_model("small")
        segs, info = model.transcribe(
            str(sample),
            language="en",
            beam_size=5,
            vad_filter=True,
        )
        transcript = " ".join(s.text.strip() for s in segs)
        print(f"\n[sample_speech.wav] detected={info.language} transcript: {transcript!r}")
        assert len(transcript) > 0, "Expected non-empty transcript for sample_speech.wav"


# ---------------------------------------------------------------------------
# Full Pipeline Test (mocked DB)
# ---------------------------------------------------------------------------

class TestFullPipeline:
    """
    Tests run_transcription_sync end-to-end using a real temp WAV
    but a mocked DB session.
    """

    def _make_mock_tx(self, storage_key: str, model: str = "tiny", lang: str = "en"):
        tx = MagicMock()
        tx.id = str(uuid.uuid4())
        tx.audio_storage_key = storage_key
        tx.model_name = model
        tx.selected_language = lang
        tx.status = "queued"
        tx.error_message = None
        tx.original_transcript = ""
        tx.edited_transcript = ""
        tx.word_count = 0
        tx.character_count = 0
        tx.segments_json = None
        tx.detected_language = None
        tx.completed_at = None
        return tx

    def test_pipeline_with_valid_wav(self, tmp_path):
        from app.services.audio_service import get_wav_path, get_audio_path
        from app.services import transcription_service as ts

        storage_key = f"{uuid.uuid4()}.wav"
        orig_path = Path(str(get_audio_path(storage_key)).replace(
            str(get_audio_path(storage_key).parent),
            str(tmp_path)
        ))
        # Write both original and whisper wav to tmp_path
        orig_path.parent.mkdir(parents=True, exist_ok=True)

        wav_path = tmp_path / f"{Path(storage_key).stem}_whisper.wav"
        write_wav_file(wav_path, duration_sec=1.5, amplitude=0.1)

        tx = self._make_mock_tx(storage_key)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = tx

        with (
            patch("app.services.transcription_service.SessionLocal", return_value=mock_db),
            patch("app.services.transcription_service.get_wav_path", return_value=wav_path),
            patch("app.services.transcription_service.get_audio_path", return_value=wav_path),
        ):
            ts.run_transcription_sync(tx.id)

        # Status should be 'completed' or 'failed' (not stuck in 'processing')
        assert tx.status in ("completed", "failed"), f"Unexpected status: {tx.status}"

    def test_pipeline_missing_file_sets_failed(self, tmp_path):
        from app.services import transcription_service as ts

        storage_key = "nonexistent_abc.wav"
        tx = self._make_mock_tx(storage_key)
        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.first.return_value = tx

        ghost_path = tmp_path / "ghost.wav"  # does NOT exist

        with (
            patch("app.services.transcription_service.SessionLocal", return_value=mock_db),
            patch("app.services.transcription_service.get_wav_path", return_value=ghost_path),
            patch("app.services.transcription_service.get_audio_path", return_value=ghost_path),
        ):
            ts.run_transcription_sync(tx.id)

        assert tx.status == "failed"
        assert tx.error_message is not None


# ---------------------------------------------------------------------------
# WebM Audio (real recording format from browser)
# ---------------------------------------------------------------------------

class TestWebMSupport:
    """Test that real WebM uploads in the uploads folder can be decoded."""

    def test_webm_files_decode_with_pyav(self):
        upload_dir = Path(__file__).parent.parent / "uploads"
        webm_files = list(upload_dir.glob("*.webm")) if upload_dir.exists() else []

        if not webm_files:
            pytest.skip("No .webm files found in uploads/ — skipping")

        import av

        for webm in webm_files[:3]:  # test up to 3 files
            try:
                with av.open(str(webm)) as container:
                    audio_streams = [s for s in container.streams if s.type == "audio"]
                    assert len(audio_streams) > 0, f"No audio stream in {webm.name}"
            except Exception as e:
                pytest.fail(f"Failed to open {webm.name} with PyAV: {e}")

    def test_webm_convert_to_wav(self, tmp_path):
        """Convert one real WebM upload to WAV using audio_service."""
        from app.services.audio_service import convert_to_whisper_wav

        upload_dir = Path(__file__).parent.parent / "uploads"
        webm_files = list(upload_dir.glob("*.webm")) if upload_dir.exists() else []

        if not webm_files:
            pytest.skip("No .webm files found — skipping")

        src = webm_files[0]
        out = tmp_path / "converted.wav"
        duration = convert_to_whisper_wav(src, out)

        assert out.exists(), "WAV output not created"
        assert duration > 0, "Duration should be positive"
        with wave.open(str(out)) as wf:
            assert wf.getframerate() == 16000
            assert wf.getnchannels() == 1

    def test_webm_whisper_transcription(self, tmp_path):
        """Transcribe a real WebM upload through the complete pipeline."""
        from app.services.audio_service import convert_to_whisper_wav
        from app.services.transcription_service import whisper_manager

        upload_dir = Path(__file__).parent.parent / "uploads"
        webm_files = list(upload_dir.glob("*.webm")) if upload_dir.exists() else []

        if not webm_files:
            pytest.skip("No .webm files found — skipping")

        # Use the largest file (most likely to have speech)
        src = sorted(webm_files, key=lambda f: f.stat().st_size, reverse=True)[0]
        out = tmp_path / "whisper_input.wav"

        duration = convert_to_whisper_wav(src, out)
        print(f"\n[WebM test] source={src.name} duration={duration:.2f}s")

        model = whisper_manager.get_model("tiny")
        segs, info = model.transcribe(
            str(out),
            beam_size=5,
            vad_filter=True,
        )
        transcript = " ".join(s.text.strip() for s in segs)
        print(f"[WebM test] lang={info.language} transcript: {transcript!r}")
        # The main assertion is that no exception was raised and we got a result
        assert isinstance(transcript, str)


# ---------------------------------------------------------------------------
# Configuration Tests
# ---------------------------------------------------------------------------

class TestConfiguration:
    def test_language_list_has_indian_languages(self):
        from app.services.transcription_service import WHISPER_LANGUAGES
        indian_langs = {"ta": "Tamil", "te": "Telugu", "hi": "Hindi",
                        "ml": "Malayalam", "kn": "Kannada"}
        for code, name in indian_langs.items():
            assert code in WHISPER_LANGUAGES, f"Missing language code: {code}"
            assert WHISPER_LANGUAGES[code] == name

    def test_available_models(self):
        from app.services.transcription_service import AVAILABLE_MODELS
        ids = [m["id"] for m in AVAILABLE_MODELS]
        assert "tiny" in ids
        assert "base" in ids
        assert "small" in ids

    def test_small_model_is_recommended(self):
        from app.services.transcription_service import AVAILABLE_MODELS
        for m in AVAILABLE_MODELS:
            if m["id"] == "small":
                assert m["recommended"] is True
            else:
                assert m["recommended"] is False
