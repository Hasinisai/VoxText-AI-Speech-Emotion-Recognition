import os
import mimetypes
from datetime import datetime, timezone, timedelta
from typing import Optional
from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    status,
    UploadFile,
    File,
    Form,
    Query,
    BackgroundTasks,
    Request,
    Response
)
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session
from sqlalchemy import func, desc, asc

from app.api.deps import get_current_user
from app.database.session import get_db
from app.models.user import User
from app.models.transcription import Transcription
from app.schemas.transcription import (
    TranscriptionResponse,
    TranscriptionListResponse,
    TranscriptionListItem,
    TranscriptionUpdate,
    TranscriptionStatusResponse,
    DashboardStatsResponse
)
from app.services.audio_service import (
    save_uploaded_audio,
    delete_audio_file,
    get_audio_path
)
from app.services.transcription_service import (
    run_transcription_sync,
    WHISPER_LANGUAGES
)
from app.services.export_service import (
    generate_txt,
    generate_docx,
    generate_pdf
)

router = APIRouter(prefix="/transcriptions", tags=["transcriptions"])

@router.post("", response_model=TranscriptionResponse, status_code=status.HTTP_201_CREATED)
async def create_transcription_job(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    title: Optional[str] = Form(None),
    language: str = Form("auto"),
    model_name: str = Form("tiny"),
    include_timestamps: Optional[str] = Form(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    # Validate and save audio file
    storage_key, size_bytes, duration = await save_uploaded_audio(file)
    
    # Clean project title
    clean_title = title.strip() if title and title.strip() else os.path.splitext(file.filename)[0]
    mime_type = file.content_type or mimetypes.guess_type(file.filename)[0] or "audio/mpeg"

    transcription = Transcription(
        user_id=current_user.id,
        title=clean_title,
        original_filename=file.filename or "recording.webm",
        audio_storage_key=storage_key,
        audio_mime_type=mime_type,
        audio_size_bytes=size_bytes,
        audio_duration_seconds=duration,
        selected_language=language,
        model_name=model_name,
        status="queued"
    )
    db.add(transcription)
    db.commit()
    db.refresh(transcription)

    # Launch actual transcription worker in background
    background_tasks.add_task(run_transcription_sync, transcription.id)

    return transcription

@router.get("/stats", response_model=DashboardStatsResponse)
def get_user_dashboard_stats(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    user_txs = db.query(Transcription).filter(Transcription.user_id == current_user.id)
    
    total_count = user_txs.count()
    
    # Total duration
    durations = [tx.audio_duration_seconds for tx in user_txs if tx.audio_duration_seconds]
    total_duration = sum(durations) if durations else 0.0

    # Total words
    words = [tx.word_count for tx in user_txs if tx.word_count]
    total_words = sum(words) if words else 0

    # Recent count (last 7 days)
    seven_days_ago = datetime.now(timezone.utc) - timedelta(days=7)
    recent_count = user_txs.filter(Transcription.created_at >= seven_days_ago).count()

    return DashboardStatsResponse(
        total_transcriptions=total_count,
        total_duration_seconds=round(total_duration, 1),
        recent_count=recent_count,
        total_words=total_words
    )

@router.get("", response_model=TranscriptionListResponse)
def list_transcriptions(
    search: Optional[str] = Query(None),
    status: Optional[str] = Query(None),
    language: Optional[str] = Query(None),
    sort: str = Query("newest"),  # newest, oldest, title_asc, title_desc
    page: int = Query(1, ge=1),
    limit: int = Query(10, ge=1, le=100),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    query = db.query(Transcription).filter(Transcription.user_id == current_user.id)

    if search and search.strip():
        term = f"%{search.strip()}%"
        query = query.filter(
            (Transcription.title.ilike(term)) |
            (Transcription.original_filename.ilike(term)) |
            (Transcription.edited_transcript.ilike(term))
        )

    if status and status.lower() != "all":
        query = query.filter(Transcription.status == status.lower())

    if language and language.lower() != "all":
        query = query.filter(
            (Transcription.selected_language == language) |
            (Transcription.detected_language == language)
        )

    # Sorting
    if sort == "oldest":
        query = query.order_by(asc(Transcription.created_at))
    elif sort == "title_asc":
        query = query.order_by(asc(Transcription.title))
    elif sort == "title_desc":
        query = query.order_by(desc(Transcription.title))
    else:  # newest default
        query = query.order_by(desc(Transcription.created_at))

    total = query.count()
    pages = max(1, (total + limit - 1) // limit)
    offset = (page - 1) * limit
    items = query.offset(offset).limit(limit).all()

    return TranscriptionListResponse(
        items=items,
        total=total,
        page=page,
        limit=limit,
        pages=pages
    )

@router.get("/{transcription_id}", response_model=TranscriptionResponse)
def get_transcription(
    transcription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transcription project not found."
        )

    return tx

@router.get("/{transcription_id}/status", response_model=TranscriptionStatusResponse)
def get_transcription_status(
    transcription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transcription project not found."
        )

    return TranscriptionStatusResponse(
        id=tx.id,
        status=tx.status,
        error_message=tx.error_message,
        completed_at=tx.completed_at
    )

@router.patch("/{transcription_id}", response_model=TranscriptionResponse)
def update_transcription(
    transcription_id: str,
    update_in: TranscriptionUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transcription project not found."
        )

    if update_in.title is not None and update_in.title.strip():
        tx.title = update_in.title.strip()

    if update_in.edited_transcript is not None:
        tx.edited_transcript = update_in.edited_transcript
        tx.word_count = len(update_in.edited_transcript.split()) if update_in.edited_transcript else 0
        tx.character_count = len(update_in.edited_transcript)

    tx.updated_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(tx)
    return tx

@router.delete("/all")
def delete_all_transcriptions(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    user_txs = db.query(Transcription).filter(Transcription.user_id == current_user.id).all()
    count = len(user_txs)
    for tx in user_txs:
        delete_audio_file(tx.audio_storage_key)
        db.delete(tx)
    db.commit()
    return {
        "message": f"Successfully deleted {count} transcription projects.",
        "deleted_count": count
    }

@router.delete("/{transcription_id}")
def delete_transcription(
    transcription_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transcription project not found."
        )

    # Delete audio file from storage
    delete_audio_file(tx.audio_storage_key)

    db.delete(tx)
    db.commit()
    return {"message": "Transcription project deleted successfully."}

@router.get("/{transcription_id}/audio")
def stream_audio(
    transcription_id: str,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    """
    Stream audio file with full HTTP Range (206 Partial Content) support
    to allow smooth seeking and playback in browser <audio> tags.
    """
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found.")

    audio_path = get_audio_path(tx.audio_storage_key)
    if not audio_path.exists():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Audio file not found on disk.")

    file_size = audio_path.stat().st_size
    range_header = request.headers.get("range")

    if range_header:
        # e.g. "bytes=0-1024" or "bytes=1024-"
        try:
            byte1, byte2 = range_header.replace("bytes=", "").split("-")
            start = int(byte1)
            end = int(byte2) if byte2 else file_size - 1
        except ValueError:
            start = 0
            end = file_size - 1

        end = min(end, file_size - 1)
        content_length = (end - start) + 1

        def iterfile():
            with open(audio_path, "rb") as f:
                f.seek(start)
                remaining = content_length
                while remaining > 0:
                    chunk_size = min(64 * 1024, remaining)
                    data = f.read(chunk_size)
                    if not data:
                        break
                    remaining -= len(data)
                    yield data

        headers = {
            "Content-Range": f"bytes {start}-{end}/{file_size}",
            "Accept-Ranges": "bytes",
            "Content-Length": str(content_length),
            "Content-Type": tx.audio_mime_type,
        }
        return StreamingResponse(iterfile(), status_code=206, headers=headers)

    # Standard full response
    def full_iter():
        with open(audio_path, "rb") as f:
            while chunk := f.read(64 * 1024):
                yield chunk

    headers = {
        "Accept-Ranges": "bytes",
        "Content-Length": str(file_size),
        "Content-Type": tx.audio_mime_type,
    }
    return StreamingResponse(full_iter(), headers=headers)

@router.get("/{transcription_id}/download")
def download_export(
    transcription_id: str,
    format: str = Query("txt"),  # txt, docx, pdf
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db)
):
    tx = db.query(Transcription).filter(
        Transcription.id == transcription_id,
        Transcription.user_id == current_user.id
    ).first()

    if not tx:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transcription not found.")

    # Sanitize title for filename
    safe_title = "".join(c for c in tx.title if c.isalnum() or c in (" ", "-", "_")).strip() or "transcription"
    format_clean = format.lower().strip()

    if format_clean == "txt":
        content_bytes = generate_txt(tx)
        filename = f"{safe_title}.txt"
        media_type = "text/plain; charset=utf-8"
    elif format_clean == "docx":
        content_bytes = generate_docx(tx)
        filename = f"{safe_title}.docx"
        media_type = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    elif format_clean == "pdf":
        content_bytes = generate_pdf(tx)
        filename = f"{safe_title}.pdf"
        media_type = "application/pdf"
    else:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported format '{format}'. Supported formats: txt, docx, pdf"
        )

    headers = {
        "Content-Disposition": f'attachment; filename="{filename}"'
    }
    return Response(content=content_bytes, media_type=media_type, headers=headers)
