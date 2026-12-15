from datetime import datetime, timezone
from app.models.transcription import Transcription
from app.services.export_service import generate_txt, generate_docx, generate_pdf

def test_export_generation():
    dummy_tx = Transcription(
        id="test-uuid-1234",
        user_id=1,
        title="Quarterly Earnings Call",
        original_filename="earnings.mp3",
        audio_storage_key="test.mp3",
        audio_mime_type="audio/mpeg",
        audio_size_bytes=102400,
        audio_duration_seconds=124.5,
        selected_language="en",
        detected_language="English",
        model_name="tiny",
        status="completed",
        original_transcript="First paragraph of speech.\n\nSecond paragraph of discussion.",
        edited_transcript="First paragraph of speech edited.\n\nSecond paragraph of discussion with revisions.",
        word_count=13,
        character_count=85,
        created_at=datetime.now(timezone.utc)
    )

    # Test TXT export
    txt_bytes = generate_txt(dummy_tx)
    assert isinstance(txt_bytes, bytes)
    txt_str = txt_bytes.decode("utf-8")
    assert "Project: Quarterly Earnings Call" in txt_str
    assert "First paragraph of speech edited." in txt_str

    # Test DOCX export
    docx_bytes = generate_docx(dummy_tx)
    assert isinstance(docx_bytes, bytes)
    assert len(docx_bytes) > 500
    # Check DOCX zip file signature PK\x03\x04
    assert docx_bytes[:4] == b"PK\x03\x04"

    # Test PDF export
    pdf_bytes = generate_pdf(dummy_tx)
    assert isinstance(pdf_bytes, bytes)
    assert len(pdf_bytes) > 500
    # Check PDF header signature %PDF-
    assert pdf_bytes[:5] == b"%PDF-"
