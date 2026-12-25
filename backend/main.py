import os
import uuid
import time
import shutil
import threading
import subprocess

from pathlib import Path
from fastapi import FastAPI, UploadFile, File, HTTPException, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field


# --------------------------------------------------
# APP SETTINGS
# --------------------------------------------------

app = FastAPI(title="ClipSpark Video Engine")

MAX_SIZE = 2 * 1024 * 1024 * 1024  # 2 GB
CHUNK_SIZE = 1024 * 1024
MIN_FREE_SPACE = 256 * 1024 * 1024
CLIP_EXPIRY = 24 * 60 * 60
MAX_CLIPS = 20
PROCESS_TIMEOUT = 7200

ROOT = Path(os.getenv("VIDEO_STORAGE", "/tmp/clipspark"))
UPLOADS = ROOT / "uploads"
OUTPUTS = ROOT / "outputs"

ROOT.mkdir(parents=True, exist_ok=True)
UPLOADS.mkdir(parents=True, exist_ok=True)
OUTPUTS.mkdir(parents=True, exist_ok=True)

jobs = {}
lock = threading.Lock()
cleanup_stop = threading.Event()


# --------------------------------------------------
# CORS
# --------------------------------------------------

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "https://asfan54.github.io"
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "Authorization"],
)


# --------------------------------------------------
# CLIP SETTINGS
# --------------------------------------------------

class ClipRequest(BaseModel):
    count: int = Field(default=3, ge=1, le=MAX_CLIPS)
    duration: int = Field(default=30, ge=1, le=600)
    format: str = "9:16"


# --------------------------------------------------
# HELPERS
# --------------------------------------------------

def safe_job_id(job_id):
    try:
        return str(uuid.UUID(job_id))
    except (ValueError, TypeError, AttributeError):
        raise HTTPException(400, "Invalid job ID")


def run_command(command, timeout=PROCESS_TIMEOUT):
    result = subprocess.run(
        command,
        capture_output=True,
        text=True,
        timeout=timeout
    )

    if result.returncode != 0:
        message = result.stderr[-3000:] if result.stderr else "Command failed"
        raise RuntimeError(message)

    return result.stdout.strip()


def update_job(job_id, **values):
    with lock:
        if job_id in jobs:
            jobs[job_id].update(values)


def verify_video(path):
    if not path.is_file() or path.stat().st_size < 1024:
        raise RuntimeError("Generated clip is empty or too small")

    result = run_command([
        "ffprobe",
        "-v", "error",
        "-select_streams", "v:0",
        "-show_entries", "stream=codec_name",
        "-show_entries", "format=duration",
        "-of", "default=noprint_wrappers=1",
        str(path)
    ])

    if "codec_name=" not in result or "duration=" not in result:
        raise RuntimeError("Generated clip could not be verified")

    run_command([
        "ffmpeg",
        "-v", "error",
        "-i", str(path),
        "-f", "null",
        "-"
    ])


# --------------------------------------------------
# AUTOMATIC STORAGE CLEANUP
# --------------------------------------------------

def cleanup_expired():
    now = time.time()

    with lock:
        active_jobs = {
            job_id
            for job_id, job in jobs.items()
            if job.get("status") in ("queued", "checking", "processing")
        }

    # Remove expired generated clips.
    for folder in OUTPUTS.iterdir():
        if not folder.is_dir():
            continue

        if folder.name in active_jobs:
            continue

        try:
            if now - folder.stat().st_mtime > CLIP_EXPIRY:
                shutil.rmtree(folder, ignore_errors=True)
        except OSError:
            pass

    # Remove old original uploads, including failed jobs.
    for video in UPLOADS.glob("*.mp4"):
        try:
            job_id = video.stem

            if job_id in active_jobs:
                continue

            if now - video.stat().st_mtime > CLIP_EXPIRY:
                video.unlink(missing_ok=True)
        except OSError:
            pass


def cleanup_loop():
    while not cleanup_stop.wait(3600):
        cleanup_expired()


@app.on_event("startup")
def start_cleanup():
    cleanup_expired()

    thread = threading.Thread(
        target=cleanup_loop,
        daemon=True
    )
    thread.start()


# --------------------------------------------------
# VIDEO PROCESSING
# --------------------------------------------------

def process_video(job_id, source, settings):
    output_dir = OUTPUTS / job_id
    output_dir.mkdir(parents=True, exist_ok=True)

    try:
        update_job(
            job_id,
            status="checking",
            progress=0,
            message="Checking video"
        )

        probe = run_command([
            "ffprobe",
            "-v", "error",
            "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1",
            str(source)
        ])

        total = float(probe)

        if total <= 0:
            raise RuntimeError("Invalid video duration")

        dimensions = {
            "9:16": "720:1280",
            "16:9": "1280:720",
            "1:1": "1080:1080"
        }

        if settings.format not in dimensions:
            raise RuntimeError("Unsupported video format")

        width, height = dimensions[settings.format].split(":")
        width = int(width)
        height = int(height)

        count = min(settings.count, MAX_CLIPS)
        clip_length = min(settings.duration, int(total))

        if clip_length < 1:
            raise RuntimeError("Video is too short")

        max_start = max(0, total - clip_length)
        clips = []

        update_job(
            job_id,
            status="processing",
            message="Generating clips"
        )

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
                "ffmpeg",
                "-hide_banner",
                "-loglevel", "error",
                "-ss", str(start),
                "-i", str(source),
                "-t", str(clip_length),
                "-map", "0:v:0",
                "-map", "0:a:0?",
                "-vf", video_filter,
                "-c:v", "libx264",
                "-preset", "veryfast",
                "-crf", "23",
                "-pix_fmt", "yuv420p",
                "-c:a", "aac",
                "-b:a", "128k",
                "-movflags", "+faststart",
                "-y", str(destination)
            ])

            verify_video(destination)

            clips.append({
                "name": filename,
                "url": f"/clips/{job_id}/{filename}"
            })

            update_job(
                job_id,
                progress=int(((index + 1) / count) * 100),
                clips=clips,
                message=f"Generated {index + 1} of {count} clips"
            )

        # All clips have been generated and verified.
        update_job(
            job_id,
            status="completed",
            progress=100,
            clips=clips,
            message="All clips generated successfully"
        )

        # Delete the original only after successful processing.
        source.unlink(missing_ok=True)

    except Exception as error:
        # Keep the original so the failed job can be investigated.
        shutil.rmtree(output_dir, ignore_errors=True)

        update_job(
            job_id,
            status="failed",
            progress=0,
            clips=[],
            error=str(error)[:1000],
            message="Video processing failed. Original upload retained temporarily."
        )


# --------------------------------------------------
# HOME / HEALTH
# --------------------------------------------------

@app.get("/")
def home():
    return {
        "name": "ClipSpark Video Engine",
        "status": "online"
    }


@app.get("/health")
def health():
    return {
        "status": "online",
        "storage_available": shutil.disk_usage(ROOT).free
    }


# --------------------------------------------------
# UPLOAD VIDEO
# --------------------------------------------------

@app.post("/upload")
async def upload_video(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...)
):
    if not file.filename or not file.filename.lower().endswith(".mp4"):
        raise HTTPException(400, "Please upload an MP4 video")

    cleanup_expired()

    job_id = str(uuid.uuid4())
    destination = UPLOADS / f"{job_id}.mp4"
    size = 0

    try:
        with destination.open("wb") as output:
            while True:
                chunk = await file.read(CHUNK_SIZE)

                if not chunk:
                    break

                size += len(chunk)

                if size > MAX_SIZE:
                    raise HTTPException(
                        413,
                        "Maximum upload size is 2 GB"
                    )

                free_space = shutil.disk_usage(ROOT).free

                if free_space < len(chunk) + MIN_FREE_SPACE:
                    raise HTTPException(
                        507,
                        "Not enough free server storage for this upload"
                    )

                output.write(chunk)

        if size == 0:
            raise HTTPException(400, "Empty video file")

        # Register the job before starting background processing.
        with lock:
            jobs[job_id] = {
                "job_id": job_id,
                "status": "queued",
                "progress": 0,
                "clips": [],
                "message": "Video uploaded successfully"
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

    except HTTPException:
        destination.unlink(missing_ok=True)
        raise

    except Exception as error:
        destination.unlink(missing_ok=True)
        raise HTTPException(500, f"Upload failed: {str(error)[:500]}")

    finally:
        await file.close()


# --------------------------------------------------
# JOB STATUS
# --------------------------------------------------

@app.get("/jobs/{job_id}")
def job_status(job_id: str):
    job_id = safe_job_id(job_id)

    with lock:
        job = jobs.get(job_id)

        if not job:
            raise HTTPException(404, "Job not found")

        return dict(job)


# --------------------------------------------------
# GENERATE ENDPOINT
# --------------------------------------------------

@app.post("/jobs/{job_id}/generate")
def generate_clips(job_id: str):
    job_id = safe_job_id(job_id)

    with lock:
        job = jobs.get(job_id)

        if not job:
            raise HTTPException(404, "Job not found")

        if job["status"] in ("queued", "checking", "processing"):
            return {
                "job_id": job_id,
                "status": job["status"],
                "message": "Processing has already started"
            }

        if job["status"] == "completed":
            return {
                "job_id": job_id,
                "status": "completed",
                "clips": job["clips"]
            }

        raise HTTPException(
            409,
            "This job cannot be generated again. Please upload the video again."
        )


# --------------------------------------------------
# DOWNLOAD GENERATED CLIP
# --------------------------------------------------

@app.get("/clips/{job_id}/{filename}")
def download_clip(job_id: str, filename: str):
    job_id = safe_job_id(job_id)

    if (
        not filename.endswith(".mp4")
        or "/" in filename
        or "\\" in filename
        or Path(filename).name != filename
    ):
        raise HTTPException(400, "Invalid filename")

    path = OUTPUTS / job_id / filename

    if not path.is_file():
        raise HTTPException(404, "Clip not found or expired")

    return FileResponse(
        path,
        media_type="video/mp4",
        filename=filename
    )
