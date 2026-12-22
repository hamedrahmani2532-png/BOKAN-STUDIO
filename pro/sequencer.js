/* BOKAN STUDIO PRO — pattern model, piano roll edits, drum sequencer, local synth and sampler scheduling. */
(function (root, factory) {
  var ns = root ? (root.BokanPro = root.BokanPro || {}) : {};
  var deps = { wav: root ? ns : require('./wav.js') };
  var api = factory(deps);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) Object.assign(ns, api);
})(typeof window !== 'undefined' ? window : null, function (deps) {
  'use strict';
  var W = deps.wav;
  var seq = 0;
  function uid(prefix) { seq += 1; return (prefix || 'n') + '_' + Date.now().toString(36) + '_' + seq.toString(36) + Math.random().toString(36).slice(2, 5); }
  var DRUM_KEYS = ['kick', 'snare', 'hat', 'clap'];
  var PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

  function emptySteps(count) { var a = []; for (var i = 0; i < (count || 16); i++) a.push(false); return a; }
  function createPattern(name, options) {
    var o = options || {};
    var steps = o.steps || 16;
    var drums = {};
    DRUM_KEYS.forEach(function (k) { drums[k] = emptySteps(steps); });
    return {
      id: o.id || uid('pat'), name: name || 'Pattern 1', steps: steps,
      notes: [], drums: drums,
      instrument: o.instrument || 'synth', synthType: o.synthType || 'triangle',
      sampleAssetId: o.sampleAssetId || null,
      bpm: o.bpm || 120, timeSig: o.timeSig || [4, 4]
    };
  }
  function patternBeats(pattern) { return (pattern.steps || 16) / 4; }
  function findNote(pattern, id) { return pattern.notes.find(function (n) { return n.id === id; }) || null; }
  function addNote(pattern, data) {
    var note = {
      id: data.id || uid('note'),
      pitch: Math.max(0, Math.min(127, Math.round(Number(data.pitch) || 60))),
      start: Math.max(0, Number(data.start) || 0),
      duration: Math.max(0.0625, Number(data.duration) || 0.25),
      velocity: Math.max(0.05, Math.min(1, Number(data.velocity) || 0.8))
    };
    pattern.notes.push(note); return note;
  }
  function removeNote(pattern, id) {
    pattern.notes = pattern.notes.filter(function (n) { return n.id !== id; });
    return pattern;
  }
  function moveNote(pattern, id, pitch, start) {
    var n = findNote(pattern, id); if (!n) return null;
    if (pitch !== undefined && pitch !== null) n.pitch = Math.max(0, Math.min(127, Math.round(pitch)));
    if (start !== undefined && start !== null) n.start = Math.max(0, Number(start) || 0);
    return n;
  }
  function resizeNote(pattern, id, duration) {
    var n = findNote(pattern, id); if (!n) return null;
    n.duration = Math.max(0.0625, Number(duration) || 0.0625);
    return n;
  }
  function quantizeBeat(beat, grid) {
    var g = Number(grid) > 0 ? Number(grid) : 0.25;
    return Math.round((Number(beat) || 0) / g) * g;
  }
  function quantizePattern(pattern, grid) {
    var g = Number(grid) > 0 ? Number(grid) : 0.25;
    pattern.notes.forEach(function (n) {
      n.start = Math.max(0, quantizeBeat(n.start, g));
      n.duration = Math.max(g, quantizeBeat(n.duration, g));
    });
    pattern.quantizeGrid = g;
    return pattern;
  }
  /* Swing delays every odd subdivision by up to half a grid step. amount 0..1. */
  function swingBeat(beat, amount, grid) {
    var g = Number(grid) > 0 ? Number(grid) : 0.25;
    var a = Math.max(0, Math.min(1, Number(amount) || 0));
    var index = Math.floor(beat / g + 1e-9);
    var delay = (index % 2 === 1) ? a * g * 0.5 : 0;
    return beat + delay;
  }
  function toggleDrum(pattern, drum, index) {
    if (!pattern.drums[drum] || index < 0 || index >= pattern.steps) return false;
    pattern.drums[drum][index] = !pattern.drums[drum][index];
    return pattern.drums[drum][index];
  }
  function setDrum(pattern, drum, index, on) {
    if (!pattern.drums[drum]) pattern.drums[drum] = emptySteps(pattern.steps);
    if (index < 0 || index >= pattern.steps) return;
    pattern.drums[drum][index] = !!on;
  }
  function addPattern(project, pattern) {
    project.sequencer = project.sequencer || { patterns: [], arrangement: [] };
    project.sequencer.patterns.push(pattern);
    project.sequencer.arrangement = project.sequencer.arrangement || [];
    return pattern;
  }
  function removePattern(project, patternId) {
    if (!project.sequencer) return;
    project.sequencer.patterns = project.sequencer.patterns.filter(function (p) { return p.id !== patternId; });
    project.sequencer.arrangement = (project.sequencer.arrangement || []).filter(function (id) { return id !== patternId; });
  }
  function arrangementList(project) {
    project.sequencer = project.sequencer || { patterns: [], arrangement: [] };
    if (!Array.isArray(project.sequencer.arrangement)) project.sequencer.arrangement = [];
    return project.sequencer.arrangement;
  }
  function addToArrangement(project, patternId) {
    var list = arrangementList(project);
    if (!project.sequencer.patterns.some(function (p) { return p.id === patternId; })) return false;
    list.push(patternId); return true;
  }
  function removeFromArrangement(project, index) {
    var list = arrangementList(project);
    if (index < 0 || index >= list.length) return false;
    list.splice(index, 1); return true;
  }
  function midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }
  function pitchName(midi) { return PITCH_NAMES[((Math.round(midi) % 12) + 12) % 12] + (Math.floor(Math.round(midi) / 12) - 1); }

  function noiseBuffer(ctx, seconds) {
    var sr = ctx.sampleRate || 44100;
    var len = Math.max(1, Math.floor(sr * (seconds || 0.2)));
    var buf = ctx.createBuffer(1, len, sr);
    var d = buf.getChannelData(0);
    for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function scheduleNote(ctx, destination, pitch, velocity, startTime, durationSeconds, synthType, opts) {
    var o = opts || {};
    var osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = synthType || 'triangle';
    osc.frequency.value = midiToFreq(pitch);
    var v = Math.max(0.02, Math.min(1, velocity || 0.8)) * (o.gain !== undefined ? o.gain : 0.18);
    var t = Math.max(0, startTime), dur = Math.max(0.03, durationSeconds);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(v, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.03, dur * 0.95));
    osc.connect(g); g.connect(destination);
    osc.start(t); osc.stop(t + dur + 0.02);
    return { osc: osc, gain: g };
  }

  function scheduleDrum(ctx, destination, drum, startTime, opts) {
    var o = opts || {};
    var t = Math.max(0, startTime), amp = (o.gain !== undefined ? o.gain : 0.35);
    if (drum === 'kick') {
      var ko = ctx.createOscillator(), kg = ctx.createGain();
      ko.type = 'sine';
      ko.frequency.setValueAtTime(150, t);
      ko.frequency.exponentialRampToValueAtTime(45, t + 0.12);
      kg.gain.setValueAtTime(amp * 1.4, t);
      kg.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      ko.connect(kg); kg.connect(destination); ko.start(t); ko.stop(t + 0.3);
      return;
    }
    var dur = drum === 'hat' ? 0.06 : drum === 'clap' ? 0.18 : 0.16;
    var src = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    src.buffer = noiseBuffer(ctx, dur + 0.02);
    if (drum === 'hat') { f.type = 'highpass'; f.frequency.value = 7000; }
    else if (drum === 'clap') { f.type = 'bandpass'; f.frequency.value = 1200; f.Q.value = 1.2; }
    else { f.type = 'bandpass'; f.frequency.value = 1800; f.Q.value = 0.7; }
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f); f.connect(g); g.connect(destination);
    src.start(t); src.stop(t + dur + 0.01);
    if (drum === 'snare') {
      var so = ctx.createOscillator(), sg = ctx.createGain();
      so.type = 'triangle'; so.frequency.value = 185;
      sg.gain.setValueAtTime(amp * 0.6, t);
      sg.gain.exponentialRampToValueAtTime(0.0001, t + 0.09);
      so.connect(sg); sg.connect(destination); so.start(t); so.stop(t + 0.1);
    }
  }

  /* Schedule one pattern. opts: {startTime, bpm, swing (0..1), grid (beats), assets, gain, repeat, onEnded} */
  function schedulePattern(ctx, pattern, destination, opts) {
    var o = opts || {};
    var bpm = Number(o.bpm) || pattern.bpm || 120;
    var beatSec = 60 / bpm;
    var start = (o.startTime || 0) + 0.05;
    var swing = o.swing || 0;
    var grid = o.grid || 0.25;
    var repeats = Math.max(1, Number(o.repeat) || 1);
    var totalBeats = patternBeats(pattern) * repeats;
    var nodes = [];
    var samplerBuffer = null;
    if (pattern.instrument === 'sampler' && pattern.sampleAssetId && o.assets && o.assets[pattern.sampleAssetId]) {
      try { samplerBuffer = W.makeAudioBuffer(ctx, o.assets[pattern.sampleAssetId]); } catch (e) { samplerBuffer = null; }
    }
    for (var r = 0; r < repeats; r++) {
      var baseBeat = r * patternBeats(pattern);
      pattern.notes.forEach(function (n) {
        var b = swingBeat(baseBeat + n.start, swing, grid);
        var when = start + b * beatSec;
        var dur = n.duration * beatSec;
        if (samplerBuffer) {
          var src = ctx.createBufferSource(), g = ctx.createGain();
          src.buffer = samplerBuffer;
          src.playbackRate.value = Math.pow(2, (n.pitch - 60) / 12);
          g.gain.value = Math.max(0.05, Math.min(1, n.velocity || 0.8)) * (o.gain !== undefined ? o.gain : 0.8);
          src.connect(g); g.connect(destination);
          src.start(when);
          nodes.push(src);
        } else {
          var hit = scheduleNote(ctx, destination, n.pitch, n.velocity, when, dur, pattern.synthType || (pattern.instrument === 'drums' ? 'square' : 'triangle'), o);
          if (hit) nodes.push(hit.osc);
        }
      });
      DRUM_KEYS.forEach(function (key) {
        var steps = pattern.drums[key] || [];
        for (var i = 0; i < steps.length; i++) {
          if (!steps[i]) continue;
          var beat = swingBeat(baseBeat + i / 4, swing, grid);
          scheduleDrum(ctx, destination, key, start + beat * beatSec, o);
        }
      });
    }
    var stop = function () {
      nodes.forEach(function (n) { try { n.stop(); } catch (e) { /* already stopped */ } try { n.disconnect(); } catch (e) { /* ignore */ } });
    };
    return { stop: stop, duration: totalBeats * beatSec };
  }

  function scheduleArrangement(ctx, project, destination, opts) {
    var o = opts || {};
    var seqObj = project.sequencer || { patterns: [], arrangement: [] };
    var list = Array.isArray(seqObj.arrangement) && seqObj.arrangement.length ? seqObj.arrangement : seqObj.patterns.map(function (p) { return p.id; });
    var when = (o.startTime || 0) + 0.05, handles = [];
    var bpm = Number(o.bpm) || project.bpm || 120;
    list.forEach(function (pid) {
      var pat = seqObj.patterns.find(function (p) { return p.id === pid; });
      if (!pat) return;
      var h = schedulePattern(ctx, pat, destination, Object.assign({}, o, { startTime: when, bpm: bpm }));
      handles.push(h);
      when += h.duration + 0.02;
    });
    return {
      stop: function () { handles.forEach(function (h) { h.stop(); }); },
      duration: when - (o.startTime || 0)
    };
  }

  async function renderPatternOffline(pattern, options) {
    var o = options || {};
    var sr = Number(o.sampleRate) || 44100;
    var Offline = o.OfflineAudioContext || (typeof OfflineAudioContext !== 'undefined' ? OfflineAudioContext : null);
    if (!Offline) throw new Error('OFFLINE_AUDIO_UNSUPPORTED');
    var bpm = Number(o.bpm) || pattern.bpm || 120;
    var beats = patternBeats(pattern);
    var duration = beats * 60 / bpm + 0.6;
    var off = new Offline(2, Math.ceil(duration * sr), sr);
    schedulePattern(off, pattern, off.destination, { bpm: bpm, swing: o.swing || 0, grid: o.grid || 0.25, assets: o.assets, gain: o.gain });
    var rendered = await off.startRendering();
    return { buffer: rendered, wav: W.encodeWav(rendered, Number(o.bitDepth) || 16), bitDepth: Number(o.bitDepth) || 16 };
  }

  return {
    DRUM_KEYS: DRUM_KEYS, PITCH_NAMES: PITCH_NAMES,
    createPattern: createPattern, patternBeats: patternBeats, findNote: findNote, addNote: addNote,
    removeNote: removeNote, moveNote: moveNote, resizeNote: resizeNote,
    quantizeBeat: quantizeBeat, quantizePattern: quantizePattern, swingBeat: swingBeat,
    toggleDrum: toggleDrum, setDrum: setDrum, addPattern: addPattern, removePattern: removePattern,
    addToArrangement: addToArrangement, removeFromArrangement: removeFromArrangement, arrangementList: arrangementList,
    midiToFreq: midiToFreq, pitchName: pitchName,
    schedulePattern: schedulePattern, scheduleArrangement: scheduleArrangement, renderPatternOffline: renderPatternOffline
  };
});
