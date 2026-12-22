"""BOKAN STUDIO optional local AI/audio engine."""
from __future__ import annotations
import io, os, shutil, subprocess, tempfile, zipfile
from pathlib import Path
from typing import Optional
import httpx, librosa, numpy as np, soundfile as sf
from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

APP_NAME = "BOKAN Local AI Engine"
OLLAMA_URL = os.getenv("BOKAN_OLLAMA_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.getenv("BOKAN_OLLAMA_MODEL", "qwen2.5:7b-instruct")
MAX_UPLOAD_MB = int(os.getenv("BOKAN_MAX_UPLOAD_MB", "150"))
MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024
ALLOWED_ORIGINS = [x.strip() for x in os.getenv("BOKAN_CORS_ORIGINS", "https://hamedrahmani2532-png.github.io,http://localhost:8000,http://127.0.0.1:8000").split(",") if x.strip()]
# Permit only private IPv4 LAN hosts for phone-to-PC access over the same trusted Wi-Fi.
LAN_ORIGIN_REGEX = r"^http://(10\\.\\d{1,3}\\.\\d{1,3}\\.\\d{1,3}|192\\.168\\.\\d{1,3}\\.\\d{1,3}|172\\.(1[6-9]|2\\d|3[01])\\.\\d{1,3}\\.\\d{1,3})(:\\d+)?$"
app = FastAPI(title=APP_NAME, version="0.1.0", description="Optional, locally hosted engines for BOKAN STUDIO.")
app.add_middleware(CORSMiddleware, allow_origins=ALLOWED_ORIGINS, allow_origin_regex=LAN_ORIGIN_REGEX, allow_credentials=False, allow_methods=["GET", "POST"], allow_headers=["*"])

class AssistantRequest(BaseModel):
    message: str = Field(min_length=1, max_length=12000)
    context: str = Field(default="BOKAN STUDIO music production workspace.", max_length=6000)
    model: Optional[str] = Field(default=None, max_length=120)

def _tool_status(command: str) -> bool:
    return shutil.which(command) is not None

def _denoise_available() -> bool:
    try:
        import noisereduce  # noqa: F401
        return True
    except Exception:
        return False

def _check_upload(data: bytes, filename: str) -> None:
    if not data:
        raise HTTPException(400, "فایل خالی است.")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(413, f"حجم فایل از سقف {MAX_UPLOAD_MB} مگابایت بیشتر است.")
    if Path(filename or "").suffix.lower() not in {".wav", ".mp3", ".flac", ".ogg", ".m4a", ".aac", ".wma", ".webm"}:
        raise HTTPException(415, "فرمت صوتی پشتیبانی‌شده نیست.")

@app.get("/health")
async def health():
    ollama_ok, models = False, []
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            response = await client.get(f"{OLLAMA_URL}/api/tags")
            response.raise_for_status()
            ollama_ok = True
            models = [m.get("name", "") for m in response.json().get("models", [])]
    except Exception:
        pass
    model_ok = any(name == OLLAMA_MODEL or name.startswith(OLLAMA_MODEL + ":") for name in models)
    return {"service": APP_NAME, "status": "online", "engines": {
        "assistant": {"available": ollama_ok and model_ok, "runtime_available": ollama_ok, "model_available": model_ok, "runtime": "Ollama", "configured_model": OLLAMA_MODEL, "installed_models": models},
        "analysis": {"available": True, "runtime": "librosa"},
        "separation": {"available": _tool_status("demucs"), "runtime": "Demucs"},
        "denoise": {"available": _denoise_available(), "runtime": "noisereduce"}},
        "note": "Model weights are installed separately; missing models are not reported as active."}

@app.post("/api/assistant")
async def assistant(req: AssistantRequest):
    model = req.model or OLLAMA_MODEL
    payload = {"model": model, "stream": False, "messages": [
        {"role": "system", "content": "You are BOKAN Studio's technical music-production assistant. Give precise, actionable guidance about audio engineering, arrangement, maqam-aware composition, recording, mixing and troubleshooting. Distinguish measured facts from hypotheses. Reply in Persian when the user writes Persian."},
        {"role": "system", "content": req.context}, {"role": "user", "content": req.message}],
        "options": {"temperature": 0.35, "num_ctx": 8192}}
    try:
        async with httpx.AsyncClient(timeout=180) as client:
            response = await client.post(f"{OLLAMA_URL}/api/chat", json=payload)
            response.raise_for_status()
            result = response.json()
        return {"ok": True, "model": model, "answer": result.get("message", {}).get("content", "")}
    except httpx.ConnectError:
        raise HTTPException(503, "Ollama اجرا نیست. ابتدا Ollama را اجرا و مدل تنظیم‌شده را دریافت کنید.")
    except httpx.HTTPStatusError as exc:
        raise HTTPException(502, f"خطای موتور محلی Ollama: {exc.response.text[:1200]}")
    except httpx.TimeoutException:
        raise HTTPException(504, "پاسخ مدل محلی بیش از زمان مجاز طول کشید.")

@app.post("/api/analyze")
async def analyze(file: UploadFile = File(...)):
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    _check_upload(data, file.filename or "audio.wav")
    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    with tempfile.TemporaryDirectory(prefix="bokan-analyze-") as temp_dir:
        source = Path(temp_dir) / f"source{suffix}"
        source.write_bytes(data)
        try:
            y, sr = librosa.load(source, sr=None, mono=True)
        except Exception as exc:
            raise HTTPException(422, f"خواندن فایل صوتی ممکن نشد: {str(exc)[:300]}")
        if y.size < sr // 2:
            raise HTTPException(422, "برای تحلیل دقیق‌تر، فایل باید حداقل نیم ثانیه باشد.")
        tempo, _ = librosa.beat.beat_track(y=y, sr=sr)
        chroma = librosa.feature.chroma_stft(y=y, sr=sr)
        pitch_class = np.mean(chroma, axis=1)
        names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
        ranking = np.argsort(pitch_class)[::-1][:5]
        rms = librosa.feature.rms(y=y)[0]
        tempo_values = np.asarray(tempo).reshape(-1)
        estimated_bpm = float(tempo_values[0]) if tempo_values.size else 0.0
        return {"ok": True, "file": file.filename, "duration_seconds": round(float(len(y) / sr), 3),
            "sample_rate": int(sr), "estimated_bpm": round(estimated_bpm, 2),
            "dominant_pitch_classes": [{"note": names[int(i)], "strength": round(float(pitch_class[i]), 4)} for i in ranking],
            "rms_mean": round(float(np.mean(rms)), 5), "peak": round(float(np.max(np.abs(y))), 5),
            "analysis_note": "Pitch-class ranking is a spectral estimate, not a definitive key or maqam detection."}

@app.post("/api/separate")
async def separate(file: UploadFile = File(...)):
    if not _tool_status("demucs"):
        raise HTTPException(503, "Demucs نصب نیست. راهنمای نصب ai-engine/README.md را ببینید.")
    data = await file.read()
    _check_upload(data, file.filename or "audio.wav")
    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    with tempfile.TemporaryDirectory(prefix="bokan-demucs-") as temp_dir:
        root = Path(temp_dir); source = root / f"source{suffix}"; out_dir = root / "stems"
        source.write_bytes(data)
        cmd = ["demucs", "--two-stems", "vocals", "-n", "htdemucs", "-o", str(out_dir), str(source)]
        try:
            proc = subprocess.run(cmd, capture_output=True, text=True, timeout=1800, check=False)
        except subprocess.TimeoutExpired:
            raise HTTPException(504, "جداسازی بیش از ۳۰ دقیقه طول کشید و متوقف شد.")
        if proc.returncode != 0:
            raise HTTPException(502, f"Demucs ناموفق بود: {(proc.stderr or proc.stdout)[-1800:]}")
        result_dir = out_dir / "htdemucs" / "source"
        stems = {stem: {"filename": f"{stem}.wav", "size_bytes": (result_dir / f"{stem}.wav").stat().st_size}
                 for stem in ("vocals", "no_vocals") if (result_dir / f"{stem}.wav").exists()}
        if len(stems) != 2:
            raise HTTPException(502, "Demucs اجرا شد اما خروجی‌های مورد انتظار پیدا نشد.")
        archive = io.BytesIO()
        with zipfile.ZipFile(archive, "w", zipfile.ZIP_DEFLATED) as bundle:
            for stem in ("vocals", "no_vocals"):
                bundle.write(result_dir / f"{stem}.wav", arcname=f"{stem}.wav")
        archive.seek(0)
        return StreamingResponse(archive, media_type="application/zip",
            headers={"Content-Disposition": 'attachment; filename="bokan-stems.zip"'})

@app.post("/api/denoise")
async def denoise(file: UploadFile = File(...)):
    try:
        import noisereduce as nr
    except Exception:
        raise HTTPException(503, "noisereduce نصب نیست. وابستگی‌های اختیاری را نصب کنید.")
    data = await file.read()
    _check_upload(data, file.filename or "audio.wav")
    suffix = Path(file.filename or "audio.wav").suffix or ".wav"
    with tempfile.TemporaryDirectory(prefix="bokan-denoise-") as temp_dir:
        source = Path(temp_dir) / f"source{suffix}"
        source.write_bytes(data)
        try:
            audio, sr = sf.read(source, always_2d=True, dtype="float32")
            cleaned = np.column_stack([nr.reduce_noise(y=audio[:, i], sr=sr, prop_decrease=0.85) for i in range(audio.shape[1])])
        except Exception as exc:
            raise HTTPException(422, f"کاهش نویز انجام نشد: {str(exc)[:300]}")
        result = io.BytesIO()
        sf.write(result, cleaned, sr, format="WAV", subtype="PCM_24")
        result.seek(0)
        return StreamingResponse(result, media_type="audio/wav",
            headers={"Content-Disposition": 'attachment; filename="bokan-denoised.wav"'})
