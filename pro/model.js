/* BOKAN STUDIO PRO — project model and pure edit operations. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var seq = 0;
  function uid(prefix) {
    seq += 1;
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + seq.toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function defaultEQ() { return { low: 0, mid: 0, high: 0 }; }
  function defaultComp() { return { enabled: false, threshold: -18, ratio: 3, attack: 0.01, release: 0.2 }; }
  function defaultGate() { return { enabled: false, threshold: -45, attack: 0.005, release: 0.08 }; }
  function defaultEffects() {
    return {
      bypass: false,
      distortion: { enabled: false, drive: 0.3, mix: 0 },
      chorus: { enabled: false, rate: 1.2, depth: 0.004, mix: 0 },
      flanger: { enabled: false, rate: 0.25, depth: 0.003, feedback: 0.5, mix: 0 },
      delay: { enabled: false, time: 0.25, feedback: 0.3, mix: 0 },
      reverb: { enabled: false, decay: 2.2, mix: 0 }
    };
  }
  function createTrack(name, id) {
    return {
      id: id || uid('trk'), name: name || 'Track',
      mute: false, solo: false, armed: false,
      volume: 1, pan: 0, route: 'master',
      eq: defaultEQ(), comp: defaultComp(), gate: defaultGate(),
      effects: defaultEffects(), preset: 'flat'
    };
  }
  function createBus(name, id) { return { id: id || uid('bus'), name: name || 'Bus', volume: 1, pan: 0 }; }
  function createMasterMix() {
    return { volume: 1, limiter: true, limiterThreshold: -1, comp: defaultComp() };
  }
  function createProject(name, id) {
    var now = new Date().toISOString();
    return {
      id: id || uid('prj'), name: name || 'پروژه بدون نام', version: 2, app: 'BOKAN STUDIO',
      createdAt: now, updatedAt: now,
      bpm: 120, timeSig: [4, 4],
      tracks: [], clips: [], assets: [],
      mixer: { master: createMasterMix(), buses: { busA: createBus('Bus A', 'busA'), busB: createBus('Bus B', 'busB') } },
      sequencer: { patterns: [] },
      regions: { start: 0, end: 0 },
      playhead: 0
    };
  }
  function touch(project) { project.updatedAt = new Date().toISOString(); return project; }
  function findTrack(project, id) { return project.tracks.find(function (t) { return t.id === id; }) || null; }
  function findClip(project, id) { return project.clips.find(function (c) { return c.id === id; }) || null; }
  function findAsset(project, id) { return (project.assets || []).find(function (a) { return a.id === id; }) || null; }

  function addTrack(project, name, id) {
    var t = createTrack(name || ('Track ' + (project.tracks.length + 1)), id);
    project.tracks.push(t); touch(project); return t;
  }
  function removeTrack(project, trackId) {
    project.tracks = project.tracks.filter(function (t) { return t.id !== trackId; });
    project.clips = project.clips.filter(function (c) { return c.trackId !== trackId; });
    touch(project); return project;
  }
  function updateTrack(project, trackId, patch) {
    var t = findTrack(project, trackId);
    if (!t || !patch) return t;
    Object.keys(patch).forEach(function (k) { if (k !== 'id') t[k] = patch[k]; });
    touch(project); return t;
  }
  function addClip(project, data) {
    var clip = {
      id: data.id || uid('clip'), trackId: data.trackId, assetId: data.assetId || null,
      name: data.name || 'Clip', start: Math.max(0, Number(data.start) || 0),
      offset: Math.max(0, Number(data.offset) || 0),
      duration: Math.max(0.01, Number(data.duration) || 0.01)
    };
    if (!findTrack(project, clip.trackId)) return null;
    project.clips.push(clip); touch(project); return clip;
  }
  function removeClip(project, clipId) {
    project.clips = project.clips.filter(function (c) { return c.id !== clipId; });
    touch(project); return project;
  }
  function moveClip(project, clipId, start, trackId) {
    var c = findClip(project, clipId); if (!c) return null;
    c.start = Math.max(0, Number(start) || 0);
    if (trackId && findTrack(project, trackId)) c.trackId = trackId;
    touch(project); return c;
  }
  function assetDuration(project, clip) {
    var a = findAsset(project, clip.assetId);
    return a && a.duration > 0 ? a.duration : clip.offset + clip.duration;
  }
  /* edge: 'start' means the new timeline start position; 'end' means the new timeline end position. */
  function trimClip(project, clipId, edge, value, durationLimit) {
    var c = findClip(project, clipId); if (!c) return null;
    var limit = Number(durationLimit) > 0 ? Number(durationLimit) : assetDuration(project, c);
    var end = c.start + c.duration;
    if (edge === 'start') {
      var minStart = Math.max(0, c.start - c.offset);
      var ns = Math.min(Math.max(minStart, Number(value) || 0), end - 0.01);
      var delta = ns - c.start;
      c.offset = Math.max(0, c.offset + delta);
      c.start = ns;
      c.duration = end - ns;
    } else {
      var ne = Math.min(Math.max(c.start + 0.01, Number(value) || 0), c.start + (limit - c.offset));
      c.duration = Math.max(0.01, ne - c.start);
    }
    touch(project); return c;
  }
  function splitClip(project, clipId, atTime, newId) {
    var c = findClip(project, clipId); if (!c) return null;
    var rel = Number(atTime) - c.start;
    if (!(rel > 0.01 && rel < c.duration - 0.01)) return null;
    var right = {
      id: newId || uid('clip'), trackId: c.trackId, assetId: c.assetId, name: c.name,
      start: c.start + rel, offset: c.offset + rel, duration: c.duration - rel
    };
    c.duration = rel;
    project.clips.push(right); touch(project); return right;
  }
  function duplicateClip(project, clipId, options) {
    var c = findClip(project, clipId); if (!c) return null;
    var o = options || {};
    var start = Math.max(0, o.start !== undefined ? Number(o.start) : c.start + c.duration);
    var copy = {
      id: o.id || uid('clip'), trackId: (o.trackId && findTrack(project, o.trackId)) ? o.trackId : c.trackId,
      assetId: c.assetId, name: c.name, start: start, offset: c.offset, duration: c.duration
    };
    project.clips.push(copy); touch(project); return copy;
  }
  function totalDuration(project) {
    return project.clips.reduce(function (m, c) { return Math.max(m, c.start + c.duration); }, 0);
  }
  function applyPreset(project, trackId, presetName, presets) {
    var t = findTrack(project, trackId); if (!t || !presets || !presets[presetName]) return t;
    var p = presets[presetName];
    t.preset = presetName;
    if (p.eq) t.eq = Object.assign({}, t.eq, p.eq);
    if (p.comp) t.comp = Object.assign({}, t.comp, p.comp);
    if (p.gate) t.gate = Object.assign({}, t.gate, p.gate);
    if (p.effects) {
      var f = defaultEffects();
      Object.keys(f).forEach(function (k) {
        if (k === 'bypass') { if (p.effects.bypass !== undefined) f.bypass = !!p.effects.bypass; }
        else if (p.effects[k]) f[k] = Object.assign({}, f[k], p.effects[k]);
      });
      t.effects = f;
    }
    if (p.volume !== undefined) t.volume = p.volume;
    touch(project); return t;
  }
  function anySolo(project) { return project.tracks.some(function (t) { return t.solo; }); }
  function trackGain(track, soloActive) {
    if (track.mute) return 0;
    if (soloActive && !track.solo) return 0;
    return 1;
  }
  /* Playback plan for a clip list inside a time region. Pure and testable. */
  function planPlayback(project, region, onlyTrackId) {
    var start = region && isFinite(region.start) ? Math.max(0, region.start) : 0;
    var end = region && region.end > start ? region.end : Infinity;
    var solo = anySolo(project);
    var plan = [];
    project.clips.forEach(function (c) {
      if (onlyTrackId && c.trackId !== onlyTrackId) return;
      var track = findTrack(project, c.trackId); if (!track) return;
      var gain = trackGain(track, solo); if (gain === 0) return;
      var clipEnd = c.start + c.duration;
      var from = Math.max(c.start, start), to = Math.min(clipEnd, end);
      if (to <= from) return;
      plan.push({
        clipId: c.id, trackId: c.trackId, assetId: c.assetId,
        when: from - start, offset: c.offset + (from - c.start), duration: to - from,
        gain: gain
      });
    });
    return plan;
  }
  function projectDurationForRegion(project, region) {
    var total = totalDuration(project);
    if (!region) return total;
    var s = Math.max(0, Number(region.start) || 0);
    var e = Number(region.end) > s ? Number(region.end) : total;
    return Math.max(0.01, Math.min(e, total) - s);
  }

  function validateProject(obj) {
    if (!obj || typeof obj !== 'object') throw new Error('INVALID_PROJECT');
    if (typeof obj.id !== 'string' || !obj.id || typeof obj.name !== 'string') throw new Error('INVALID_PROJECT');
    if (!Array.isArray(obj.tracks) || !Array.isArray(obj.clips)) throw new Error('INVALID_PROJECT');
    return true;
  }

  function normalizeProject(obj) {
    validateProject(obj);
    var base = createProject(obj.name, obj.id);
    base.createdAt = obj.createdAt || base.createdAt;
    base.updatedAt = obj.updatedAt || base.updatedAt;
    base.bpm = Number(obj.bpm) > 0 ? Number(obj.bpm) : 120;
    if (Array.isArray(obj.timeSig) && obj.timeSig.length === 2) base.timeSig = obj.timeSig.map(Number);
    base.tracks = obj.tracks.map(function (t) {
      var d = createTrack(t.name || 'Track', t.id || uid('trk'));
      Object.keys(d).forEach(function (k) {
        if (t[k] === undefined) return;
        if (k === 'eq' || k === 'comp' || k === 'gate') d[k] = Object.assign({}, d[k], t[k]);
        else if (k === 'effects') {
          var f = defaultEffects();
          Object.keys(f).forEach(function (ek) {
            if (ek === 'bypass') { if (t.effects && t.effects.bypass !== undefined) f.bypass = !!t.effects.bypass; }
            else if (t.effects && t.effects[ek]) f[ek] = Object.assign({}, f[ek], t.effects[ek]);
          });
          d.effects = f;
        } else d[k] = t[k];
      });
      return d;
    });
    base.clips = obj.clips.filter(function (c) { return c && typeof c === 'object' && c.trackId; }).map(function (c) {
      return {
        id: c.id || uid('clip'), trackId: c.trackId, assetId: c.assetId || null, name: c.name || 'Clip',
        start: Math.max(0, Number(c.start) || 0), offset: Math.max(0, Number(c.offset) || 0),
        duration: Math.max(0.01, Number(c.duration) || 0.01)
      };
    });
    base.assets = Array.isArray(obj.assets) ? obj.assets.filter(function (a) { return a && a.id; }) : [];
    if (obj.mixer) {
      if (obj.mixer.master) base.mixer.master = Object.assign({}, base.mixer.master, obj.mixer.master);
      if (obj.mixer.buses) {
        base.mixer.buses.busA = Object.assign({}, base.mixer.buses.busA, obj.mixer.buses.busA || {});
        base.mixer.buses.busB = Object.assign({}, base.mixer.buses.busB, obj.mixer.buses.busB || {});
      }
    }
    if (obj.sequencer && Array.isArray(obj.sequencer.patterns)) base.sequencer = obj.sequencer;
    if (obj.regions) base.regions = { start: Number(obj.regions.start) || 0, end: Number(obj.regions.end) || 0 };
    base.playhead = Number(obj.playhead) || 0;
    return base;
  }

  /* Base64 helpers for Float32Array audio in JSON backups. */
  function floatToBase64(f32) {
    var u8 = new Uint8Array(f32.buffer, f32.byteOffset, f32.byteLength);
    var bin = '';
    for (var i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    return typeof btoa === 'function' ? btoa(bin) : Buffer.from(bin, 'binary').toString('base64');
  }
  function base64ToFloat(str) {
    var bin = typeof atob === 'function' ? atob(str) : Buffer.from(str, 'base64').toString('binary');
    var u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Float32Array(u8.buffer, 0, Math.floor(u8.byteLength / 4));
  }
  function projectToBackup(project, runtimeAssets) {
    var assets = [];
    if (runtimeAssets) {
      Object.keys(runtimeAssets).forEach(function (id) {
        var a = runtimeAssets[id];
        if (!a) return;
        assets.push({
          id: a.id, name: a.name, sampleRate: a.sampleRate, duration: a.duration,
          channels: a.channels.map(function (ch) { return floatToBase64(ch); })
        });
      });
    }
    return JSON.stringify({
      app: 'BOKAN STUDIO PRO', version: 2, exportedAt: new Date().toISOString(),
      project: project, audio: assets
    }, null, 1);
  }
  function backupToProject(text) {
    var obj = typeof text === 'string' ? JSON.parse(text) : text;
    if (!obj || typeof obj !== 'object') throw new Error('INVALID_BACKUP');
    var project = normalizeProject(obj.project || obj);
    var runtime = {};
    if (Array.isArray(obj.audio)) {
      obj.audio.forEach(function (a) {
        if (!a || !a.id || !Array.isArray(a.channels)) return;
        var channels = a.channels.map(base64ToFloat);
        runtime[a.id] = {
          id: a.id, name: a.name || 'Audio', sampleRate: Number(a.sampleRate) || 44100,
          duration: Number(a.duration) || (channels[0] ? channels[0].length / (Number(a.sampleRate) || 44100) : 0),
          channels: channels
        };
      });
    }
    return { project: project, assets: runtime };
  }

  function History(limit) {
    this.limit = limit || 40;
    this.undoStack = [];
    this.redoStack = [];
  }
  History.prototype.record = function (snapshot) {
    if (!snapshot) return;
    this.undoStack.push(JSON.stringify(snapshot));
    if (this.undoStack.length > this.limit) this.undoStack.shift();
    this.redoStack = [];
  };
  History.prototype.undo = function (current) {
    if (!this.undoStack.length) return null;
    this.redoStack.push(JSON.stringify(current));
    return JSON.parse(this.undoStack.pop());
  };
  History.prototype.redo = function (current) {
    if (!this.redoStack.length) return null;
    this.undoStack.push(JSON.stringify(current));
    return JSON.parse(this.redoStack.pop());
  };
  History.prototype.canUndo = function () { return this.undoStack.length > 0; };
  History.prototype.canRedo = function () { return this.redoStack.length > 0; };
  History.prototype.clear = function () { this.undoStack = []; this.redoStack = []; };

  return {
    uid: uid,
    defaultEffects: defaultEffects,
    createTrack: createTrack,
    createBus: createBus,
    createMasterMix: createMasterMix,
    createProject: createProject,
    findTrack: findTrack,
    findClip: findClip,
    findAsset: findAsset,
    addTrack: addTrack,
    removeTrack: removeTrack,
    updateTrack: updateTrack,
    addClip: addClip,
    removeClip: removeClip,
    moveClip: moveClip,
    trimClip: trimClip,
    splitClip: splitClip,
    duplicateClip: duplicateClip,
    totalDuration: totalDuration,
    applyPreset: applyPreset,
    anySolo: anySolo,
    trackGain: trackGain,
    planPlayback: planPlayback,
    projectDurationForRegion: projectDurationForRegion,
    validateProject: validateProject,
    normalizeProject: normalizeProject,
    floatToBase64: floatToBase64,
    base64ToFloat: base64ToFloat,
    projectToBackup: projectToBackup,
    backupToProject: backupToProject,
    History: History
  };
});
