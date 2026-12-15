import os
from pathlib import Path
from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=True, extra="ignore")

    PROJECT_NAME: str = "VoxText AI Voice-to-Text"
    API_V1_STR: str = "/api/v1"
    
    # Security
    SECRET_KEY: str = "voxtext-super-secret-development-jwt-key-change-in-prod-2026"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 24 hours
    
    # Database
    DATABASE_URL: str = "sqlite:///./voxtext.db"
    
    # CORS
    CORS_ORIGINS: List[str] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:4173",
    ]

    # File Uploads
    UPLOAD_DIR: str = str(Path(__file__).resolve().parent.parent.parent / "uploads")
    MAX_UPLOAD_SIZE_MB: int = 50
    ALLOWED_AUDIO_EXTENSIONS: List[str] = [
        ".wav", ".mp3", ".m4a", ".flac", ".ogg", ".webm", ".aac"
    ]
    
    # Speech Recognition
    TRANSCRIPTION_MODEL: str = "tiny"  # tiny, base, small
    TRANSCRIPTION_DEVICE: str = "cpu"  # cpu or cuda
    TRANSCRIPTION_COMPUTE_TYPE: str = "int8"  # int8, float16, float32

settings = Settings()

# Ensure uploads directory exists
os.makedirs(settings.UPLOAD_DIR, exist_ok=True)
