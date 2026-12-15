import io
import wave
import struct
from app.models.transcription import Transcription

def create_dummy_wav_bytes():
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(16000)
        # 0.5s of audio
        samples = [int(32767.0 * 0.1) for _ in range(8000)]
        wav.writeframes(struct.pack(f'<{len(samples)}h', *samples))
    return buf.getvalue()

def test_transcription_crud_and_isolation(client):
    # Register User A
    res_a = client.post("/api/v1/auth/register", json={
        "email": "alice@example.com",
        "full_name": "Alice Admin",
        "password": "Password123!",
        "confirm_password": "Password123!"
    })
    assert res_a.status_code == 201
    token_a = res_a.json()["access_token"]
    headers_a = {"Authorization": f"Bearer {token_a}"}

    # Register User B
    res_b = client.post("/api/v1/auth/register", json={
        "email": "bob@example.com",
        "full_name": "Bob Builder",
        "password": "Password123!",
        "confirm_password": "Password123!"
    })
    assert res_b.status_code == 201
    token_b = res_b.json()["access_token"]
    headers_b = {"Authorization": f"Bearer {token_b}"}

    # User A creates a transcription
    wav_data = create_dummy_wav_bytes()
    upload_res = client.post(
        "/api/v1/transcriptions",
        headers=headers_a,
        files={"file": ("speech.wav", wav_data, "audio/wav")},
        data={"title": "Alice Audio Project", "language": "en", "model_name": "tiny"}
    )
    assert upload_res.status_code == 201
    tx_data = upload_res.json()
    tx_id = tx_data["id"]
    assert tx_data["title"] == "Alice Audio Project"

    # User A can retrieve it
    get_res = client.get(f"/api/v1/transcriptions/{tx_id}", headers=headers_a)
    assert get_res.status_code == 200

    # User B CANNOT retrieve User A's transcription (Isolation check)
    isolated_res = client.get(f"/api/v1/transcriptions/{tx_id}", headers=headers_b)
    assert isolated_res.status_code == 404

    # User A updates the title and edited transcript
    update_res = client.patch(
        f"/api/v1/transcriptions/{tx_id}",
        headers=headers_a,
        json={"title": "Updated Alice Title", "edited_transcript": "Hello world from speech recognition."}
    )
    assert update_res.status_code == 200
    updated_data = update_res.json()
    assert updated_data["title"] == "Updated Alice Title"
    assert updated_data["word_count"] == 5
    assert updated_data["edited_transcript"] == "Hello world from speech recognition."

    # User B CANNOT update User A's project
    b_update = client.patch(
        f"/api/v1/transcriptions/{tx_id}",
        headers=headers_b,
        json={"title": "Hacked Title"}
    )
    assert b_update.status_code == 404

    # User A deletes project
    del_res = client.delete(f"/api/v1/transcriptions/{tx_id}", headers=headers_a)
    assert del_res.status_code == 200

    # Confirm deletion
    get_del = client.get(f"/api/v1/transcriptions/{tx_id}", headers=headers_a)
    assert get_del.status_code == 404

def test_delete_all_transcriptions(client):
    # Register user
    res = client.post("/api/v1/auth/register", json={
        "email": "bulk_delete_user@example.com",
        "full_name": "Bulk Deleter",
        "password": "Password123!",
        "confirm_password": "Password123!"
    })
    assert res.status_code == 201
    token = res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Upload two projects
    wav_data = create_dummy_wav_bytes()
    for i in range(2):
        up = client.post(
            "/api/v1/transcriptions",
            headers=headers,
            files={"file": (f"audio_{i}.wav", wav_data, "audio/wav")},
            data={"title": f"Batch Item {i}", "language": "en", "model_name": "tiny"}
        )
        assert up.status_code == 201

    # Check count is 2
    list_res = client.get("/api/v1/transcriptions", headers=headers)
    assert list_res.status_code == 200
    assert list_res.json()["total"] == 2

    # Bulk delete all projects
    del_all = client.delete("/api/v1/transcriptions/all", headers=headers)
    assert del_all.status_code == 200
    assert del_all.json()["deleted_count"] == 2

    # Verify count is now 0
    list_after = client.get("/api/v1/transcriptions", headers=headers)
    assert list_after.status_code == 200
    assert list_after.json()["total"] == 0
