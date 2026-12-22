'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../pro/model.js');
const S = require('../pro/store.js');

function memoryStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v))
  };
}

test('createProject returns a valid project with mixer and sequencer', () => {
  const p = M.createProject('Demo', 'p1');
  assert.equal(p.id, 'p1');
  assert.equal(p.bpm, 120);
  assert.deepEqual(p.timeSig, [4, 4]);
  assert.ok(p.mixer.master.limiter);
  assert.ok(p.mixer.buses.busA && p.mixer.buses.busB);
  assert.deepEqual(p.sequencer.patterns, []);
  assert.equal(M.validateProject(p), true);
});

test('tracks: add, rename, remove and remove clips of removed track', () => {
  const p = M.createProject('Demo', 'p1');
  const t = M.addTrack(p, 'Vocal', 't1');
  M.updateTrack(p, t.id, { name: 'Lead', mute: true });
  assert.equal(M.findTrack(p, 't1').name, 'Lead');
  M.addClip(p, { id: 'c1', trackId: 't1', name: 'take', start: 0, duration: 3 });
  assert.equal(p.clips.length, 1);
  M.removeTrack(p, 't1');
  assert.equal(p.tracks.length, 0);
  assert.equal(p.clips.length, 0);
});

test('clips: add, move, trim left/right and duplicate', () => {
  const p = M.createProject('Demo', 'p1');
  M.addTrack(p, 'A', 't1');
  M.addAsset && null;
  const c = M.addClip(p, { id: 'c1', trackId: 't1', assetId: 'a1', name: 'loop', start: 2, offset: 1, duration: 4 });
  M.moveClip(p, 'c1', -5, 'missing');
  assert.equal(c.start, 0);
  assert.equal(c.trackId, 't1');
  M.trimClip(p, 'c1', 'end', 3, 10);
  assert.equal(c.duration, 3);
  M.trimClip(p, 'c1', 'start', 1, 10);
  assert.equal(c.start, 1);
  assert.equal(c.offset, 2);
  assert.equal(c.duration, 2);
  const d = M.duplicateClip(p, 'c1', { start: 8 });
  assert.equal(d.start, 8);
  assert.equal(d.offset, 2);
  assert.equal(p.clips.length, 2);
});

test('splitClip splits only inside the clip and keeps audio continuous', () => {
  const p = M.createProject('Demo', 'p1');
  M.addTrack(p, 'A', 't1');
  const c = M.addClip(p, { id: 'c1', trackId: 't1', assetId: 'a1', start: 1, offset: 0.5, duration: 4 });
  assert.equal(M.splitClip(p, 'c1', 1, 'x'), null);
  assert.equal(M.splitClip(p, 'c1', 5, 'x'), null);
  const right = M.splitClip(p, 'c1', 2.5, 'c2');
  assert.equal(c.start, 1);
  assert.equal(c.duration, 1.5);
  assert.equal(right.start, 2.5);
  assert.equal(right.offset, 2);
  assert.equal(right.duration, 2.5);
  assert.equal(p.clips.length, 2);
});

test('mute and solo resolve to track gain, planPlayback clips to region', () => {
  const p = M.createProject('Demo', 'p1');
  const a = M.addTrack(p, 'A', 't1');
  const b = M.addTrack(p, 'B', 't2');
  M.addClip(p, { id: 'c1', trackId: 't1', start: 0, duration: 10 });
  M.addClip(p, { id: 'c2', trackId: 't2', start: 0, duration: 10 });
  a.mute = true;
  assert.equal(M.trackGain(a, false), 0);
  assert.equal(M.trackGain(b, false), 1);
  b.solo = true;
  assert.equal(M.anySolo(p), true);
  assert.equal(M.trackGain(a, true), 0);
  let plan = M.planPlayback(p, { start: 2, end: 5 });
  assert.equal(plan.length, 1);
  assert.equal(plan[0].trackId, 't2');
  assert.equal(plan[0].when, 0);
  assert.equal(plan[0].duration, 3);
  assert.equal(plan[0].offset, 2);
  b.solo = false; a.mute = false;
  plan = M.planPlayback(p, { start: 3, end: 4 }, 't1');
  assert.equal(plan.length, 1);
  assert.equal(plan[0].offset, 3);
});

test('presets update eq, effects and volume without touching other fields', () => {
  const p = M.createProject('Demo', 'p1');
  const t = M.addTrack(p, 'Vocal', 't1');
  t.effects.bypass = true;
  M.applyPreset(p, 't1', 'vocal', {
    vocal: { eq: { low: -2, mid: 1, high: 2 }, comp: { enabled: true, threshold: -20, ratio: 4 }, effects: { reverb: { enabled: true, mix: 0.2 } } }
  });
  assert.equal(t.preset, 'vocal');
  assert.equal(t.eq.high, 2);
  assert.equal(t.comp.enabled, true);
  assert.equal(t.effects.reverb.enabled, true);
  assert.equal(t.effects.reverb.mix, 0.2);
  assert.equal(t.effects.bypass, false);
});

test('backup round trip keeps project and audio channels', () => {
  const p = M.createProject('Demo', 'p1');
  M.addTrack(p, 'A', 't1');
  p.assets.push({ id: 'a1', name: 'tone.wav', sampleRate: 44100, duration: 0.01, channels: 1 });
  const ch = new Float32Array([0.1, -0.25, 0.5, 0]);
  const text = M.projectToBackup(p, { a1: { id: 'a1', name: 'tone.wav', sampleRate: 44100, duration: 0.01, channels: [ch] } });
  assert.ok(text.length > 20);
  const restored = M.backupToProject(text);
  assert.equal(restored.project.name, 'Demo');
  assert.equal(restored.project.tracks.length, 1);
  assert.equal(restored.assets.a1.channels[0][2], 0.5);
  assert.equal(restored.assets.a1.channels[0].length, 4);
});

test('backup rejects invalid files', () => {
  assert.throws(() => M.backupToProject('not json'));
  assert.throws(() => M.backupToProject('{}'), /INVALID_PROJECT/);
  assert.throws(() => M.backupToProject({ project: { id: 1, name: 'x', tracks: [], clips: [] } }), /INVALID_PROJECT/);
});

test('History records, undoes, redoes and clears redo on a new edit', () => {
  const h = new M.History(3);
  const s0 = { name: 'zero' }, s1 = { name: 'one' }, s2 = { name: 'two' };
  h.record(s0);
  h.record(s1);
  assert.equal(h.canUndo(), true);
  assert.deepEqual(h.undo(s2), s1);
  assert.equal(h.canRedo(), true);
  assert.deepEqual(h.redo(s1), s2);
  h.record(s2);
  h.record(s0);
  h.record(s1);
  h.record(s2);
  assert.equal(h.undoStack.length, 3);
  h.record(s2);
  assert.equal(h.canRedo(), false);
  h.clear();
  assert.equal(h.canUndo(), false);
});

test('LocalStore fallback saves, lists, versions, duplicates and deletes projects', async () => {
  const store = new S.LocalStore(memoryStorage());
  assert.equal(store.kind, 'localstorage');
  const p = M.createProject('Demo', 'p1');
  M.addTrack(p, 'A', 't1');
  await store.saveProject(p, {});
  assert.equal((await store.listProjects()).length, 1);
  const loaded = await store.loadProject('p1');
  assert.equal(loaded.project.name, 'Demo');
  assert.equal(loaded.assets && Object.keys(loaded.assets).length, 0);
  const v = await store.saveVersion(p, 'first');
  assert.equal((await store.listVersions('p1')).length, 1);
  const restored = await store.restoreVersion(v.id);
  assert.equal(restored.name, 'Demo');
  await store.deleteProject('p1');
  assert.equal(await store.loadProject('p1'), null);
  assert.equal((await store.listVersions('p1')).length, 0);
});

test('debounce runs once with the last arguments', async () => {
  const calls = [];
  const d = S.debounce((x) => calls.push(x), 10);
  d(1); d(2); d(3);
  assert.equal(calls.length, 0);
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(calls, [3]);
});
