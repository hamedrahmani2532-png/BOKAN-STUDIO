# BOKAN STUDIO — Mobile-first audio engine

## Primary runtime: Android browser, no server

The primary BOKAN audio workflow runs directly inside a modern mobile browser using the Web Audio API. It does not require a computer, Python, Ollama, an API key, a cloud account, a subscription, or a payment method.

The on-device workspace currently provides:

- Audio file selection and decoding supported by the browser.
- Microphone recording through the browser MediaRecorder API, with local preview, download, and loading the recording into the analysis workspace. External recordings can also be imported through the Android file picker; direct system-audio loopback capture is not guaranteed by Android browsers.
- Duration, sample rate, channel count, RMS and peak measurements.
- Estimated tempo using an onset-envelope autocorrelation heuristic.
- A rough ranking of dominant pitch classes using Goertzel spectral measurements.
- Offline rendering with high-pass and low-pass filters, one peaking EQ band, dynamics compression, and algorithmic reverb.
- Playback and 16-bit PCM WAV export.
- Initial local vocal-analysis module: voiced-frame detection, monophonic F0 estimation, note segmentation, approximate cents deviation, and a heuristic vibrato indicator. Analysis is capped to the first 60 seconds and internally downsampled for mobile performance. It now renders a horizontally scrollable pitch-contour chart and a separate note-segment lane; the chart is a visualization of the same estimated F0 data, not a polyphonic transcription.

All selected audio remains in the browser session and is processed locally. The web app does not upload the selected audio to a BOKAN server.

## Accuracy and limitations

BPM and pitch-class results are estimates. The pitch-class ranking is not definitive key, chord, scale, or maqam detection. Polyphonic arrangements, percussion-heavy material, tuning offsets, and short clips can reduce accuracy.

The vocal analyzer estimates F0 from the mixed signal and is most reliable on isolated, monophonic voice samples. It does not separate voice from instruments, and its vibrato indicator is heuristic. It does not yet estimate formants or identify vocal timbre with validated models. The current browser engine does **not** provide neural source separation (Demucs), generative vocals, voice cloning, full-song generation, or a generative chat assistant. These are not represented as active features. The reverb is an algorithmic impulse response, not a studio convolution library. The WAV exporter currently writes 16-bit PCM at the source sample rate.

## Mobile compatibility

Use an up-to-date Android browser with Web Audio API support. Audio decoding depends on codecs supported by that browser. Large files require sufficient free memory; for stable operation on a phone, start with shorter files and close other heavy browser tabs. If the browser suspends audio, tap a playback or processing control again to resume its audio context.

## Legacy optional desktop backend

`server.py`, `requirements.txt`, and the platform setup scripts are retained as a separate legacy experiment for users who independently have a compatible computer. They are **not required** by the primary BOKAN website, are not connected to the mobile workspace, and must not be presented as the installation path for a phone-only user.

The former optional backend used Ollama/Qwen, librosa, Demucs, and noisereduce. Model weights and dependencies were not bundled with the website. Its existence does not mean those engines are deployed or available in the mobile version.
