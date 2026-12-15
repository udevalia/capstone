# VideoCompare

A standalone, full-stack application for comparing two video files.

It contains:
- **React + Vite UI** for uploading videos and viewing results.
- **NestJS API gateway** for the public REST API, request IDs, Pino logging, validation, Swagger and upload limits.
- **Python FastAPI vision engine** for video metadata, uniform frame sampling, frame-level image metrics and contact-sheet generation.
- **Docker Compose** for running the entire stack locally.

This project is video-only. There are no image-comparison endpoints or image-upload workflows.

---

## 1. What the application compares

For each video, the engine extracts metadata:
- Width and height
- Frames per second (FPS)
- Total frame count
- Duration

It samples frames uniformly across the duration of each video, then compares corresponding sampled frames. It returns:
- Mean SSIM (structural similarity)
- Mean PSNR (peak signal-to-noise ratio)
- Mean absolute error (MAE)
- Root mean square error (RMSE)
- Per-sample metrics
- A contact sheet showing sampled frames from both videos

### Important interpretation

This MVP compares uniformly sampled frames by sample index. It does not synchronize videos by audio, detect scene boundaries, understand semantic content, or estimate motion. If two videos have different lengths or editing, corresponding sample indices may represent different moments. Metrics are visual similarity indicators, not a judgment of semantic equivalence.

---

## 2. Prerequisites

### Option A — Docker (recommended)
Install:
- Docker Desktop
- Docker Compose v2 (included with current Docker Desktop)

### Option B — Run services separately
Install:
- Node.js 20 or newer
- npm
- Python 3.11 or newer
- FFmpeg is recommended for broader codec support. OpenCV wheels include common codec support, but some formats may still fail depending on the operating system.

---

## 3. Download and open

1. Download and extract the `VideoCompare.zip` archive.
2. Open the extracted `VideoCompare` folder in VS Code.
3. Open a terminal at the project root (the folder containing `docker-compose.yml`).

Expected top-level structure:

```text
VideoCompare/
├── apps/
│   └── web/
├── services/
│   ├── api-gateway/
│   └── video-engine/
├── docker-compose.yml
└── README.md
```

---

## 4. Run the whole project with Docker

From the project root:

```powershell
docker compose up --build
```

The first run downloads base images and installs dependencies, so it may take several minutes.

When all services are ready, open:

| Component | URL |
|---|---|
| Web application | http://localhost:5173 |
| NestJS Swagger | http://localhost:3000/api/docs |
| API liveness | http://localhost:3000/api/v1/health/live |
| Python engine docs | http://localhost:8000/docs |
| Python engine health | http://localhost:8000/health/live |

To stop the application, press `Ctrl+C`, then run:

```powershell
docker compose down
```

To rebuild after changing source code:

```powershell
docker compose up --build
```

To run in the background:

```powershell
docker compose up --build -d
```

To inspect logs:

```powershell
docker compose logs -f
docker compose logs -f api-gateway
docker compose logs -f video-engine
docker compose logs -f web
```

---

## 5. Run without Docker (Windows PowerShell)

Open **three separate PowerShell terminals** from the project root.

### Terminal 1 — Python video engine

```powershell
cd services/video-engine
py -3.11 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

If PowerShell blocks activation, use this for the current terminal only:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\.venv\Scripts\Activate.ps1
```

The Python service should be available at `http://localhost:8000`.

### Terminal 2 — NestJS API gateway

```powershell
cd services/api-gateway
Copy-Item .env.example .env
npm install
npm run start:dev
```

The gateway should be available at `http://localhost:3000`.

If `Copy-Item` says the destination already exists, keep the existing `.env` and continue.

### Terminal 3 — React web application

```powershell
cd apps/web
Copy-Item .env.example .env
npm install
npm run dev
```

The UI should be available at `http://localhost:5173`.

---

## 6. Run without Docker (macOS / Linux)

Open three terminals from the project root.

### Terminal 1 — Python engine

```bash
cd services/video-engine
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

### Terminal 2 — API gateway

```bash
cd services/api-gateway
cp .env.example .env
npm install
npm run start:dev
```

### Terminal 3 — Web application

```bash
cd apps/web
cp .env.example .env
npm install
npm run dev
```

---

## 7. How to use the application

1. Open http://localhost:5173.
2. Select the **Reference video** (the baseline/original).
3. Select the **Candidate video** (the version to compare).
4. Click **Compare videos**.
5. Wait for processing to finish.
6. Review the overall metrics and per-sample metrics.
7. Inspect the contact sheet to visually compare sampled frames.
8. Expand metadata to inspect video dimensions, duration, FPS and frame counts.

For a useful first test, use two short MP4 files (ideally under 60 seconds) with similar dimensions and frame rates.

---

## 8. REST API

All public gateway endpoints are prefixed with `/api/v1`.

### Health

```http
GET /api/v1/health/live
GET /api/v1/health/ready
```

### Compare videos

```http
POST /api/v1/videos/compare
Content-Type: multipart/form-data
```

Required multipart fields:
- `reference`: baseline video file
- `candidate`: video to compare

Optional query parameter:
- `sampleCount`: number of uniformly sampled frames, from 2 to 30; default 8.

Example using PowerShell:

```powershell
curl.exe -X POST "http://localhost:3000/api/v1/videos/compare?sampleCount=10" `
  -F "reference=@C:\Videos\original.mp4" `
  -F "candidate=@C:\Videos\edited.mp4"
```

The response includes `metrics`, `metadata`, `frames` and `artifacts.contactSheet` (a base64 data URL).

The same endpoint is documented interactively at http://localhost:3000/api/docs.

---

## 9. Configuration

### API gateway

`services/api-gateway/.env.example`:

```dotenv
NODE_ENV=development
PORT=3000
VIDEO_ENGINE_URL=http://localhost:8000
MAX_UPLOAD_BYTES=104857600
```

The default upload limit is 100 MB per file.

When running with Docker Compose, the gateway uses `http://video-engine:8000` internally; Compose sets this automatically.

### Video engine

Environment variables:
- `MAX_UPLOAD_BYTES`: maximum size per uploaded file (default 100 MB).
- `MAX_VIDEO_SECONDS`: maximum video duration (default 300 seconds).

---

## 10. Troubleshooting

### Port is already in use
Stop the process using port 3000, 5173 or 8000, or change the port mapping in `docker-compose.yml` and the matching environment configuration.

### Video cannot be decoded
Try MP4/H.264 first. Codec support depends on the OpenCV build and the input file. Re-encode the video to H.264 MP4 if necessary.

### PowerShell blocks virtual environment activation
Run:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

Then activate `.venv` again.

### Gateway says the video engine is unavailable
Check that the Python service is running at port 8000. In Docker, inspect:

```powershell
docker compose logs -f video-engine
```

### Upload is rejected
Check that each file is below the configured 100 MB limit and that the duration is below the engine's configured maximum.

---

## 11. Current MVP boundaries and next production steps

Included now:
- Synchronous video comparison
- Uniform frame sampling
- Per-frame and aggregate metrics
- Contact-sheet visualization
- API gateway and Swagger
- Structured request logging and request correlation
- Docker Compose

Not included yet:
- Background job queue and progress polling
- Object storage for uploads and generated artifacts
- Persistent comparison history
- Audio comparison or audio/video synchronization
- Scene detection and content-aware alignment
- Motion vectors, optical flow or semantic video embeddings
- Authentication, tenant isolation and rate limiting

For production, the next architectural step should be asynchronous processing: upload to object storage, create a durable job, process in a worker, and return a job ID for status/result retrieval.
