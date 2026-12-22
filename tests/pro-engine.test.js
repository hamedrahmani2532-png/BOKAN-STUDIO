'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../pro/wav.js');
const M = require('../pro/model.js');
const MX = require('../pro/mixer.js');

function fakeBuffer(channels, sampleRate) {
  return {
    numberOfChannels: channels.length, length: channels[0].length, sampleRate,
    getChannelData: (c) => channels[c]
  };
}

test('WAV 16-bit header and samples are correct', () => {
  const buf = fakeBuffer([new Float32Array([0, 0.5, -0.5, 1, -1, 2])], 48000);
  const ab = W.encodeWav(buf, 16);
  const v = new DataView(ab);
  const str = (o, n) => String.fromCharCode(...new Uint8Array(ab, o, n));
  assert.equal(str(0, 4), 'RIFF');
  assert.equal(str(8, 4), 'WAVE');
  assert.equal(str(12, 4), 'fmt ');
  assert.equal(v.getUint16(20, true), 1);
  assert.equal(v.getUint16(22, true), 1);
  assert.equal(v.getUint32(24, true), 48000);
  assert.equal(v.getUint16(34, true), 16);
  assert.equal(v.getUint32(40, true), 12);
  assert.equal(ab.byteLength, 44 + 12);
  assert.equal(v.getInt16(44, true), 0);
  assert.equal(v.getInt16(46, true), 16384);
  assert.equal(v.getInt16(48, true), -16384);
  assert.equal(v.getInt16(50, true), 32767);
  assert.equal(v.getInt16(52, true), -32768);
  assert.equal(v.getInt16(54, true), 32767);
});

test('WAV 24-bit stereo is interleaved and signed correctly', () => {
  const buf = fakeBuffer([new Float32Array([0.5, -0.5]), new Float32Array([0, 1])], 44100);
  const ab = W.encodeWav(buf, 24);
  const v = new DataView(ab);
  assert.equal(v.getUint16(34, true), 24);
  assert.equal(v.getUint16(32, true), 6);
  assert.equal(v.getUint32(40, true), 12);
  const s24 = (o) => { let x = v.getUint8(o) | (v.getUint8(o + 1) << 8) | (v.getUint8(o + 2) << 16); if (x >= 0x800000) x -= 0x1000000; return x; };
  assert.equal(s24(44), Math.round(0.5 * 8388607));
  assert.equal(s24(47), 0);
  assert.equal(s24(50), Math.round(-0.5 * 8388608));
  assert.equal(s24(53), 8388607);
  assert.equal(ab.byteLength, 44 + 12);
});

test('WAV 32-bit float uses format 3 and stores float samples', () => {
  const buf = fakeBuffer([new Float32Array([0.25, -0.75])], 96000);
  const ab = W.encodeWav(buf, 32);
  const v = new DataView(ab);
  assert.equal(v.getUint16(20, true), 3);
  assert.equal(v.getUint16(34, true), 32);
  assert.equal(v.getUint32(24, true), 96000);
  assert.equal(v.getFloat32(44, true), 0.25);
  assert.equal(v.getFloat32(48, true), -0.75);
});

test('WAV rejects unsupported bit depth', () => {
  assert.throws(() => W.encodeWav(fakeBuffer([new Float32Array(1)], 44100), 8), /Unsupported/);
});

function fakeNode() {
  return {
    connectedTo: [], disconnected: false,
    connect(dest) { this.connectedTo.push(dest); return dest; },
    disconnect() { this.disconnected = true; },
    gain: { value: 1 }, frequency: { value: 0 }, Q: { value: 0 }, delayTime: { value: 0 },
    threshold: { value: 0 }, ratio: { value: 1 }, knee: { value: 0 }, attack: { value: 0.003 }, release: { value: 0.1 },
    pan: { value: 0 }, curve: null, oversample: 'none', type: 'sine', buffer: null, onended: null, startArgs: null,
    parameters: undefined,
    start(...args) { this.startArgs = args; }, stop() {}
  };
}
function makeFakeCtx() {
  const ctx = {
    sampleRate: 48000, destination: fakeNode(), sources: [],
    createGain: () => fakeNode(),
    createBiquadFilter: () => fakeNode(),
    createDynamicsCompressor: () => fakeNode(),
    createWaveShaper: () => fakeNode(),
    createDelay: () => fakeNode(),
    createOscillator: () => fakeNode(),
    createStereoPanner: () => fakeNode(),
    createConvolver: () => fakeNode(),
    createAnalyser: () => Object.assign(fakeNode(), { fftSize: 2048 }),
    createBufferSource() { const n = fakeNode(); ctx.sources.push(n); return n; },
    createBuffer(ch, len, sr) {
      const data = []; for (let i = 0; i < ch; i++) data.push(new Float32Array(len));
      return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (c) => data[c] };
    }
  };
  return ctx;
}

function setupProject() {
  const p = M.createProject('Mix', 'p1');
  const t1 = M.addTrack(p, 'Vocal', 't1');
  const t2 = M.addTrack(p, 'Drum', 't2');
  t1.volume = 0.8; t1.pan = 0.2; t1.eq.low = 3; t1.comp.enabled = true; t1.comp.threshold = -22; t1.comp.ratio = 4;
  t1.effects.reverb = { enabled: true, decay: 2, mix: 0.4 };
  t1.effects.delay = { enabled: true, time: 0.3, feedback: 0.4, mix: 0.25 };
  t2.volume = 0.5; t2.mute = true;
  return p;
}

test('mixer graph builds a channel per track and applies volume, pan, EQ and compressor', async () => {
  const p = setupProject();
  const ctx = makeFakeCtx();
  const graph = await MX.buildMixerGraph(ctx, p, {});
  assert.ok(graph.trackNodes.t1 && graph.trackNodes.t2);
  assert.equal(graph.trackNodes.t1.volume.gain.value, 0.8);
  assert.equal(graph.trackNodes.t1.panner.pan.value, 0.2);
  assert.equal(graph.trackNodes.t1.eqLow.gain.value, 3);
  assert.equal(graph.trackNodes.t1.comp.threshold.value, -22);
  assert.equal(graph.trackNodes.t1.comp.ratio.value, 4);
  assert.equal(graph.trackNodes.t2.volume.gain.value, 0);
  assert.equal(graph.gateModes.t1, 'bypass');
  assert.equal(graph.master.limiter.threshold.value, -1);
  assert.equal(graph.master.limiter.ratio.value, 20);
  assert.ok(graph.analyser);
});

test('mixer applies effect mixes, bypass and delay feedback', async () => {
  const p = setupProject();
  const ctx = makeFakeCtx();
  const graph = await MX.buildMixerGraph(ctx, p, {});
  const fx = graph.trackNodes.t1.fx;
  assert.equal(fx.reverb.wet.gain.value, 0.4);
  assert.equal(fx.reverb.dry.gain.value, 0.6);
  assert.equal(fx.delay.wet.gain.value, 0.25);
  assert.equal(fx.delay.delay.delayTime.value, 0.3);
  assert.equal(fx.delay.fb.gain.value, 0.4);
  assert.equal(fx.dist.wet.gain.value, 0);
  assert.equal(fx.chorus.wet.gain.value, 0);
  p.tracks[0].effects.bypass = true;
  graph.updateTrack('t1', p.tracks[0]);
  assert.equal(graph.trackNodes.t1.fx.reverb.wet.gain.value, 0);
  assert.equal(graph.trackNodes.t1.fx.delay.wet.gain.value, 0);
  assert.equal(graph.trackNodes.t1.fx.reverb.dry.gain.value, 1);
});

test('mixer updateTrack applies mute and solo correctly and updates limiter', async () => {
  const p = setupProject();
  const ctx = makeFakeCtx();
  const graph = await MX.buildMixerGraph(ctx, p, {});
  p.tracks[1].mute = false;
  graph.updateTrack('t2', p.tracks[1]);
  assert.equal(graph.trackNodes.t2.volume.gain.value, 0.5);
  p.tracks[0].solo = true;
  graph.updateTrack('t1', p.tracks[0]);
  graph.updateTrack('t2', p.tracks[1]);
  assert.equal(graph.trackNodes.t2.volume.gain.value, 0);
  assert.equal(graph.trackNodes.t1.volume.gain.value, 0.8);
  graph.updateMaster({ volume: 0.6, limiter: false, limiterThreshold: -1 });
  assert.equal(graph.master.volume.gain.value, 0.6);
  assert.equal(graph.master.limiter.threshold.value, 0);
  assert.equal(graph.master.limiter.ratio.value, 1);
});

test('playback scheduling uses region offsets and skips muted tracks', async () => {
  const p = setupProject();
  M.addClip(p, { id: 'c1', trackId: 't1', assetId: 'a1', start: 1, offset: 0.5, duration: 4 });
  M.addClip(p, { id: 'c2', trackId: 't2', assetId: 'a1', start: 1, offset: 0, duration: 4 });
  const ctx = makeFakeCtx();
  const graph = await MX.buildMixerGraph(ctx, p, {});
  const plan = M.planPlayback(p, { start: 2, end: 4 });
  assert.equal(plan.length, 1);
  const buffer = { duration: 10 };
  const handle = MX.schedulePlayback(ctx, graph, plan, () => buffer, 0.25);
  assert.equal(handle.sources.length, 1);
  assert.deepEqual(handle.sources[0].startArgs, [0.25, 1.5, 2]);
  assert.ok(handle.sources[0].connectedTo.includes(graph.trackInputs.t1));
  handle.stop();
  assert.equal(handle.sources[0].disconnected, true);
});

test('track presets exist and contain usable values', () => {
  for (const name of ['flat', 'vocal', 'drum', 'warm', 'bright', 'space', 'synth']) {
    assert.ok(MX.TRACK_PRESETS[name], name);
  }
  assert.equal(MX.TRACK_PRESETS.vocal.gate.enabled, true);
  assert.ok(MX.makeCurve(0.5) instanceof Float32Array);
});
