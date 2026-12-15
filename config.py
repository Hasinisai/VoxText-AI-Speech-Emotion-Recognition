from fastapi import APIRouter
from app.core.config import settings
from app.schemas.config import ConfigResponse, LanguageItem, ModelItem
from app.services.transcription_service import WHISPER_LANGUAGES, AVAILABLE_MODELS

router = APIRouter(prefix="/config", tags=["config"])

@router.get("", response_model=ConfigResponse)
def get_config():
    # Sort languages alphabetically by name, keeping "auto" first
    lang_items = []
    if "auto" in WHISPER_LANGUAGES:
        lang_items.append(LanguageItem(code="auto", name=WHISPER_LANGUAGES["auto"]))
    
    other_langs = [
        LanguageItem(code=code, name=name)
        for code, name in WHISPER_LANGUAGES.items()
        if code != "auto"
    ]
    other_langs.sort(key=lambda x: x.name)
    lang_items.extend(other_langs)

    model_items = [
        ModelItem(
            id=m["id"],
            name=m["name"],
            description=m["description"],
            recommended=m["recommended"]
        )
        for m in AVAILABLE_MODELS
    ]

    return ConfigResponse(
        languages=lang_items,
        models=model_items,
        device=settings.TRANSCRIPTION_DEVICE,
        compute_type=settings.TRANSCRIPTION_COMPUTE_TYPE
    )

@router.get("/languages")
def get_languages():
    cfg = get_config()
    return cfg.languages

@router.get("/models")
def get_models():
    cfg = get_config()
    return cfg.models
