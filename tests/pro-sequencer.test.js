'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../pro/sequencer.js');
const R = require('../pro/recorder.js');
const M = require('../pro/model.js');

test('pattern model: notes add, move, resize, remove', () => {
  const p = Q.createPattern('Lead', { steps: 16 });
  assert.equal(p.notes.length, 0);
  assert.equal(Q.DRUM_KEYS.length, 4);
  const n = Q.addNote(p, { pitch: 60, start: 0.5, duration: 0.5, velocity: 0.9 });
  assert.equal(Q.findNote(p, n.id).pitch, 60);
  Q.moveNote(p, n.id, 64, 1.25);
  assert.equal(n.pitch, 64);
  assert.equal(n.start, 1.25);
  Q.resizeNote(p, n.id, 0.75);
  assert.equal(n.duration, 0.75);
  Q.addNote(p, { pitch: 200, start: -2, duration: 0.01, velocity: 5 });
  const clamped = p.notes[1];
  assert.equal(clamped.pitch, 127);
  assert.equal(clamped.start, 0);
  assert.equal(clamped.duration, 0.0625);
  assert.equal(clamped.velocity, 1);
  Q.removeNote(p, n.id);
  assert.equal(Q.findNote(p, n.id), null);
});

test('quantize snaps notes to grid and keeps a minimum duration', () => {
  const p = Q.createPattern('Q');
  const n = Q.addNote(p, { pitch: 60, start: 0.31, duration: 0.11 });
  Q.quantizePattern(p, 0.25);
  assert.equal(n.start, 0.25);
  assert.equal(n.duration, 0.25);
  assert.equal(Q.quantizeBeat(0.37, 0.25), 0.25);
  assert.equal(Q.quantizeBeat(0.4, 0.5), 0.5);
});

test('swing moves odd subdivisions only', () => {
  assert.equal(Q.swingBeat(0, 0.5, 0.25), 0);
  assert.equal(Q.swingBeat(0.25, 0.5, 0.25), 0.25 + 0.0625);
  assert.equal(Q.swingBeat(0.5, 0.5, 0.25), 0.5);
  assert.equal(Q.swingBeat(0.25, 0, 0.25), 0.25);
  assert.equal(Q.swingBeat(0.25, 2, 0.25), 0.375);
});

test('drum sequencer toggles steps', () => {
  const p = Q.createPattern('Beat');
  assert.equal(Q.toggleDrum(p, 'kick', 0), true);
  assert.equal(p.drums.kick[0], true);
  assert.equal(Q.toggleDrum(p, 'kick', 0), false);
  Q.setDrum(p, 'snare', 4, true);
  assert.equal(p.drums.snare[4], true);
  Q.setDrum(p, 'snare', 99, true);
  assert.equal(p.drums.snare.length, 16);
});

test('patterns and arrangement in project', () => {
  const proj = M.createProject('Seq');
  const a = Q.addPattern(proj, Q.createPattern('A'));
  const b = Q.addPattern(proj, Q.createPattern('B'));
  assert.equal(proj.sequencer.patterns.length, 2);
  assert.equal(Q.addToArrangement(proj, a.id), true);
  assert.equal(Q.addToArrangement(proj, b.id), true);
  assert.equal(Q.addToArrangement(proj, 'missing'), false);
  assert.deepEqual(Q.arrangementList(proj), [a.id, b.id]);
  Q.removeFromArrangement(proj, 0);
  assert.deepEqual(Q.arrangementList(proj), [b.id]);
  Q.removePattern(proj, b.id);
  assert.equal(proj.sequencer.patterns.length, 1);
  assert.deepEqual(Q.arrangementList(proj), []);
});

test('MIDI frequency and pitch names', () => {
  assert.equal(Math.round(Q.midiToFreq(69)), 440);
  assert.equal(Math.round(Q.midiToFreq(60)), 262);
  assert.equal(Q.pitchName(60), 'C4');
  assert.equal(Q.pitchName(69), 'A4');
  assert.equal(Q.pitchName(61), 'C#4');
});

function fakeCtx() {
  const created = [];
  function node(kind) {
    const n = {
      kind, started: false, stopped: false, connected: [],
      gain: { value: 1, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      frequency: { value: 0, setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      playbackRate: { value: 1 }, type: 'sine', Q: { value: 0 }, buffer: null,
      connect(d) { this.connected.push(d); }, disconnect() {}, start() { this.started = true; }, stop() { this.stopped = true; }
    };
    created.push(n); return n;
  }
  return {
    created, sampleRate: 44100, destination: node('dest'),
    createOscillator: () => node('osc'), createGain: () => node('gain'),
    createBufferSource: () => node('src'), createBiquadFilter: () => node('filter'),
    createBuffer(ch, len, sr) { const data = []; for (let i = 0; i < ch; i++) data.push(new Float32Array(len)); return { numberOfChannels: ch, length: len, sampleRate: sr, getChannelData: (c) => data[c] }; }
  };
}

test('schedulePattern schedules synth notes, drums and sampler playback', () => {
  const p = Q.createPattern('Song');
  Q.addNote(p, { pitch: 60, start: 0, duration: 0.5 });
  Q.addNote(p, { pitch: 64, start: 0.25, duration: 0.5 });
  Q.setDrum(p, 'kick', 0, true);
  Q.setDrum(p, 'snare', 4, true);
  Q.setDrum(p, 'hat', 2, true);
  Q.setDrum(p, 'clap', 8, true);
  const ctx = fakeCtx();
  const handle = Q.schedulePattern(ctx, p, ctx.destination, { bpm: 120, swing: 0.5, grid: 0.25 });
  assert.ok(ctx.created.some((n) => n.kind === 'osc' && n.started));
  assert.ok(ctx.created.some((n) => n.kind === 'src' && n.started));
  assert.ok(handle.duration > 1.9 && handle.duration < 2.1);
  handle.stop();
  assert.ok(ctx.created.some((n) => n.kind === 'osc' && n.stopped));

  const sampler = Q.createPattern('Sampler', { instrument: 'sampler', sampleAssetId: 'a1' });
  Q.addNote(sampler, { pitch: 72, start: 0, duration: 0.25 });
  const ctx2 = fakeCtx();
  const asset = { id: 'a1', sampleRate: 44100, duration: 0.1, channels: [new Float32Array(4410)] };
  Q.schedulePattern(ctx2, sampler, ctx2.destination, { bpm: 120, assets: { a1: asset } });
  const samplerSrc = ctx2.created.find((n) => n.kind === 'src');
  assert.ok(samplerSrc && samplerSrc.started);
  assert.equal(samplerSrc.playbackRate.value, 2);
});

test('scheduleArrangement plays patterns in order', () => {
  const proj = M.createProject('Arr');
  const a = Q.addPattern(proj, Q.createPattern('A'));
  const b = Q.addPattern(proj, Q.createPattern('B'));
  Q.addNote(a, { pitch: 60, start: 0, duration: 0.25 });
  Q.addNote(b, { pitch: 62, start: 0, duration: 0.25 });
  Q.addToArrangement(proj, a.id);
  Q.addToArrangement(proj, b.id);
  const ctx = fakeCtx();
  const h = Q.scheduleArrangement(ctx, proj, ctx.destination, { bpm: 120 });
  assert.equal(ctx.created.filter((n) => n.kind === 'osc').length, 2);
  assert.ok(h.duration > 4.0 && h.duration < 4.3, 'duration ' + h.duration);
  h.stop();
});

test('recorder helpers pick a supported mime type and report support', () => {
  const old = global.MediaRecorder;
  try {
    global.MediaRecorder = { isTypeSupported: (t) => t === 'audio/webm' };
    assert.equal(R.pickMimeType(), 'audio/webm');
    global.MediaRecorder = { isTypeSupported: () => false };
    assert.equal(R.pickMimeType(), '');
    assert.equal(R.isSupported({ mediaDevices: { getUserMedia() {} } }), true);
    assert.equal(R.isSupported({}), false);
  } finally {
    if (old === undefined) delete global.MediaRecorder; else global.MediaRecorder = old;
  }
  assert.match(R.friendlyError({ name: 'NotAllowedError' }), /میکروفون/);
});
