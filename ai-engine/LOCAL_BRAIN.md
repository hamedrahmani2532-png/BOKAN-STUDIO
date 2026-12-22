# BOKAN local conversational brain

The browser assistant can optionally load Qwen3-1.7B through WebLLM and WebGPU. The model runs in a dedicated worker; audio files remain in the existing local audio engine and are not uploaded to the model provider.

## Activation

1. Open the BOKAN AI page over HTTPS in a current WebGPU-capable browser.
2. Select **فعال‌سازی مغز هوشمند**.
3. The app checks for a WebGPU adapter and the model's required GPU features before downloading anything.
4. The first activation downloads the model assets from the model host and caches them in the browser. The first download needs internet and sufficient device storage/GPU memory. Later sessions may reuse the cache.

The model is not bundled into the GitHub Pages site. No API key or BOKAN backend is required for this local inference path.

## Safety and execution boundary

The model returns either a conversational answer or one of a fixed set of intent names. The client maps only allowlisted intents to existing BOKAN controls. It cannot execute arbitrary JavaScript, create new controls, or claim unsupported audio generation, voice cloning, or stem separation.

If WebGPU or a compatible model build is unavailable, the assistant keeps its existing deterministic commands and text interface. Speech recognition remains dependent on the browser's Web Speech implementation; the language selector offers Persian, Sorani Kurdish, Kurmanji Kurdish and Arabic where the browser supports them.

## Known limitations

- Qwen3-1.7B is a compact general language model, not a model fine-tuned specifically on maqam theory or audio perception.
- The model interprets the user's text; it does not directly listen to raw audio or analyze an uploaded audio waveform. Existing BOKAN DSP and analysis modules remain responsible for audio measurements.
- WebGPU support, available GPU memory, browser cache quotas, and speech recognition language coverage vary by device/browser.
- The model must be downloaded once; the initial download is substantial and should be done on Wi-Fi with adequate free storage. The loader checks the selected model build against the adapter's supported WebGPU features, reports worker startup failures, and stops waiting after 60 seconds instead of leaving the UI indefinitely in a loading state.


## Owner identity and conversational behavior

The shared `ai-engine/persona.js` file defines Rahmani as the studio owner and the final decision authority. It is loaded before the deterministic conversation router and the optional local model, and is included in the service-worker cache. Clear greetings and owner introductions are answered immediately by the deterministic router. Unrecognized ordinary conversation is passed to the local model only when it is active; known deterministic audio commands are not intercepted by the model. Model-generated tool commands are accepted only when the user's original text explicitly asks for that action and the command belongs to the fixed allowlist.
