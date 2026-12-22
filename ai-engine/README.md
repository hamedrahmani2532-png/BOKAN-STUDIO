# BOKAN STUDIO — Local AI Engine

This optional backend runs on the user's own machine. The GitHub Pages/PWA frontend stays lightweight; model weights and PyTorch are not bundled into the website or repository. No paid API key is required.

## Engines

| Capability | Engine | Implementation |
|---|---|---|
| Music assistant | Ollama + Qwen 2.5 7B Instruct | Local chat endpoint; requires Ollama and model install |
| Audio analysis | librosa | Duration, sample rate, BPM estimate, pitch-class ranking, RMS and peak |
| Vocal / accompaniment separation | Demucs htdemucs | Optional endpoint; requires separate Demucs install |
| Noise reduction | noisereduce | Endpoint included in requirements |

Pitch-class ranking is not definitive key or maqam detection. The BOKAN interface now has a dedicated **موتورهای هوشمند** page: it checks engine health, sends prompts to the local assistant, submits audio for analysis, and downloads Demucs stems as a ZIP or denoised audio as WAV. Run the backend on the same computer that opens the web interface. The browser communicates with `127.0.0.1:8765`; the default CORS list includes the project's GitHub Pages origin and local development origins.

## Install

Python 3.10 or 3.11 is recommended.

```bash
cd ai-engine
python -m venv .venv
# Windows: .venv\\Scripts\\activate
# macOS / Linux: source .venv/bin/activate
python -m pip install --upgrade pip
pip install -r requirements.txt
```

Install Ollama separately, then pull the default assistant model:

```bash
ollama pull qwen2.5:7b-instruct
ollama serve
```

Optional stem separation (large dependency; GPU is helpful but not mandatory):

```bash
pip install demucs
```

## Run

```bash
uvicorn server:app --host 127.0.0.1 --port 8765
```

Open http://127.0.0.1:8765/health to inspect which engines are actually available.

## API

- GET /health — runtime and dependency status.
- POST /api/assistant — JSON: {"message":"..."}; sends requests to local Ollama.
- POST /api/analyze — multipart audio file.
- POST /api/separate — multipart audio file; downloads a ZIP containing `vocals.wav` and `no_vocals.wav`.
- POST /api/denoise — multipart audio file; downloads a 24-bit PCM WAV.

Maximum upload size defaults to 150 MB. Set BOKAN_MAX_UPLOAD_MB to change it. Configure BOKAN_OLLAMA_URL, BOKAN_OLLAMA_MODEL, and BOKAN_CORS_ORIGINS through environment variables.

## Resource and licensing notes

The 7B assistant is a medium-to-strong local model, not a tiny model. Quantization and available RAM/VRAM determine practical speed. Demucs downloads model weights on first use and needs substantially more memory than the browser DAW. No mandatory subscription is needed, but local hardware, storage, electricity and internet for initial model downloads are still required. Review the current licenses of each model and dependency before commercial redistribution or use.
