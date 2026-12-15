import os
import sys
import time
from pathlib import Path

# Add backend directory to path
sys.path.insert(0, str(Path(__file__).resolve().parent))

from fastapi.testclient import TestClient
from app.main import app
from app.database.session import init_db
from app.services.transcription_service import run_transcription_sync

def test_full_e2e():
    print("=" * 60)
    print("STARTING VOXTEXT FULL END-TO-END VERIFICATION")
    print("=" * 60)

    init_db()

    with TestClient(app) as client:
        # 1. Health check
        res_health = client.get("/api/v1/health")
        assert res_health.status_code == 200, f"Health check failed: {res_health.text}"
        print("[1/9] Health check passed:", res_health.json())

        # 2. Registration
        reg_data = {
            "email": f"e2e_{int(time.time())}@example.com",
            "full_name": "E2E Test User",
            "password": "SecurePassword123!",
            "confirm_password": "SecurePassword123!"
        }
        res_reg = client.post("/api/v1/auth/register", json=reg_data)
        assert res_reg.status_code == 201, f"Registration failed: {res_reg.text}"
        token = res_reg.json()["access_token"]
        headers = {"Authorization": f"Bearer {token}"}
        print("[2/9] User registration succeeded:", reg_data["email"])

        # 3. Profile check
        res_me = client.get("/api/v1/auth/me", headers=headers)
        assert res_me.status_code == 200
        print("[3/9] Auth /me verified:", res_me.json()["full_name"])

        # 4. Upload real speech audio sample
        wav_path = Path(__file__).resolve().parent.parent / "sample_speech.wav"
        assert wav_path.exists(), f"Sample speech file not found: {wav_path}"

        with open(wav_path, "rb") as f:
            file_bytes = f.read()

        upload_res = client.post(
            "/api/v1/transcriptions",
            headers=headers,
            files={"file": ("sample_speech.wav", file_bytes, "audio/wav")},
            data={"title": "E2E Speech Test", "language": "en", "model_name": "tiny"}
        )
        assert upload_res.status_code == 201, f"Upload failed: {upload_res.text}"
        tx_data = upload_res.json()
        tx_id = tx_data["id"]
        print(f"[4/9] Audio uploaded successfully. Project ID: {tx_id}, duration: {tx_data.get('audio_duration_seconds')}s")

        # 5. Execute speech recognition
        print("[5/9] Running faster-whisper neural transcription engine...")
        run_transcription_sync(tx_id)

        # Verify status completed
        status_res = client.get(f"/api/v1/transcriptions/{tx_id}", headers=headers)
        assert status_res.status_code == 200
        tx_completed = status_res.json()
        assert tx_completed["status"] == "completed", f"Job status: {tx_completed['status']}, error: {tx_completed.get('error_message')}"
        print(f"[5/9] Speech recognition completed! Recognized text:")
        print(f"      \"{tx_completed['original_transcript']}\"")
        print(f"      Words: {tx_completed['word_count']}, Chars: {tx_completed['character_count']}")

        # 6. Edit transcript and save
        edit_text = tx_completed['original_transcript'] + "\n\nEdited by user during review."
        patch_res = client.patch(
            f"/api/v1/transcriptions/{tx_id}",
            headers=headers,
            json={"title": "E2E Speech Test (Reviewed)", "edited_transcript": edit_text}
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["title"] == "E2E Speech Test (Reviewed)"
        print("[6/9] Edited transcript saved and persisted.")

        # 7. Test Exports: TXT, DOCX, PDF
        res_txt = client.get(f"/api/v1/transcriptions/{tx_id}/download?format=txt", headers=headers)
        assert res_txt.status_code == 200
        assert len(res_txt.content) > 50

        res_docx = client.get(f"/api/v1/transcriptions/{tx_id}/download?format=docx", headers=headers)
        assert res_docx.status_code == 200
        assert res_docx.content[:4] == b"PK\x03\x04"

        res_pdf = client.get(f"/api/v1/transcriptions/{tx_id}/download?format=pdf", headers=headers)
        assert res_pdf.status_code == 200
        assert res_pdf.content[:5] == b"%PDF-"
        print(f"[7/9] Multi-format exports verified: TXT ({len(res_txt.content)}B), DOCX ({len(res_docx.content)}B), PDF ({len(res_pdf.content)}B).")

        # 8. Check Dashboard Stats
        stats_res = client.get("/api/v1/transcriptions/stats", headers=headers)
        assert stats_res.status_code == 200
        stats = stats_res.json()
        assert stats["total_transcriptions"] >= 1
        assert stats["total_words"] > 0
        print(f"[8/9] Real dashboard statistics verified: {stats}")

        # 9. Clean up / Delete project
        del_res = client.delete(f"/api/v1/transcriptions/{tx_id}", headers=headers)
        assert del_res.status_code == 200
        get_after_del = client.get(f"/api/v1/transcriptions/{tx_id}", headers=headers)
        assert get_after_del.status_code == 404
        print("[9/9] Project deleted and storage cleaned up.")

    print("=" * 60)
    print("ALL 9 END-TO-END VERIFICATION STEPS PASSED SUCCESSFULLY!")
    print("=" * 60)

if __name__ == "__main__":
    test_full_e2e()
