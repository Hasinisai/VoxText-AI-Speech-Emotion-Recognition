import uuid
from datetime import datetime, timezone
from sqlalchemy import Column, String, Integer, Float, Text, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from app.database.session import Base

def utc_now():
    return datetime.now(timezone.utc)

class Transcription(Base):
    __tablename__ = "transcriptions"

    id = Column(String(36), primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    
    title = Column(String(255), nullable=False)
    original_filename = Column(String(255), nullable=False)
    audio_storage_key = Column(String(255), nullable=False)
    audio_mime_type = Column(String(100), nullable=False)
    audio_size_bytes = Column(Integer, nullable=False)
    audio_duration_seconds = Column(Float, nullable=True)
    
    selected_language = Column(String(50), default="auto", nullable=False)
    detected_language = Column(String(50), nullable=True)
    model_name = Column(String(50), default="tiny", nullable=False)
    status = Column(String(50), default="queued", nullable=False)  # queued, processing, completed, failed
    
    original_transcript = Column(Text, default="", nullable=False)
    edited_transcript = Column(Text, default="", nullable=False)
    word_count = Column(Integer, default=0, nullable=False)
    character_count = Column(Integer, default=0, nullable=False)
    
    segments_json = Column(Text, nullable=True)  # JSON formatted segment timestamps
    error_message = Column(Text, nullable=True)
    
    created_at = Column(DateTime, default=utc_now, nullable=False)
    updated_at = Column(DateTime, default=utc_now, onupdate=utc_now, nullable=False)
    completed_at = Column(DateTime, nullable=True)

    user = relationship("User", back_populates="transcriptions")
