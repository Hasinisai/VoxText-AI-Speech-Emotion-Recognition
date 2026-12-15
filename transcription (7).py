from datetime import datetime
from typing import Optional, List, Any
from pydantic import BaseModel, Field, ConfigDict

class TranscriptionUpdate(BaseModel):
    title: Optional[str] = Field(None, min_length=1, max_length=255)
    edited_transcript: Optional[str] = None

class SegmentItem(BaseModel):
    id: int
    start: float
    end: float
    text: str

class TranscriptionResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: int
    title: str
    original_filename: str
    audio_storage_key: str
    audio_mime_type: str
    audio_size_bytes: int
    audio_duration_seconds: Optional[float] = None
    selected_language: str
    detected_language: Optional[str] = None
    model_name: str
    status: str
    original_transcript: str
    edited_transcript: str
    word_count: int
    character_count: int
    segments_json: Optional[str] = None
    error_message: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    completed_at: Optional[datetime] = None

class TranscriptionListItem(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    original_filename: str
    audio_duration_seconds: Optional[float] = None
    selected_language: str
    detected_language: Optional[str] = None
    model_name: str
    status: str
    word_count: int
    created_at: datetime
    completed_at: Optional[datetime] = None

class TranscriptionListResponse(BaseModel):
    items: List[TranscriptionListItem]
    total: int
    page: int
    limit: int
    pages: int

class TranscriptionStatusResponse(BaseModel):
    id: str
    status: str
    error_message: Optional[str] = None
    completed_at: Optional[datetime] = None

class DashboardStatsResponse(BaseModel):
    total_transcriptions: int
    total_duration_seconds: float
    recent_count: int
    total_words: int
