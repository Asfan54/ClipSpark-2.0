
import os
import uuid
import shutil
import subprocess
import threading
from pathlib import Path

from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel

app = FastAPI(title="ClipSpark Video Engine")

MAX_SIZE = 2 * 1024 * 1024 * 1024
ROOT = Path(os.getenv("VIDEO_STORAGE", "/tmp/clipspark"))
UPLOADS = ROOT / "uploads"
OUTPUTS = ROOT / "outputs"

UPLOADS.mkdir(parents=True, exist_ok=True)
OUTPUTS.mkdir(parents=True, exist_ok=True)

jobs = {}
lock = threading.Lock()

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://asfan54.github.io"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


class ClipRequest(BaseModel):
    count: int = 3
    duration: int = 30
    format: str = "9:16"


def run_command(command):
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=7200
    )

    if result.returncode != 0:
        raise RuntimeError(result.stderr[-3000:])

    return result.stdout


def process_video(job_id, source, settings):
    output_dir = OUTPUTS / job_id
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        with lock:
            jobs[job_id]["status"] = "checking"

        probe = run_command([
            "ffprobe", "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(source)
        ])

        total = float(probe.strip())

        if total <= 0:
            raise RuntimeError("Invalid video duration")

        clip_length = min(settings.duration, int(total))
        count = min(settings.count, 20)

        if count < 1 or clip_length < 1:
            raise RuntimeError("Invalid clip settings")

        max_start = max(0, total - clip_length)

        dimensions = {
            "9:16": "720:1280",
            "16:9": "1280:720",
            "1:1": "1080:1080"
        }

        if settings.format not in dimensions:
            raise RuntimeError("Unsupported video format")

        width, height = dimensions[settings.format].split(":")

        clips = []

        for index in range(count):
            start = (
                max_start * index / (count - 1)
                if count > 1 else 0
            )

            filename = f"clip-{index + 1}.mp4"
            destination = output_dir / filename

            video_filter = (
                f"scale={width}:{height}:"
                "force_original_aspect_ratio=increase,"
                f"crop={width}:{height}"
            )

            run_command([
                "ffmpeg", "-hide_banner", "-loglevel", "error",
                "-ss", str(start),
                "-i", str(source),
                "-t", str(clip_length),
                "-map", "0:v:0",
                "-map", "0:a:0?",
                "-vf", video_filter,
                "-c:v", "libx264",
                "-preset", "ultrafast",
                "-crf", "23",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "128k",
                "-movflags", "+faststart",
                "-y", str(destination)
            ])

            clips.append({
                "name": filename,
                "url": f"/clips/{job_id}/{filename}"
            })

            with lock:
                jobs[job_id]["progress"] = int(
                    ((index + 1) / count) * 100
                )

        with lock:
            jobs[job_id]["status"] = "completed"
            jobs[job_id]["clips"] = clips

    except Exception as error:
        with lock:
            jobs[job_id]["status"] = "failed"
            jobs[job_id]["error"] = str(error)[:1000]

    finally:
        source.unlink(missing_ok=True)


@app.get("/")
def home():
    return {
        "name": "ClipSpark Video Engine",
        "status": "online"
    }


@app.post("/upload")
async def upload_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...)
):
    if not file.filename or not file.filename.lower().endswith(".mp4"):
        raise HTTPException(400, "Please upload an MP4 video")

    job_id = str(uuid.uuid4())
    destination = UPLOADS / f"{job_id}.mp4"
    size = 0

    try:
        with destination.open("wb") as output:
            while True:
                chunk = await file.read(1024 * 1024)

                if not chunk:
                    break

                size += len(chunk)

                if size > MAX_SIZE:
                    raise HTTPException(
                        413,
                        "Maximum upload size is 2 GB"
                    )

                output.write(chunk)

        if size == 0:
            raise HTTPException(400, "Empty video file")

        with lock:
            jobs[job_id] = {
                "status": "queued",
                "progress": 0,
                "clips": []
            }

        settings = ClipRequest()

        background_tasks.add_task(
            process_video,
            job_id,
            destination,
            settings
        )

        return {
            "job_id": job_id,
            "status": "queued",
            "message": "Video uploaded successfully"
        }

    except Exception:
        destination.unlink(missing_ok=True)
        raise

    finally:
        await file.close()


@app.post("/jobs/{job_id}/generate")
def generate_clips(job_id: str, settings: ClipRequest):
    if job_id not in jobs:
        raise HTTPException(404, "Job not found")

    raise HTTPException(
        409,
        "Use the upload endpoint with clip settings in the next API update"
    )


@app.get("/jobs/{job_id}")
def job_status(job_id: str):
    with lock:
        job = jobs.get(job_id)

        if not job:
            raise HTTPException(404, "Job not found")

        return job


@app.get("/clips/{job_id}/{filename}")
def download_clip(job_id: str, filename: str):
    if "/" in filename or "\\" in filename:
        raise HTTPException(400, "Invalid filename")

    path = OUTPUTS / job_id / filename

    if not path.is_file():
        raise HTTPException(404, "Clip not found")

    return FileResponse(
        path,
        media_type="video/mp4",
        filename=filename
    )
  
