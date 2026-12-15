from typing import List
from pydantic import BaseModel

class LanguageItem(BaseModel):
    code: str
    name: str

class ModelItem(BaseModel):
    id: str
    name: str
    description: str
    recommended: bool = False

class ConfigResponse(BaseModel):
    languages: List[LanguageItem]
    models: List[ModelItem]
    device: str
    compute_type: str
