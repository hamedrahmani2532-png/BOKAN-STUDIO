'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../pro/analysis.js');
const D = require('../pro/dsp.js');

const SR = 44100;
function sine(freq, dur, amp = 1) {
  const n = Math.round(SR * dur), a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.sin(2 * Math.PI * freq * i / SR) * amp;
  return a;
}
function clicks(bpm, dur) {
  const n = Math.round(SR * dur), a = new Float32Array(n);
  const every = Math.round(SR * 60 / bpm);
  for (let start = 0; start < n; start += every) {
    for (let i = 0; i < 600 && start + i < n; i++) a[start + i] += Math.exp(-i / 80) * Math.sin(2 * Math.PI * 1200 * i / SR);
  }
  return a;
}
function mix(...parts) {
  const len = Math.max(...parts.map((p) => p.length)), out = new Float32Array(len);
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] += p[i];
  return out;
}

test('peak, RMS and clipping meters', () => {
  const ch = [new Float32Array([0.5, -1, 0.25]), new Float32Array([0, 0.5, -0.5])];
  const peak = A.computePeak(ch);
  assert.equal(peak.peak, 1);
  assert.equal(peak.clippedSamples, 1);
  assert.equal(peak.totalSamples, 6);
  const rms = A.computeRms([new Float32Array([1, -1, 1, -1])]);
  assert.equal(rms.rms, 1);
  assert.equal(rms.rmsDb, 0);
  const info = A.analyze(ch, 48000);
  assert.equal(info.channels, 2);
  assert.equal(info.frames, 3);
  assert.equal(info.duration, 3 / 48000);
  assert.ok(info.clippedPercent > 0);
});

test('FFT spectrum finds a sine peak near the right frequency', () => {
  const mono = sine(1000, 0.2);
  const spec = A.spectrum(mono, 2048);
  let maxK = 0;
  for (let k = 1; k < spec.length; k++) if (spec[k] > spec[maxK]) maxK = k;
  const peakFreq = maxK * SR / 2048;
  assert.ok(Math.abs(peakFreq - 1000) < 30, 'peak was ' + peakFreq);
  const re = new Float64Array([1, 0, -1, 0]);
  A.fft(re, new Float64Array(4));
  // FFT of [1,0,-1,0] has bin 1 = 2 and bin 3 = 2
  assert.ok(Math.abs(re[1] - 2) < 1e-9);
  assert.ok(Math.abs(re[3] - 2) < 1e-9);
});

test('BPM estimation detects synthetic click tracks', () => {
  for (const bpm of [90, 120, 140]) {
    const res = A.estimateBpm(clicks(bpm, 10), SR);
    assert.ok(Math.abs(res.bpm - bpm) < 3, `expected ${bpm}, got ${res.bpm}`);
    assert.ok(res.confidence > 0);
  }
  assert.equal(A.estimateBpm(new Float32Array(10000), SR).bpm, 0);
  assert.equal(A.estimateBpm(sine(440, 2, 0.4), SR).bpm, 0);
});

test('pitch detection finds A4 and its note name', () => {
  const res = A.detectPitch(sine(440, 0.5, 0.5), SR);
  assert.ok(Math.abs(res.frequency - 440) < 3, 'got ' + res.frequency);
  assert.equal(res.note, 'A4');
  assert.ok(res.confidence > 0.8);
  const track = A.pitchTrack([sine(440, 0.5, 0.5)], SR, { size: 2048, hop: 4096 });
  assert.ok(track.length >= 3);
  assert.equal(track[0].note, 'A4');
});

test('key estimation finds C major from a C major chord', () => {
  const chord = mix(sine(261.63, 2, 0.3), sine(329.63, 2, 0.3), sine(392.0, 2, 0.3));
  const res = A.estimateKey(chord, SR);
  assert.equal(res.root, 'C');
  assert.equal(res.mode, 'major');
  assert.ok(res.confidence > 0.5);
  const aMajor = mix(sine(220.0, 2, 0.3), sine(277.18, 2, 0.3), sine(329.63, 2, 0.3));
  const resA = A.estimateKey(aMajor, SR);
  assert.equal(resA.root, 'A');
  assert.equal(resA.mode, 'major');
  const aMinor = mix(sine(220.0, 2, 0.3), sine(261.63, 2, 0.3), sine(329.63, 2, 0.3));
  const resAm = A.estimateKey(aMinor, SR);
  assert.equal(resAm.root, 'A');
  assert.equal(resAm.mode, 'minor');
});

test('biquad high-pass attenuates lows and passes highs', () => {
  const low = D.processBiquad(sine(50, 0.5), SR, 'highpass', 500, 0.707);
  const high = D.processBiquad(sine(5000, 0.5), SR, 'highpass', 500, 0.707);
  const rms = (b) => { let s = 0; for (let i = 2000; i < b.length; i++) s += b[i] * b[i]; return Math.sqrt(s / (b.length - 2000)); };
  assert.ok(rms(low) < 0.12, 'low rms ' + rms(low));
  assert.ok(rms(high) > 0.65, 'high rms ' + rms(high));
});

test('noise gate passes loud audio and silences quiet sections', () => {
  const n = SR, a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = Math.sin(2 * Math.PI * 220 * i / SR) * (i < n / 2 ? 0.4 : 0.005);
  const out = D.applyGate([a], SR, { thresholdDb: -30, attack: 0.005, release: 0.02 })[0];
  let loudPeak = 0;
  for (let i = Math.floor(n * 0.1); i < Math.floor(n * 0.4); i++) loudPeak = Math.max(loudPeak, Math.abs(out[i]));
  assert.ok(loudPeak > 0.38, 'loud peak ' + loudPeak);
  let tail = 0;
  for (let i = Math.floor(n * 0.8); i < n; i++) tail = Math.max(tail, Math.abs(out[i]));
  assert.ok(tail < 0.001, 'tail ' + tail);
});

test('noise reduction removes DC rumble', () => {
  const a = new Float32Array(SR);
  a.fill(0.2);
  const out = D.reduceNoise([a], SR, { highpassHz: 80, thresholdDb: -40 })[0];
  let maxTail = 0;
  for (let i = SR / 2; i < SR; i++) maxTail = Math.max(maxTail, Math.abs(out[i]));
  assert.ok(maxTail < 0.005, 'tail ' + maxTail);
});

test('de-esser lowers loud sibilance but keeps low tones', () => {
  const high = D.deEss([sine(8000, 0.5, 0.5)], SR, { thresholdDb: -28, ratio: 4, freq: 5500 })[0];
  const low = D.deEss([sine(300, 0.5, 0.3)], SR, { thresholdDb: -28, ratio: 4, freq: 5500 })[0];
  const rms = (b) => { let s = 0; for (let i = 3000; i < b.length; i++) s += b[i] * b[i]; return Math.sqrt(s / (b.length - 3000)); };
  assert.ok(rms(high) < 0.35, 'high rms ' + rms(high));
  assert.ok(rms(low) > 0.19, 'low rms ' + rms(low));
});

test('normalize and vocal process chain keep peaks in range', () => {
  const out = D.normalize([new Float32Array([0.25, -0.5, 0.125])], -6);
  const target = Math.pow(10, -6 / 20);
  assert.ok(Math.abs(out[0][1] + target) < 1e-6);
  const processed = D.processVocal([sine(440, 0.5, 0.4)], SR);
  assert.equal(processed[0].length, Math.round(SR * 0.5));
  assert.ok(Math.max(...processed[0].map(Math.abs)) <= 1);
});
