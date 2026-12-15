import base64
import io
import os
import tempfile
from pathlib import Path
from typing import Any

import cv2
import numpy as np
from fastapi import FastAPI, File, HTTPException, UploadFile
from PIL import Image
from skimage.metrics import structural_similarity

app = FastAPI(
    title="VideoCompare Engine",
    description="Video metadata, frame sampling and visual comparison",
    version="1.0.0",
)

MAX_UPLOAD_BYTES = int(os.getenv("MAX_UPLOAD_BYTES", "104857600"))
MAX_VIDEO_SECONDS = int(os.getenv("MAX_VIDEO_SECONDS", "300"))


async def read_upload(upload: UploadFile) -> bytes:
    data = await upload.read()
    if not data:
        raise HTTPException(400, f"{upload.filename or 'Video'} is empty")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Video exceeds configured upload limit")
    return data


def encode_png(image: Image.Image) -> str:
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")
    return "data:image/png;base64," + base64.b64encode(buffer.getvalue()).decode("ascii")


def video_frames(path: str, sample_count: int) -> tuple[list[np.ndarray], dict[str, Any]]:
    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise HTTPException(415, "Could not open video. Check file format and codec.")

    fps = float(cap.get(cv2.CAP_PROP_FPS) or 0)
    frame_count = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)
    width = int(cap.get(cv2.CAP_PROP_FRAME_WIDTH) or 0)
    height = int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT) or 0)
    duration = frame_count / fps if fps > 0 else 0.0

    if frame_count < 1:
        cap.release()
        raise HTTPException(415, "Video contains no readable frames")
    if duration > MAX_VIDEO_SECONDS:
        cap.release()
        raise HTTPException(413, f"Video exceeds maximum duration of {MAX_VIDEO_SECONDS} seconds")

    indices = np.linspace(0, frame_count - 1, num=min(sample_count, frame_count), dtype=int)
    frames: list[np.ndarray] = []
    actual_indices: list[int] = []
    for idx in indices:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(idx))
        ok, frame = cap.read()
        if ok:
            frames.append(cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
            actual_indices.append(int(idx))
    cap.release()

    meta = {
        "width": width,
        "height": height,
        "fps": round(fps, 3),
        "frameCount": frame_count,
        "durationSeconds": round(duration, 3),
        "sampledFrameIndices": actual_indices,
    }
    return frames, meta


def metrics(a: np.ndarray, b: np.ndarray) -> dict[str, float]:
    a64, b64 = a.astype(np.float64), b.astype(np.float64)
    diff = a64 - b64
    mse = float(np.mean(diff ** 2))
    psnr = 99.0 if mse == 0 else float(20 * np.log10(255.0 / np.sqrt(mse)))
    ssim = float(structural_similarity(a, b, channel_axis=2, data_range=255))
    return {
        "mae": round(float(np.mean(np.abs(diff))), 4),
        "rmse": round(float(np.sqrt(mse)), 4),
        "psnr": round(psnr, 4),
        "ssim": round(ssim, 6),
    }


@app.get("/health/live")
def live():
    return {"status": "UP", "service": "videocompare-engine"}


@app.get("/health/ready")
def ready():
    return {"status": "READY", "service": "videocompare-engine"}


@app.post("/v1/videos/compare")
async def compare_videos(
    reference: UploadFile = File(...),
    candidate: UploadFile = File(...),
    sample_count: int = 8,
) -> dict[str, Any]:
    if sample_count < 2 or sample_count > 30:
        raise HTTPException(400, "sample_count must be between 2 and 30")

    ref_bytes = await read_upload(reference)
    cand_bytes = await read_upload(candidate)
    temp_paths: list[str] = []

    try:
        for data, filename in ((ref_bytes, reference.filename), (cand_bytes, candidate.filename)):
            suffix = Path(filename or "input.mp4").suffix or ".mp4"
            handle = tempfile.NamedTemporaryFile(delete=False, suffix=suffix)
            handle.write(data)
            handle.close()
            temp_paths.append(handle.name)

        ref_frames, ref_meta = video_frames(temp_paths[0], sample_count)
        cand_frames, cand_meta = video_frames(temp_paths[1], sample_count)
        count = min(len(ref_frames), len(cand_frames))
        if count == 0:
            raise HTTPException(415, "No corresponding video frames could be decoded")

        frame_metrics = []
        contact_sheet = Image.new("RGB", (640, count * 190), (18, 25, 38))
        ssim_values, psnr_values, mae_values, rmse_values = [], [], [], []

        for index in range(count):
            ref = Image.fromarray(ref_frames[index])
            cand = Image.fromarray(cand_frames[index])

            # Normalize both sampled frames to the same dimensions for pixel metrics.
            target = (min(ref.width, cand.width), min(ref.height, cand.height))
            ref = ref.resize(target, Image.Resampling.LANCZOS)
            cand = cand.resize(target, Image.Resampling.LANCZOS)

            result = metrics(np.asarray(ref), np.asarray(cand))
            frame_metrics.append({"sample": index + 1, **result})
            ssim_values.append(result["ssim"])
            psnr_values.append(result["psnr"])
            mae_values.append(result["mae"])
            rmse_values.append(result["rmse"])

            ref.thumbnail((310, 170))
            cand.thumbnail((310, 170))
            y = index * 190
            contact_sheet.paste(ref, (0, y))
            contact_sheet.paste(cand, (320, y))

        return {
            "type": "video",
            "metrics": {
                "sampledFrames": count,
                "meanSsim": round(float(np.mean(ssim_values)), 6),
                "meanPsnr": round(float(np.mean(psnr_values)), 4),
                "meanMae": round(float(np.mean(mae_values)), 4),
                "meanRmse": round(float(np.mean(rmse_values)), 4),
            },
            "metadata": {
                "reference": ref_meta,
                "candidate": cand_meta,
                "comparisonMethod": "uniform frame sampling by normalized sample index",
            },
            "frames": frame_metrics,
            "artifacts": {"contactSheet": encode_png(contact_sheet)},
        }
    finally:
        for path in temp_paths:
            try:
                os.unlink(path)
            except OSError:
                pass
