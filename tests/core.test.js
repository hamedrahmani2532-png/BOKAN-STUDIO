'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const core = require('../core.js');

function memoryStorage(initial) {
  const map = new Map(Object.entries(initial || {}));
  return {
    getItem(k) { return map.has(k) ? map.get(k) : null; },
    setItem(k, v) { map.set(k, String(v)); },
    _map: map
  };
}

test('loadProjects reads a saved array', () => {
  const store = memoryStorage({ bokanProjects: JSON.stringify([{ id: 1, name: 'a', type: 'general' }]) });
  assert.deepEqual(core.loadProjects(store), [{ id: 1, name: 'a', type: 'general' }]);
});

test('loadProjects returns an empty list for missing data', () => {
  assert.deepEqual(core.loadProjects(memoryStorage()), []);
  assert.deepEqual(core.loadProjects(null), []);
});

test('loadProjects survives corrupted JSON', () => {
  const store = memoryStorage({ bokanProjects: '{not valid json' });
  assert.deepEqual(core.loadProjects(store), []);
});

test('loadProjects rejects non-array stored values', () => {
  assert.deepEqual(core.loadProjects(memoryStorage({ bokanProjects: '{"x":1}' })), []);
  assert.deepEqual(core.loadProjects(memoryStorage({ bokanProjects: 'null' })), []);
  assert.deepEqual(core.loadProjects(memoryStorage({ bokanProjects: '"text"' })), []);
});

test('loadProjects survives storage getItem errors', () => {
  const store = { getItem() { throw new Error('blocked'); } };
  assert.deepEqual(core.loadProjects(store), []);
});

test('saveProjects writes JSON and reports success', () => {
  const store = memoryStorage();
  const projects = [{ id: 2, name: 'b', type: 'pattern', data: { steps: [true] } }];
  assert.equal(core.saveProjects(store, 'bokanProjects', projects), true);
  assert.deepEqual(JSON.parse(store.getItem('bokanProjects')), projects);
});

test('saveProjects returns false on quota errors and does not throw', () => {
  const store = { setItem() { throw new DOMException('quota', 'QuotaExceededError'); } };
  assert.equal(core.saveProjects(store, 'bokanProjects', [{ id: 1 }]), false);
  assert.equal(core.saveProjects(null, 'bokanProjects', []), false);
});

test('parseBackup keeps valid projects and skips duplicates', () => {
  const existing = [{ id: 1, name: 'old', type: 'general' }];
  const text = JSON.stringify({
    projects: [
      { id: 1, name: 'duplicate', type: 'general' },
      { id: 2, name: 'fresh', type: 'pattern' },
      { id: 3, name: '   ' },
      { name: 'no id' },
      null
    ]
  });
  const result = core.parseBackup(text, existing);
  assert.equal(result.valid.length, 2);
  assert.equal(result.fresh.length, 1);
  assert.equal(result.merged.length, 2);
  assert.equal(result.merged[1].name, 'fresh');
});

test('parseBackup rejects broken files', () => {
  assert.throws(() => core.parseBackup('not json', []), SyntaxError);
  assert.throws(() => core.parseBackup('{}', []), /INVALID_BACKUP/);
  assert.throws(() => core.parseBackup('{"projects":"x"}', []), /INVALID_BACKUP/);
});

test('exportFilter mirrors playback: no filter means allpass', () => {
  assert.equal(core.exportFilter('all'), 'allpass');
  assert.equal(core.exportFilter('lowpass'), 'lowpass');
  assert.equal(core.exportFilter('highpass'), 'highpass');
  assert.equal(core.exportFilter('bandpass'), 'bandpass');
  assert.equal(core.exportFilter('other'), 'allpass');
});

test('exportCutoff returns null for no filter and a number for filters', () => {
  assert.equal(core.exportCutoff('all', '1000'), null);
  assert.equal(core.exportCutoff('lowpass', '2500'), 2500);
  assert.equal(core.exportCutoff('lowpass', 'abc'), 1000);
});

test('escapeHtml escapes markup characters', () => {
  assert.equal(core.escapeHtml('<img src=x onerror="a">&'), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;');
  assert.equal(core.escapeHtml("it's"), 'it&#39;s');
});
