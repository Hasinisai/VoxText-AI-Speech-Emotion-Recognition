import os
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from sqlalchemy import text
from app.database.session import get_db
from app.core.config import settings

router = APIRouter(tags=["health"])

@router.get("/health")
def health_check(db: Session = Depends(get_db)):
    db_ok = False
    try:
        db.execute(text("SELECT 1"))
        db_ok = True
    except Exception as e:
        db_error = str(e)

    upload_dir_ok = os.path.exists(settings.UPLOAD_DIR) and os.access(settings.UPLOAD_DIR, os.W_OK)

    return {
        "status": "healthy" if db_ok and upload_dir_ok else "degraded",
        "database": "connected" if db_ok else "disconnected",
        "upload_directory": "ready" if upload_dir_ok else "error",
        "model_default": settings.TRANSCRIPTION_MODEL,
        "device": settings.TRANSCRIPTION_DEVICE,
        "compute_type": settings.TRANSCRIPTION_COMPUTE_TYPE
    }
