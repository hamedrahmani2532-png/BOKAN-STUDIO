# BOKAN STUDIO — OFFLINE MUSIC PRO

Technical architecture and roadmap for the professional offline workstation upgrade.

## 1. Goals and limits

BOKAN STUDIO — OFFLINE MUSIC PRO is a static, client-side music workstation.
It runs as a static GitHub Pages app without a required backend, paid API or account. Core audio editing is browser-local. The optional Qwen conversational model is downloaded on first activation and requires WebGPU; this optional path is not available offline until its model assets are cached.

Rules:

- All audio processing runs in the browser (Web Audio API, offline rendering, plain JavaScript DSP).
- No simulated or decorative features. A control exists only when it does real work.
- Heavy models are not bundled. The optional WebLLM runtime and Qwen model are loaded on demand from a version-pinned public model package; first activation requires internet. Core editing remains dependency-free at runtime.
- MP3 export is not included. No properly licensed local MP3 encoder is bundled. WAV export is complete.
- Vocal/instrument stem separation is not included. It needs a real local model; no fake separation is added.
- Existing V2.1 features (audio lab, 16-step composer, library, local projects, PWA) stay intact.

## 2. Module layout

The existing `app.js` controls the original pages. New modules are separate files that share the `window.BokanPro` namespace. Each module works in the browser and exports pure helpers for Node tests.

| File | Responsibility |
| --- | --- |
| `pro/model.js` | Pure project model: tracks, clips, trimming, splitting, moving, duplication, regions, undo/redo history, validation, backup format. |
| `pro/store.js` | IndexedDB storage (`projects`, `assets`, `versions`) with a limited localStorage fallback when IndexedDB is unavailable. Autosave helpers. |
| `pro/wav.js` | WAV encoder with 16-bit, 24-bit and 32-bit float output; download helper; offline buffer resampling wrapper. |
| `pro/mixer.js` | Web Audio graph builder: per-track gate, 3-band EQ, compressor, distortion, chorus, flanger, delay, reverb, pan, volume, routing to master or buses; master limiter; presets; offline mix renderer. |
| `pro/dsp.js` | Plain JavaScript DSP: biquad filters, noise gate, noise reduction, de-esser, gain/normalize helpers. Used by recording and offline tools. |
| `pro/analysis.js` | FFT, spectrum, peak/RMS meters, clipping counter, BPM estimation, chroma-based key estimation, pitch detection, metadata. |
| `pro/sequencer.js` | Pattern model: notes, quantization, swing, drum steps, arrangement; note timing conversion. |
| `pro/recorder.js` | Microphone recording through `MediaRecorder`, input monitoring, decoding, device errors. |
| `pro/workspace.js` | Studio Pro page: tabs for timeline, mixer, composer, analysis and projects; UI wiring for the modules above. |
| `pro/pro.css` | Styles for the Studio Pro page, using the existing Frozen Night variables. |\n| `ai-engine/agent-core.js` | Deterministic conversation routing, music-intent parsing and audio-measurement summaries. |\n| `ai-engine/persona.js` | Owner identity, assistant behavior, execution boundaries and model system prompt. |\n| `ai-engine/local-brain.js` | Optional Qwen3-1.7B WebLLM/WebGPU lifecycle, model selection, timeouts and allowlisted response parsing. |\n| `ai-engine/assistant-worker.js` | Dedicated WebLLM worker entry point. |

Loading order in `index.html`: `core.js`, `pro/model.js`, `pro/wav.js`, `pro/dsp.js`, `pro/analysis.js`, `pro/sequencer.js`, `pro/mixer.js`, `pro/store.js`, `pro/recorder.js`, `app.js`, `pro/workspace.js`, `snow.js`.

All paths stay relative so the app works at `/BOKAN-STUDIO/`.

## 3. Data model

- Project: `{id, name, version, createdAt, updatedAt, bpm, timeSig:[num,den], tracks[], clips[], assets[], mixer:{master, buses, presets?}, sequencer:{patterns[], arrangement[]}, regions, playhead}`.
- Track: `{id, name, mute, solo, armed, volume, pan, route, eq, comp, gate, effects, preset}`. Route is `master`, `busA` or `busB`.
- Clip: `{id, trackId, assetId, name, start, offset, duration}`. `offset` trims the start of the source buffer; `duration` is the audible length. Start is in seconds on the timeline.
- Asset: metadata `{id, name, duration, sampleRate, channels}` plus runtime `Float32Array` channel data. Stored in IndexedDB as structured-clone arrays.
- Sequencer: patterns contain notes `{id, pitch, start, duration, velocity}` (beats) and drum steps. Arrangement is an ordered list of pattern IDs.

Undo/redo is snapshot-based with a fixed stack limit. Every user edit goes through `commit(state, label)` in the workspace, so undo and redo cover timeline edits, mixer changes and composer edits.

## 4. Audio architecture

- Live playback: one `AudioContext`. Each track is a chain: input → gate → low-shelf → peaking EQ → high-shelf → compressor → distortion → chorus → flanger → delay → reverb → pan → volume → route bus → master volume → limiter → analyser → destination.
- Each effect has a dry/wet mix. `mix = 0` or bypass turns it off without a click.
- Noise gate: AudioWorklet when supported, with a ScriptProcessor fallback. It is real envelope-following gain, not decoration.
- Clips are scheduled with `AudioBufferSourceNode` at `clip.start - regionStart`, using `offset` and `duration`. A transport clock maps `AudioContext.currentTime` to the playhead. Mute and solo are resolved to track gains.
- Export uses `OfflineAudioContext` at the selected sample rate. The same mixer graph builder is reused, clips are scheduled for the whole mix, a single track or a region, and the rendered buffer goes through the WAV encoder (16/24/32-bit).
- Recording uses `getUserMedia` + `MediaRecorder`, decodes the result to an `AudioBuffer`, optionally applies real noise reduction in `dsp.js`, then adds it as a clip on the armed track.

## 5. Testing

- Node built-in test runner: `node --test tests/*.test.js` (no dependencies in the repo).
- Pure modules have unit tests: model edit operations, undo/redo, WAV headers and sample rounding, gate/filter/de-esser DSP, FFT/peak/RMS/clipping, BPM and pitch on synthetic signals, key estimation, quantization/swing, backup round trips.
- Integrity tests cover script order, IDs, manifest, service worker cache list and relative paths.
- Browser/DOM smoke tests run in jsdom with audio stubs where a real browser is unavailable. Real Web Audio playback and microphone recording are checked only in a real browser and reported honestly.

## 6. Roadmap and status

### Stage 0 — Architecture and planning (this commit)
- This document.

### Stage 1 — Project core (implemented)
- Timeline model with track and clip editing.
- Undo/redo history.
- Backup validation and serialization.
- IndexedDB store with versions, duplication and localStorage fallback.
- Unit tests.

### Stage 2 — Audio engine, mixer and export (implemented)
- WAV encoder (16/24/32-bit).
- Mixer graph with EQ, compressor, gate, pan, volume, routing, limiter, distortion, chorus, flanger, delay, reverb.
- Presets and bypass.
- Offline full mix, single track and region render.
- Unit tests for WAV encoding and pure render planning; mixer graph tested with fake nodes.

### Stage 3 — Analysis and DSP (implemented)
- Peak, RMS, clipping, spectrum, metadata, BPM, key, pitch.
- Noise gate, noise reduction, de-esser.
- Unit tests on synthetic signals.

### Stage 4 — Composer Pro model and Studio Pro interface (implemented)
- Piano roll model, quantize/swing, drum steps, arrangement.
- Studio Pro page with timeline, mixer, piano roll, analysis, projects and recording UI.
- Automated DOM smoke tests where possible; real browser checks listed in the final report.

### Stage 5 — Future work (not implemented yet)
- MIDI API input/output (optional hardware control).
- AudioWorklet for zero-latency monitoring and advanced DSP.
- Local stem separation only after a small, offline, permissively licensed model is proven to run in the browser.
- MP3 export only if a licensed local encoder is added and verified offline.
- Richer automation lanes and plugin-style effect ordering.


### Stage 6 — Conversational assistant and on-device model (implemented; device validation pending)
- Owner-aware persona and deterministic handling of greetings, introductions and ordinary conversation.
- Audio-aware reasoning receives the active AudioBuffer and reports measured signal metrics; the text model itself does not ingest raw audio.
- Optional Qwen3-1.7B through WebLLM and WebGPU, isolated in a dedicated worker.
- GPU feature compatibility checks, worker error handling, a 60-second initialization timeout and a fixed command allowlist.
- Persian, Sorani Kurdish, Kurmanji Kurdish and Arabic speech controls rely on browser speech APIs and the voices/languages installed by the browser or operating system.
- Automated Node.js tests and JavaScript/Python syntax checks pass in GitHub Actions.
- Physical-device WebGPU download, memory behavior, speech recognition language coverage and full mobile interaction remain unverified and must be tested on representative phones.

## Release verification
- GitHub Actions test workflow: successful on the release commit.
- GitHub Pages build and deployment workflow: successful on the release commit.
- Automated test suite: 92 tests passed.
- Real-device smoke testing: pending; no claim of universal mobile compatibility is made.
