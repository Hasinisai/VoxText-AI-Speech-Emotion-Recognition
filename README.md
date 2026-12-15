# VoxText — AI Voice-to-Text Converter

VoxText is a production-grade, full-stack web application that converts spoken language into readable, editable digital text using local AI neural speech recognition models.

---

## Key Features

- **Microphone Voice Recording**: Real-time microphone capture using the browser `MediaRecorder` API with live HTML5 Canvas audio waveform visualizers, timer, pause, resume, retake, and silence warning alerts.
- **Audio File Upload**: Drag-and-drop or file browser upload supporting WAV, MP3, M4A, FLAC, OGG, and WebM formats up to 50MB with instant in-browser playback.
- **Genuine AI Speech Recognition**: Powered by local `faster-whisper` neural models (`tiny`, `base`, `small`). Runs privately on CPU (using `int8` quantization) or GPU without sending audio to third-party paid APIs.
- **Polished Document Editor**: Split-view editor featuring seekable audio streaming playback, debounced autosave, live word and character counters, and find-in-transcript search navigation.
- **Multi-Format Export**: Instant export to plain text (`.txt`), formatted Microsoft Word documents (`.docx`), and structured PDF files (`.pdf`).
- **User Dashboard & Analytics**: Dynamic statistics calculated from database records (total transcripts, audio duration processed, past 7 days count, total words transcribed).
- **History & Project Management**: Searchable and filterable project archive with sorting, project renaming, and confirmation-guarded deletion.
- **Secure Authentication & Data Isolation**: Password hashing using bcrypt, JWT session authentication, and cross-user data isolation.
- **Modern Responsive Design**: Clean SaaS interface built with Tailwind CSS, custom Inter typography, dark/light theme switching, and full mobile optimization.

---

## Tech Stack

### Frontend
- **Framework**: React 18 with TypeScript
- **Build Tool**: Vite
- **Styling**: Tailwind CSS & PostCSS
- **Icons**: Lucide React
- **Routing**: React Router DOM v6
- **HTTP Client**: Axios with interceptors & cookies

### Backend
- **Runtime**: Python 3.11+
- **API Framework**: FastAPI & Uvicorn
- **AI Speech Recognition**: `faster-whisper` (CTranslate2 & PyAV)
- **Database & ORM**: SQLite & SQLAlchemy
- **Security**: Direct `bcrypt` password hashing & `python-jose` JWT tokens
- **Document Generation**: `python-docx` (Word) & `reportlab` (PDF)
- **Audio Decoding & Inspection**: `soundfile` & `mutagen`
- **Testing**: `pytest` & `httpx`

---

## Project Structure

```
Voxtext/
├── backend/
│   ├── app/
│   │   ├── api/
│   │   │   ├── routes/
│   │   │   │   ├── auth.py            # Registration, login, profile, password change
│   │   │   │   ├── transcriptions.py  # Audio upload, list, stats, streaming, exports
│   │   │   │   ├── config.py          # Supported languages & models
│   │   │   │   └── health.py          # Health check & system diagnostics
│   │   │   └── deps.py                # JWT authentication dependencies
│   │   ├── core/
│   │   │   ├── config.py              # Pydantic Settings
│   │   │   └── security.py            # Bcrypt hashing & JWT utilities
│   │   ├── database/
│   │   │   └── session.py             # SQLAlchemy session & init_db
│   │   ├── models/
│   │   │   ├── user.py                # User database model
│   │   │   └── transcription.py       # Transcription database model
│   │   ├── schemas/                   # Pydantic validation models
│   │   ├── services/
│   │   │   ├── audio_service.py       # File validation & storage
│   │   │   ├── transcription_service.py # faster-whisper singleton & background worker
│   │   │   └── export_service.py      # TXT, DOCX & PDF generators
│   │   └── main.py                    # FastAPI application entrypoint
│   ├── tests/                         # Pytest test suite
│   ├── uploads/                       # Controlled audio file storage
│   ├── requirements.txt               # Backend Python dependencies
│   ├── verify_e2e.py                  # End-to-end verification script
│   └── pytest.ini                     # Pytest configuration
├── frontend/
│   ├── src/
│   │   ├── components/                # Reusable UI, Modal, Shell, AudioVisualizer
│   │   ├── context/                   # AuthContext, ToastContext
│   │   ├── features/                  # Landing, Auth, Dashboard, Workspace, Editor, History, Settings
│   │   ├── services/                  # Axios API client
│   │   ├── types/                     # TypeScript shared interfaces
│   │   ├── App.tsx                    # Route definitions and route guards
│   │   └── main.tsx                   # Frontend entry point
│   ├── tailwind.config.js             # Design tokens & color system
│   └── package.json                   # Frontend npm dependencies
└── README.md
```

---

## Getting Started

### Prerequisites

- **Node.js**: v18+ or v20+ / npm
- **Python**: 3.11+ (Python 3.11 64-bit recommended)

---

### Backend Setup

#### 1. Create and Activate Virtual Environment

**Windows (PowerShell):**
```powershell
cd backend
py -3.11 -m venv venv
.\venv\Scripts\Activate.ps1
```

**Linux / macOS:**
```bash
cd backend
python3 -m venv venv
source venv/bin/activate
```

#### 2. Install Dependencies

```bash
pip install -r requirements.txt
```

#### 3. Run Backend Server

```bash
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

The backend API will be available at `http://127.0.0.1:8000`.
Interactive API documentation is accessible at `http://127.0.0.1:8000/api/v1/docs`.

---

### Frontend Setup

#### 1. Install Dependencies

Open a second terminal window:

```bash
cd frontend
npm install
```

#### 2. Run Development Server

```bash
npm run dev
```

Open your browser at `http://localhost:5173`. The Vite development server automatically proxies `/api` requests to the FastAPI backend running on port 8000.

---

## Running Automated Tests

### 1. Backend Test Suite (`pytest`)
To execute all backend unit and integration tests:

**Windows (PowerShell):**
```powershell
cd backend
.\venv\Scripts\pytest -v
```

**Linux / macOS:**
```bash
cd backend
pytest -v
```

### 2. Full End-to-End Verification
To test the complete workflow (registration, login, audio upload, faster-whisper neural speech recognition, transcript editing, multi-format exports, and database persistence):

**Windows (PowerShell):**
```powershell
cd backend
.\venv\Scripts\python.exe verify_e2e.py
```

---

## Speech Recognition Models

VoxText supports configurable Whisper model sizes:
- **`tiny`** (Default): ~75 MB download, ultra-low resource usage, ~1-2 seconds per minute of speech.
- **`base`**: ~145 MB download, balanced speed and accuracy for everyday speech.
- **`small`**: ~460 MB download, improved vocabulary and multi-accent accuracy.

*Note: On first run, the selected model weights are downloaded once from Hugging Face Hub and cached locally. Subsequent runs load the model instantly from disk cache.*

---

## License

This project is developed for educational and portfolio demonstration purposes. All rights reserved.
