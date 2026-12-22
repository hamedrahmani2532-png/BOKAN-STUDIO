/* BOKAN STUDIO PRO — Studio Pro page wiring: timeline, mixer, composer, analysis, recording and projects. */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) { module.exports = factory(root); return; }
  if (!root) return;
  root.BokanPro = root.BokanPro || {};
  root.BokanPro.workspace = factory(root);
})(typeof window !== 'undefined' ? window : null, function (root) {
  'use strict';
  var M = root.BokanPro, Q = root.BokanPro, $ = function (id) { return document.getElementById(id); };
  var ROW = 78, RULER = 24, EDGE = 6, PITCH_LOW = 48, PITCH_HIGH = 71, KEY_H = 14, PPB = 120, ROWS = PITCH_HIGH - PITCH_LOW + 1;
  var PRESET_LABELS = { flat: 'بدون تغییر', vocal: 'آواز', drum: 'درام', warm: 'گرم', bright: 'روشن', space: 'فضایی', synth: 'سینتس' };
  var DRUM_LABELS = { kick: 'Kick', snare: 'Snare', hat: 'Hat', clap: 'Clap' };
  var FX_LABELS = { distortion: 'دیستورشن', chorus: 'کورس', flanger: 'فلنجر', delay: 'دیلِی', reverb: 'ریورب' };
  var s = {
    project: null, runtime: {}, buffers: {}, store: null, history: null, autosave: null,
    selectedTrackId: null, selectedClipId: null, selectedNoteId: null, currentPatternId: null,
    pxPerSec: 60, playhead: 0, playing: false, ctx: null, graph: null, playHandle: null,
    playStartCtx: 0, playStartPos: 0, raf: 0, seqHandle: null, seqTimer: null,
    rec: null, recording: false, monitorOn: false, tab: 'timeline',
    drag: null, noteDrag: null, headSnap: null, timelineGeom: null, pianoGeom: null,
    lastAnalysis: null, initialized: false, pendingTrackId: null
  };

  function touch() { s.project.updatedAt = new Date().toISOString(); }
  function snapshot() { return JSON.parse(JSON.stringify(s.project)); }
  function findTrack(id) { return s.project.tracks.find(function (t) { return t.id === id; }) || null; }
  function findClip(id) { return s.project.clips.find(function (c) { return c.id === id; }) || null; }
  function totalDuration() { return M.totalDuration(s.project); }
  function fmtTime(t) {
    t = Math.max(0, Number(t) || 0);
    var m = Math.floor(t / 60), sec = t - m * 60;
    return String(m).padStart(2, '0') + ':' + sec.toFixed(1).padStart(4, '0');
  }
  function status(text) { var el = $('proStatus'); if (el) el.textContent = text; }
  function make(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }
  function option(value, label) { var o = document.createElement('option'); o.value = value; o.textContent = label; return o; }
  function getCtx() {
    if (!s.ctx) {
      var AC = root.AudioContext || root.webkitAudioContext;
      if (!AC) throw new Error('Web Audio در این مرورگر پشتیبانی نمی‌شود.');
      s.ctx = new AC();
    }
    return s.ctx;
  }
  function ensureBuffer(assetId) {
    if (s.buffers[assetId]) return s.buffers[assetId];
    var asset = s.runtime[assetId];
    if (!asset || !asset.channels) return null;
    try { s.buffers[assetId] = M.makeAudioBuffer(getCtx(), asset); } catch (e) { return null; }
    return s.buffers[assetId];
  }

  /* ---------- history / save ---------- */
  function updateUndo() {
    var u = $('proUndoBtn'), r = $('proRedoBtn');
    if (u) u.disabled = !s.history.canUndo();
    if (r) r.disabled = !s.history.canRedo();
  }
  function autosaveNow() {
    if (!s.autosave) return;
    s.autosave.cancel();
    s.store.saveProject(s.project, s.runtime).then(function (res) {
      if (res && res.persistedAssets === false) status('ذخیره خودکار (فقط متادیتا)');
      else status('ذخیره خودکار شد');
    }).catch(function () { status('خطا در ذخیره خودکار'); });
  }
  function scheduleAutosave() { if (s.autosave) s.autosave(); }
  async function saveProject(manual) {
    status('در حال ذخیره...');
    try {
      var res = await s.store.saveProject(s.project, s.runtime);
      if (manual) await s.store.saveVersion(s.project, 'دستی');
      status(res && res.persistedAssets === false ? 'ذخیره شد (فقط متادیتا؛ IndexedDB در دسترس نیست)' : 'پروژه ذخیره شد');
      refreshProjects();
    } catch (e) {
      status('ذخیره ناموفق');
      alert('ذخیره‌سازی ممکن نشد. حافظه مرورگر پر یا غیرفعال است.');
    }
  }
  function mutate(label, fn) {
    var snap = snapshot();
    fn();
    touch();
    s.history.record(snap);
    updateUndo();
    scheduleAutosave();
    if (label) status(label);
    renderAll();
  }
  function applyLoadedProject(project, runtime, label, keepHistory) {
    stopTransport(); stopSeq();
    s.project = M.normalizeProject(project);
    s.runtime = runtime || {};
    s.buffers = {};
    s.graph = null;
    s.selectedClipId = null;
    s.selectedNoteId = null;
    s.selectedTrackId = s.project.tracks[0] ? s.project.tracks[0].id : null;
    s.currentPatternId = null;
    s.playhead = Number(s.project.playhead) || 0;
    if (!keepHistory) s.history.clear();
    var nameEl = $('proName'); if (nameEl) nameEl.value = s.project.name;
    renderAll();
    updateTimeLabel();
    if (label) status(label);
  }
  function undo() {
    var prev = s.history.undo(snapshot());
    if (!prev) return;
    applyLoadedProject(prev, s.runtime, 'واگرد انجام شد', true);
    updateUndo();
  }
  function redo() {
    var next = s.history.redo(snapshot());
    if (!next) return;
    applyLoadedProject(next, s.runtime, 'ازنو انجام شد', true);
    updateUndo();
  }
  function newProject() {
    stopTransport(); stopSeq();
    var p = M.createProject('پروژه بدون نام');
    M.addTrack(p, 'آهنگ 1');
    s.runtime = {}; s.buffers = {}; s.graph = null;
    s.history.clear(); s.selectedClipId = null; s.selectedNoteId = null; s.currentPatternId = null;
    s.playhead = 0;
    s.project = p;
    s.selectedTrackId = p.tracks[0].id;
    $('proName').value = p.name;
    renderAll(); updateTimeLabel(); status('پروژه جدید آماده است');
  }

  /* ---------- transport ---------- */
  function updateTimeLabel() { var el = $('proTime'); if (el) el.textContent = fmtTime(s.playhead); }
  function stopSeq() {
    if (s.seqHandle) { try { s.seqHandle.stop(); } catch (e) { /* ignore */ } s.seqHandle = null; }
    if (s.seqTimer) { clearTimeout(s.seqTimer); s.seqTimer = null; }
  }
  function stopTransport() {
    if (s.playHandle) { try { s.playHandle.stop(); } catch (e) { /* ignore */ } s.playHandle = null; }
    s.playing = false;
    cancelAnimationFrame(s.raf); s.raf = 0;
    var btn = $('proPlayBtn'); if (btn) btn.textContent = '▶';
  }
  function pauseTransport() {
    if (!s.playing) return;
    var ctx = s.ctx;
    s.playhead = Math.min(totalDuration(), s.playStartPos + (ctx ? ctx.currentTime - s.playStartCtx : 0));
    stopTransport();
    updateTimeLabel(); drawTimeline(); status('متوقف');
  }
  function stopButton() {
    stopTransport();
    s.playhead = 0;
    updateTimeLabel(); drawTimeline(); status('آماده');
  }
  function finishPlayback() {
    stopTransport();
    s.playhead = totalDuration();
    updateTimeLabel(); drawTimeline(); status('پخش تمام شد');
  }
  async function togglePlay() {
    if (s.playing) { pauseTransport(); return; }
    if (!s.project.clips.length) { status('ابتدا یک فایل صوتی به یک آهنگ اضافه کن.'); return; }
    try {
      stopSeq();
      var ctx = getCtx(); await ctx.resume();
      var total = totalDuration();
      if (total <= 0) { status('کلیپی برای پخش نیست.'); return; }
      if (s.playhead >= total - 0.01) s.playhead = 0;
      if (s.graph) { try { s.graph.disconnect(); } catch (e) { /* ignore */ } s.graph = null; }
      s.graph = await M.buildMixerGraph(ctx, s.project, { workletUrl: 'pro/gate-worklet.js' });
      var plan = M.planPlayback(s.project, { start: s.playhead, end: total });
      if (!plan.length) { status('کلیپ شنیدنی نیست؛ Mute/Solo را بررسی کن.'); return; }
      s.playHandle = M.schedulePlayback(ctx, s.graph, plan, ensureBuffer, 0);
      s.playStartCtx = ctx.currentTime; s.playStartPos = s.playhead; s.playing = true;
      $('proPlayBtn').textContent = 'Ⅱ';
      status('در حال پخش');
      var end = 0; plan.forEach(function (e) { end = Math.max(end, e.when + e.duration); });
      cancelAnimationFrame(s.raf);
      function tick() {
        if (!s.playing) return;
        var pos = s.playStartPos + (ctx.currentTime - s.playStartCtx);
        s.playhead = Math.min(total, Math.max(0, pos));
        updateTimeLabel(); drawTimeline(); liveMeterTick();
        if (pos >= end) { finishPlayback(); return; }
        s.raf = requestAnimationFrame(tick);
      }
      s.raf = requestAnimationFrame(tick);
    } catch (e) { status('پخش ممکن نشد'); alert(e.message || String(e)); }
  }

  /* ---------- audio files & recording ---------- */
  function audioBufferToChannels(audioBuffer) {
    var ch = [];
    for (var c = 0; c < audioBuffer.numberOfChannels; c++) ch.push(new Float32Array(audioBuffer.getChannelData(c)));
    return ch;
  }
  async function handleAudioFile(file, trackId) {
    if (!file) return;
    try {
      status('در حال خواندن فایل صوتی...');
      var ctx = getCtx();
      var ab = await file.arrayBuffer();
      var decoded;
      try { decoded = await ctx.decodeAudioData(ab.slice(0)); }
      catch (e) { alert('خواندن این فایل صوتی ممکن نشد. فایل WAV یا MP3 دیگری امتحان کن.'); status('خواندن فایل ناموفق'); return; }
      var track = findTrack(trackId) || s.project.tracks[0];
      if (!track) { alert('ابتدا یک آهنگ اضافه کن.'); return; }
      var assetId = M.uid('asset');
      var channels = audioBufferToChannels(decoded);
      var asset = { id: assetId, name: file.name || 'Audio', sampleRate: decoded.sampleRate, duration: decoded.duration, channels: channels };
      var snap = snapshot();
      s.runtime[assetId] = asset; s.buffers[assetId] = decoded;
      s.project.assets.push({ id: assetId, name: asset.name, sampleRate: asset.sampleRate, duration: asset.duration, channels: channels.length });
      var clip = M.addClip(s.project, { trackId: track.id, assetId: assetId, name: asset.name, start: s.playhead, duration: asset.duration });
      s.selectedTrackId = track.id;
      s.selectedClipId = clip ? clip.id : null;
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave();
      status('فایل صوتی اضافه شد'); renderAll();
    } catch (e) { alert('خواندن فایل ممکن نشد: ' + (e.message || e)); status('خطا'); }
  }
  async function toggleRecord() {
    if (s.recording && s.rec) {
      var ctrl = s.rec;
      try {
        var res = await ctrl.stop();
        s.rec = null; s.recording = false; s.monitorOn = false;
        $('proRecBtn').classList.remove('recording'); $('proRecBtn').textContent = '● ضبط';
        $('proMonitorBtn').disabled = true; $('proMonitorBtn').classList.remove('on');
        await finishRecording(res.arrayBuffer);
      } catch (e) { alert(e.message || String(e)); status('ضبط ناموفق'); s.rec = null; s.recording = false; $('proRecBtn').classList.remove('recording'); $('proRecBtn').textContent = '● ضبط'; $('proMonitorBtn').disabled = true; }
      return;
    }
    var armed = s.project.tracks.find(function (t) { return t.armed; });
    if (!armed) { alert('ابتدا یک آهنگ را مسلح (Arm) کن.'); return; }
    try {
      status('در حال آماده‌سازی میکروفون...');
      var controller = await M.startMic({ monitorGain: 0.25 });
      s.rec = controller; s.recording = true; s.monitorOn = false;
      $('proRecBtn').classList.add('recording'); $('proRecBtn').textContent = '■ پایان ضبط';
      $('proMonitorBtn').disabled = false; $('proMonitorBtn').classList.remove('on');
      status('ضبط شد؛ برای پایان دکمه ضبط را بزن');
    } catch (e) { alert(e.message || String(e)); status('ضبط شروع نشد'); }
  }
  function toggleMonitor() {
    if (!s.rec) return;
    s.monitorOn = !s.monitorOn;
    try { s.rec.setMonitor(s.monitorOn); } catch (e) { /* ignore */ }
    $('proMonitorBtn').classList.toggle('on', s.monitorOn);
  }
  async function finishRecording(arrayBuffer) {
    try {
      status('در حال پردازش ضبط...');
      var ctx = getCtx();
      var decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
      var channels = audioBufferToChannels(decoded);
      var sr = decoded.sampleRate;
      if ($('proNoiseReduction') && $('proNoiseReduction').checked) channels = M.processVocal(channels, sr, {});
      var duration = channels[0].length / sr;
      var armed = s.project.tracks.find(function (t) { return t.armed; }) || s.project.tracks[0];
      if (!armed) { alert('آهنگی برای قرار دادن ضبط وجود ندارد.'); return; }
      var assetId = M.uid('asset');
      var name = 'Recording ' + new Date().toLocaleTimeString('fa-IR');
      var asset = { id: assetId, name: name, sampleRate: sr, duration: duration, channels: channels };
      var snap = snapshot();
      s.runtime[assetId] = asset; delete s.buffers[assetId];
      s.project.assets.push({ id: assetId, name: name, sampleRate: sr, duration: duration, channels: channels.length });
      var clip = M.addClip(s.project, { trackId: armed.id, assetId: assetId, name: name, start: s.playhead, duration: duration });
      s.selectedTrackId = armed.id; s.selectedClipId = clip ? clip.id : null;
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave();
      status('ضبط به آهنگ اضافه شد'); renderAll();
    } catch (e) { alert('پردازش ضبط ممکن نشد: ' + (e.message || e)); status('خطا در پردازش ضبط'); }
  }

  /* ---------- timeline rendering & editing ---------- */
  function ensurePatterns() {
    var seq = s.project.sequencer || (s.project.sequencer = { patterns: [], arrangement: [] });
    if (!Array.isArray(seq.patterns)) seq.patterns = [];
    if (!Array.isArray(seq.arrangement)) seq.arrangement = [];
    if (!seq.patterns.length) seq.patterns.push(M.createPattern('الگو 1'));
    var pat = seq.patterns.find(function (p) { return p.id === s.currentPatternId; });
    if (!pat) { pat = seq.patterns[0]; s.currentPatternId = pat.id; }
    return pat;
  }
  function currentPattern() { return ensurePatterns(); }

  function renderProjectHeader() {
    var nameEl = $('proName'); if (nameEl && document.activeElement !== nameEl) nameEl.value = s.project.name;
    var bpm = $('proBpm'); if (bpm) bpm.value = s.project.bpm;
    var ts = $('proTimeSig'); if (ts) ts.value = (s.project.timeSig || [4, 4]).join('/');
    updateTimeLabel();
  }
  function renderTimeline() {
    var heads = $('proTrackHeads');
    if (!heads) return;
    heads.innerHTML = '';
    heads.appendChild(make('div', 'pro-ruler-spacer'));
    s.project.tracks.forEach(function (track) {
      var head = make('div', 'pro-track-head' + (track.id === s.selectedTrackId ? ' selected' : ''));
      head.dataset.trackId = track.id;
      var top = make('div', 'pro-th-top');
      var name = document.createElement('input');
      name.className = 'pro-th-name'; name.maxLength = 40; name.value = track.name; name.title = 'نام آهنگ';
      top.appendChild(name);
      var btns = make('div', 'pro-th-btns');
      [['arm', '●', 'مسلح برای ضبط'], ['mute', 'M', 'Mute'], ['solo', 'S', 'Solo'], ['add', '＋ صدا', 'افزودن فایل صوتی'], ['del', '×', 'حذف آهنگ']].forEach(function (def) {
        var b = document.createElement('button');
        b.type = 'button'; b.dataset.act = def[0]; b.textContent = def[1]; b.title = def[2];
        if (def[0] === 'arm') b.classList.toggle('on', !!track.armed);
        if (def[0] === 'mute') b.classList.toggle('on', !!track.mute);
        if (def[0] === 'solo') b.classList.toggle('on', !!track.solo);
        btns.appendChild(b);
      });
      top.appendChild(btns);
      var mix = make('div', 'pro-th-mix');
      var vol = document.createElement('input'); vol.type = 'range'; vol.min = '0'; vol.max = '2'; vol.step = '0.01'; vol.value = track.volume; vol.dataset.act = 'volume'; vol.title = 'بلندی ' + Math.round(track.volume * 100) + '%';
      var pan = document.createElement('input'); pan.type = 'range'; pan.min = '-1'; pan.max = '1'; pan.step = '0.05'; pan.value = track.pan; pan.dataset.act = 'pan'; pan.title = 'پن ' + Math.round(track.pan * 100);
      mix.appendChild(vol); mix.appendChild(pan);
      head.appendChild(top); head.appendChild(btns); head.appendChild(mix);
      heads.appendChild(head);
    });
    var exp = $('proExportTrack'); var prev = exp ? exp.value : '';
    if (exp) {
      exp.innerHTML = ''; exp.appendChild(option('', 'همه آهنگ‌ها'));
      s.project.tracks.forEach(function (t) { exp.appendChild(option(t.id, t.name)); });
      exp.value = s.project.tracks.some(function (t) { return t.id === prev; }) ? prev : '';
    }
    renderAnalysisClipOptions();
    updateSelectionInfo(); updateUndo(); drawTimeline();
  }
  function updateSelectionInfo() {
    var el = $('proSelectionInfo'); if (!el) return;
    var c = findClip(s.selectedClipId);
    if (!c) { el.textContent = 'کلیپی انتخاب نشده'; return; }
    var t = findTrack(c.trackId);
    el.textContent = 'کلیپ: ' + c.name + ' · آهنگ: ' + (t ? t.name : '?') + ' · شروع ' + c.start.toFixed(2) + ' ثانیه · طول ' + c.duration.toFixed(2) + ' ثانیه';
  }
  function setupCanvas(canvas, cssW, cssH) {
    var dpr = Math.min(root.devicePixelRatio || 1, 2);
    canvas.width = Math.max(1, Math.round(cssW * dpr));
    canvas.height = Math.max(1, Math.round(cssH * dpr));
    canvas.style.width = cssW + 'px'; canvas.style.height = cssH + 'px';
    var c = canvas.getContext('2d');
    if (c && c.setTransform) c.setTransform(dpr, 0, 0, dpr, 0, 0);
    return c;
  }
  function drawTimeline() {
    var canvas = $('proTimelineCanvas'); if (!canvas) return;
    var total = Math.max(totalDuration(), 8);
    var w = Math.max(620, Math.ceil((total + 2) * s.pxPerSec));
    var h = RULER + Math.max(1, s.project.tracks.length) * ROW;
    var c = setupCanvas(canvas, w, h);
    if (!c) return;
    s.timelineGeom = { w: w, h: h };
    c.fillStyle = '#080d16'; c.fillRect(0, 0, w, h);
    c.fillStyle = '#0d1524'; c.fillRect(0, 0, w, RULER);
    c.fillStyle = '#93a3ba'; c.font = '10px sans-serif'; c.textAlign = 'left';
    var step = s.pxPerSec < 40 ? 2 : s.pxPerSec < 90 ? 1 : 0.5;
    for (var t = 0; t * s.pxPerSec < w; t += step) {
      var x = Math.round(t * s.pxPerSec) + 0.5;
      c.strokeStyle = '#1f2a3d'; c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke();
      c.fillStyle = '#8fa3bd'; c.fillText(t.toFixed(step < 1 ? 1 : 0) + 's', x + 3, 15);
    }
    if (!s.project.tracks.length) {
      c.fillStyle = '#93a3ba'; c.font = '13px sans-serif'; c.textAlign = 'center';
      c.fillText('آهنگی وجود ندارد. دکمه «آهنگ جدید» را بزن.', w / 2, h / 2);
      c.textAlign = 'left';
    }
    s.project.tracks.forEach(function (track, i) {
      var y = RULER + i * ROW;
      c.fillStyle = i % 2 ? 'rgba(255,255,255,.018)' : 'rgba(255,255,255,.008)'; c.fillRect(0, y, w, ROW);
      c.fillStyle = 'rgba(255,255,255,.07)'; c.fillRect(0, y + ROW - 1, w, 1);
      var clips = s.project.clips.filter(function (cl) { return cl.trackId === track.id; });
      clips.forEach(function (clip) {
        var cx = clip.start * s.pxPerSec, cw = Math.max(3, clip.duration * s.pxPerSec);
        var cy = y + 5, ch = ROW - 12;
        var sel = clip.id === s.selectedClipId;
        c.fillStyle = sel ? 'rgba(143,211,255,.26)' : 'rgba(143,211,255,.10)'; c.fillRect(cx, cy, cw, ch);
        c.strokeStyle = sel ? '#e6f7ff' : 'rgba(143,211,255,.45)'; c.lineWidth = sel ? 2 : 1;
        c.strokeRect(cx + 0.5, cy + 0.5, Math.max(1, cw - 1), ch - 1);
        var asset = s.runtime[clip.assetId];
        if (asset && asset.channels && asset.channels[0]) {
          var data = asset.channels[0], sr = asset.sampleRate || 44100;
          var startIdx = Math.floor(clip.offset * sr), count = Math.floor(clip.duration * sr);
          var cols = Math.max(1, Math.min(Math.floor(cw) - 2, 900));
          var stepSamp = Math.max(1, count / cols), mid = cy + ch / 2, amp = ch * 0.34;
          c.strokeStyle = track.mute ? '#46566c' : '#8fd3ff'; c.lineWidth = 1;
          c.beginPath();
          for (var col = 0; col < cols; col++) {
            var a = startIdx + Math.floor(col * stepSamp), b = Math.min(data.length, a + Math.max(1, Math.floor(stepSamp)));
            var q = Math.max(1, Math.floor((b - a) / 24));
            var mn = 0, mx = 0;
            for (var k = a; k < b; k += q) { var v = data[k] || 0; if (v < mn) mn = v; if (v > mx) mx = v; }
            var px = cx + 1 + col;
            c.moveTo(px, mid - mx * amp); c.lineTo(px, mid - mn * amp + 0.6);
          }
          c.stroke();
        } else {
          c.fillStyle = track.mute ? '#56657a' : '#a9c5df'; c.font = '10px sans-serif';
          c.fillText('فایل صوتی در حافظه نیست', cx + 6, cy + ch / 2 + 3);
        }
        c.fillStyle = '#eef6ff'; c.font = '10px sans-serif';
        c.fillText(clip.name.length > 28 ? clip.name.slice(0, 27) + '…' : clip.name, cx + 5, cy + 13);
      });
    });
    var phx = s.playhead * s.pxPerSec;
    c.fillStyle = '#ffd166'; c.fillRect(phx - 1, 0, 2, h);
    c.beginPath(); c.moveTo(phx - 5, 0); c.lineTo(phx + 5, 0); c.lineTo(phx, 7); c.closePath(); c.fill();
  }
  function canvasPoint(e, canvas, geom) {
    var r = canvas.getBoundingClientRect();
    var sx = geom.w / (r.width || geom.w), sy = geom.h / (r.height || geom.h);
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  }
  function hitTimeline(x, y) {
    if (y < RULER) return { ruler: true };
    var idx = Math.floor((y - RULER) / ROW);
    var track = s.project.tracks[idx];
    if (!track) return null;
    var time = x / s.pxPerSec;
    for (var i = s.project.clips.length - 1; i >= 0; i--) {
      var c = s.project.clips[i];
      if (c.trackId !== track.id) continue;
      if (time >= c.start && time <= c.start + c.duration) {
        var leftPx = (time - c.start) * s.pxPerSec, rightPx = (c.start + c.duration - time) * s.pxPerSec;
        return { track: track, clip: c, edge: leftPx <= EDGE ? 'start' : rightPx <= EDGE ? 'end' : 'move' };
      }
    }
    return { track: track };
  }
  function onTimelineDown(e) {
    var canvas = $('proTimelineCanvas'); if (!canvas || !s.timelineGeom) return;
    e.preventDefault();
    var p = canvasPoint(e, canvas, s.timelineGeom);
    var hit = hitTimeline(p.x, p.y);
    if (!hit) return;
    if (hit.clip) {
      s.selectedClipId = hit.clip.id; s.selectedTrackId = hit.track.id; s.selectedNoteId = null;
      s.drag = { clipId: hit.clip.id, edge: hit.edge, startX: p.x, startY: p.y, moved: false, snap: snapshot(),
        orig: { start: hit.clip.start, offset: hit.clip.offset, duration: hit.clip.duration } };
      updateSelectionInfo(); markSelectedTrackHeads(); drawTimeline(); renderMixerViewOnly();
    } else if (hit.track) {
      s.selectedTrackId = hit.track.id; s.selectedClipId = null;
      s.playhead = Math.max(0, p.x / s.pxPerSec);
      updateTimeLabel(); updateSelectionInfo(); markSelectedTrackHeads(); drawTimeline(); renderMixerViewOnly();
    } else if (hit.ruler) {
      s.playhead = Math.max(0, p.x / s.pxPerSec);
      updateTimeLabel(); drawTimeline();
    }
  }
  function onWindowPointerMove(e) {
    if (s.drag) {
      var canvas = $('proTimelineCanvas'); if (!canvas || !s.timelineGeom) return;
      var clip = findClip(s.drag.clipId); if (!clip) return;
      var p = canvasPoint(e, canvas, s.timelineGeom);
      var dx = (p.x - s.drag.startX) / s.pxPerSec;
      if (s.drag.edge === 'move') {
        var row = Math.floor((p.y - RULER) / ROW);
        var target = s.project.tracks[Math.max(0, Math.min(s.project.tracks.length - 1, row))];
        M.moveClip(s.project, clip.id, s.drag.orig.start + dx, target ? target.id : clip.trackId);
      } else if (s.drag.edge === 'start') {
        M.trimClip(s.project, clip.id, 'start', s.drag.orig.start + dx);
      } else {
        M.trimClip(s.project, clip.id, 'end', s.drag.orig.start + s.drag.orig.duration + dx);
      }
      s.drag.moved = true;
      drawTimeline(); updateSelectionInfo();
    }
    if (s.noteDrag) {
      var canvas2 = $('proPianoCanvas'); if (!canvas2 || !s.pianoGeom) return;
      var pat = currentPattern(); var note = Q.findNote(pat, s.noteDrag.id); if (!note) return;
      var pt = canvasPoint(e, canvas2, s.pianoGeom);
      var grid = Number($('proGrid').value) || 0.25;
      var dxBeats = (pt.x - s.noteDrag.startX) / PPB;
      var dRow = Math.floor((pt.y - s.noteDrag.startY) / KEY_H);
      var ns = Math.max(0, Q.quantizeBeat(s.noteDrag.origStart + dxBeats, grid));
      var np = Math.max(PITCH_LOW, Math.min(PITCH_HIGH, s.noteDrag.origPitch - dRow));
      if (ns !== note.start || np !== note.pitch) { Q.moveNote(pat, note.id, np, ns); s.noteDrag.moved = true; drawPiano(); }
    }
  }
  function onWindowPointerUp() {
    if (s.drag) {
      if (s.drag.moved) {
        touch(); s.history.record(s.drag.snap); updateUndo(); scheduleAutosave(); status('کلیپ ویرایش شد');
        var keepTrack = s.selectedTrackId;
        renderTimeline(); renderMixerViewOnly(); s.selectedTrackId = keepTrack;
      }
      s.drag = null;
    }
    if (s.noteDrag) {
      if (s.noteDrag.moved) {
        touch(); s.history.record(s.noteDrag.snap); updateUndo(); scheduleAutosave(); status('نت جابه‌جا شد');
      }
      s.noteDrag = null;
    }
  }
  function markSelectedTrackHeads() {
    var heads = document.querySelectorAll('.pro-track-head');
    for (var i = 0; i < heads.length; i++) heads[i].classList.toggle('selected', heads[i].dataset.trackId === s.selectedTrackId);
  }
  function splitSelectedClip() {
    if (!s.selectedClipId) { status('ابتدا یک کلیپ را انتخاب کن.'); return; }
    var c = findClip(s.selectedClipId); if (!c) return;
    if (!(s.playhead > c.start + 0.01 && s.playhead < c.start + c.duration - 0.01)) { status('مکان پخش باید داخل کلیپ انتخاب‌شده باشد.'); return; }
    mutate('کلیپ برش خورد', function () {
      var right = M.splitClip(s.project, c.id, s.playhead);
      if (right) s.selectedClipId = right.id;
    });
  }
  function duplicateSelectedClip() {
    if (!s.selectedClipId) { status('ابتدا یک کلیپ را انتخاب کن.'); return; }
    var c = findClip(s.selectedClipId); if (!c) return;
    mutate('کلیپ تکرار شد', function () {
      var copy = M.duplicateClip(s.project, c.id, { start: c.start + c.duration });
      if (copy) s.selectedClipId = copy.id;
    });
  }
  function deleteSelectedClip() {
    if (!s.selectedClipId) { status('ابتدا یک کلیپ را انتخاب کن.'); return; }
    mutate('کلیپ حذف شد', function () { M.removeClip(s.project, s.selectedClipId); s.selectedClipId = null; });
  }
  function addTrack() {
    mutate('آهنگ اضافه شد', function () {
      var t = M.addTrack(s.project, 'آهنگ ' + (s.project.tracks.length + 1));
      s.selectedTrackId = t.id;
    });
  }

  /* ---------- mixer ---------- */
  function updateGraphTrack(track) { if (s.graph && s.ctx) { try { s.graph.updateTrack(track.id, track); } catch (e) { /* ignore */ } } }
  function updateGraphMaster() { if (s.graph && s.ctx) { try { s.graph.updateMaster(s.project.mixer.master); } catch (e) { /* ignore */ } } }
  function updateGraphBus(id) { if (s.graph && s.ctx) { try { s.graph.updateBus(id, s.project.mixer.buses[id]); } catch (e) { /* ignore */ } } }
  function ctlRange(parent, label, value, min, max, step, fmt, apply) {
    var wrap = make('label', 'pro-mix-ctl');
    var head = make('span', 'pro-ctl-head');
    head.appendChild(make('span', null, label));
    var out = make('output', null, fmt(Number(value)));
    head.appendChild(out);
    var inp = document.createElement('input');
    inp.type = 'range'; inp.min = min; inp.max = max; inp.step = step; inp.value = value;
    var snap = null;
    inp.addEventListener('input', function () {
      if (!snap) snap = snapshot();
      var v = Number(inp.value); out.textContent = fmt(v); apply(v); touch(); scheduleAutosave();
    });
    inp.addEventListener('change', function () {
      if (snap) { s.history.record(snap); snap = null; updateUndo(); scheduleAutosave(); }
    });
    wrap.appendChild(head); wrap.appendChild(inp); parent.appendChild(wrap);
    return inp;
  }
  function ctlCheck(parent, label, checked, apply) {
    var wrap = make('label', 'pro-check');
    var inp = document.createElement('input'); inp.type = 'checkbox'; inp.checked = !!checked;
    inp.addEventListener('change', function () {
      var snap = snapshot();
      apply(inp.checked); touch(); s.history.record(snap); updateUndo(); scheduleAutosave();
    });
    wrap.appendChild(inp); wrap.appendChild(make('span', null, label)); parent.appendChild(wrap);
    return inp;
  }
  function ctlSelect(parent, label, options, value, apply) {
    var wrap = make('label', 'pro-mix-ctl');
    wrap.appendChild(make('span', null, label));
    var sel = document.createElement('select');
    options.forEach(function (o) { sel.appendChild(option(o[0], o[1])); });
    sel.value = value;
    sel.addEventListener('change', function () {
      var snap = snapshot();
      apply(sel.value); touch(); s.history.record(snap); updateUndo(); scheduleAutosave();
    });
    wrap.appendChild(sel); parent.appendChild(wrap);
    return sel;
  }
  function mixSection(parent, title) {
    var sec = make('div', 'pro-mix-section'); sec.appendChild(make('h4', null, title));
    var grid = make('div', 'pro-mix-grid'); sec.appendChild(grid); parent.appendChild(sec);
    return grid;
  }
  function pct(v) { return Math.round(v * 100) + '%'; }
  function db(v) { return (v > 0 ? '+' : '') + Number(v).toFixed(1) + ' dB'; }
  function panFmt(v) { return Math.round(v * 100); }
  function msFmt(v) { return Math.round(v * 1000) + ' ms'; }
  function hzFmt(v) { return Number(v).toFixed(2) + ' Hz'; }
  function renderMixerViewOnly() {
    var sel = $('proMixerTrackSelect'); if (sel && sel.value !== (s.selectedTrackId || '')) { renderMixer(); }
  }
  function renderMixer() {
    var sel = $('proMixerTrackSelect');
    if (!sel) return;
    if (!findTrack(s.selectedTrackId)) s.selectedTrackId = s.project.tracks[0] ? s.project.tracks[0].id : null;
    sel.innerHTML = '';
    s.project.tracks.forEach(function (t) { sel.appendChild(option(t.id, t.name)); });
    sel.disabled = !s.project.tracks.length;
    if (s.selectedTrackId) sel.value = s.selectedTrackId;
    var presetSel = $('proPresetSelect');
    if (presetSel && !presetSel.options.length) {
      Object.keys(M.TRACK_PRESETS).forEach(function (k) { presetSel.appendChild(option(k, PRESET_LABELS[k] || k)); });
    }
    var panel = $('proMixerTrackPanel'); if (!panel) return;
    panel.innerHTML = '';
    var track = findTrack(s.selectedTrackId);
    if (!track) {
      panel.appendChild(make('div', 'muted', 'هیچ آهنگی وجود ندارد. از تب چندآهنگ یک آهنگ اضافه کن.'));
    } else {
      panel.appendChild(make('h3', null, 'کانال آهنگ: ' + track.name));
      var base = mixSection(panel, 'پایه و مسیر');
      ctlRange(base, 'بلندی', track.volume, 0, 2, 0.01, pct, function (v) { track.volume = v; updateGraphTrack(track); });
      ctlRange(base, 'پن (چپ/راست)', track.pan, -1, 1, 0.05, panFmt, function (v) { track.pan = v; updateGraphTrack(track); });
      ctlSelect(base, 'مسیر خروجی', [['master', 'Master'], ['busA', 'Bus A'], ['busB', 'Bus B']], track.route || 'master', function (v) { track.route = v; updateGraphTrack(track); });
      var eq = mixSection(panel, 'اکولایزر سه‌باندی');
      ctlRange(eq, 'Low (180Hz)', track.eq.low, -18, 18, 0.5, db, function (v) { track.eq.low = v; updateGraphTrack(track); });
      ctlRange(eq, 'Mid (1kHz)', track.eq.mid, -18, 18, 0.5, db, function (v) { track.eq.mid = v; updateGraphTrack(track); });
      ctlRange(eq, 'High (4.5kHz)', track.eq.high, -18, 18, 0.5, db, function (v) { track.eq.high = v; updateGraphTrack(track); });
      var dyn = mixSection(panel, 'کمپرسور و گیت نویز');
      ctlCheck(dyn, 'کمپرسور فعال', track.comp.enabled, function (v) { track.comp.enabled = v; updateGraphTrack(track); });
      ctlRange(dyn, 'آستانه کمپرسور', track.comp.threshold, -60, 0, 1, db, function (v) { track.comp.threshold = v; updateGraphTrack(track); });
      ctlRange(dyn, 'نسبت کمپرسور', track.comp.ratio, 1, 20, 0.5, function (v) { return v.toFixed(1) + ':1'; }, function (v) { track.comp.ratio = v; updateGraphTrack(track); });
      ctlCheck(dyn, 'گیت نویز فعال', track.gate.enabled, function (v) { track.gate.enabled = v; updateGraphTrack(track); });
      ctlRange(dyn, 'آستانه گیت', track.gate.threshold, -90, 0, 1, db, function (v) { track.gate.threshold = v; updateGraphTrack(track); });
      var fx = mixSection(panel, 'زنجیره افکت‌ها');
      ctlCheck(fx, 'دور زدن همه افکت‌ها (Bypass)', track.effects.bypass, function (v) { track.effects.bypass = v; updateGraphTrack(track); });
      Object.keys(FX_LABELS).forEach(function (key) {
        var e = track.effects[key];
        if (!e) return;
        ctlCheck(fx, FX_LABELS[key] + ' فعال', e.enabled, function (v) { e.enabled = v; updateGraphTrack(track); });
        if (key === 'distortion') {
          ctlRange(fx, 'دیستورشن: درایو', e.drive, 0, 1, 0.01, pct, function (v) { e.drive = v; updateGraphTrack(track); });
          ctlRange(fx, 'دیستورشن: میکس', e.mix, 0, 1, 0.01, pct, function (v) { e.mix = v; updateGraphTrack(track); });
        } else if (key === 'chorus') {
          ctlRange(fx, 'کراس: سرعت', e.rate, 0.05, 5, 0.05, hzFmt, function (v) { e.rate = v; updateGraphTrack(track); });
          ctlRange(fx, 'کراس: عمق', e.depth, 0.0005, 0.02, 0.0005, msFmt, function (v) { e.depth = v; updateGraphTrack(track); });
          ctlRange(fx, 'کراس: میکس', e.mix, 0, 1, 0.01, pct, function (v) { e.mix = v; updateGraphTrack(track); });
        } else if (key === 'flanger') {
          ctlRange(fx, 'فلنجر: سرعت', e.rate, 0.05, 3, 0.05, hzFmt, function (v) { e.rate = v; updateGraphTrack(track); });
          ctlRange(fx, 'فلنجر: عمق', e.depth, 0.0005, 0.015, 0.0005, msFmt, function (v) { e.depth = v; updateGraphTrack(track); });
          ctlRange(fx, 'فلنجر: فیدبک', e.feedback, 0, 0.9, 0.01, pct, function (v) { e.feedback = v; updateGraphTrack(track); });
          ctlRange(fx, 'فلنجر: میکس', e.mix, 0, 1, 0.01, pct, function (v) { e.mix = v; updateGraphTrack(track); });
        } else if (key === 'delay') {
          ctlRange(fx, 'دیلِی: زمان', e.time, 0.02, 1.5, 0.01, msFmt, function (v) { e.time = v; updateGraphTrack(track); });
          ctlRange(fx, 'دیلِی: فیدبک', e.feedback, 0, 0.9, 0.01, pct, function (v) { e.feedback = v; updateGraphTrack(track); });
          ctlRange(fx, 'دیلِی: میکس', e.mix, 0, 1, 0.01, pct, function (v) { e.mix = v; updateGraphTrack(track); });
        } else if (key === 'reverb') {
          ctlRange(fx, 'ریورب: طول', e.decay, 0.2, 6, 0.1, function (v) { return Number(v).toFixed(1) + ' s'; }, function (v) { e.decay = v; updateGraphTrack(track); });
          ctlRange(fx, 'ریورب: میکس', e.mix, 0, 1, 0.01, pct, function (v) { e.mix = v; updateGraphTrack(track); });
        }
      });
    }
    var master = $('proMixerMasterPanel'); if (!master) return;
    master.innerHTML = '';
    master.appendChild(make('h3', null, 'مستر و باس‌ها'));
    var mm = s.project.mixer.master;
    var msec = mixSection(master, 'کانال مستر');
    ctlRange(msec, 'بلندی مستر', mm.volume, 0, 2, 0.01, pct, function (v) { mm.volume = v; updateGraphMaster(); });
    ctlCheck(msec, 'لیمیتر فعال', mm.limiter, function (v) { mm.limiter = v; updateGraphMaster(); });
    ctlRange(msec, 'آستانه لیمیتر', mm.limiterThreshold, -12, 0, 0.5, db, function (v) { mm.limiterThreshold = v; updateGraphMaster(); });
    ctlCheck(msec, 'کمپرسور مستر فعال', mm.comp.enabled, function (v) { mm.comp.enabled = v; updateGraphMaster(); });
    ctlRange(msec, 'آستانه کمپرسور مستر', mm.comp.threshold, -40, 0, 1, db, function (v) { mm.comp.threshold = v; updateGraphMaster(); });
    ctlRange(msec, 'نسبت کمپرسور مستر', mm.comp.ratio, 1, 20, 0.5, function (v) { return v.toFixed(1) + ':1'; }, function (v) { mm.comp.ratio = v; updateGraphMaster(); });
    ['busA', 'busB'].forEach(function (id) {
      var bus = s.project.mixer.buses[id]; if (!bus) return;
      var sec = mixSection(master, bus.name);
      ctlRange(sec, 'بلندی', bus.volume, 0, 2, 0.01, pct, function (v) { bus.volume = v; updateGraphBus(id); });
      ctlRange(sec, 'پن', bus.pan, -1, 1, 0.05, panFmt, function (v) { bus.pan = v; updateGraphBus(id); });
    });
  }

  /* ---------- composer / piano roll ---------- */
  function renderComposer() {
    var pat = currentPattern();
    var sel = $('proPatternSelect');
    if (sel) {
      sel.innerHTML = '';
      s.project.sequencer.patterns.forEach(function (p) { sel.appendChild(option(p.id, p.name)); });
      sel.value = pat.id;
    }
    var st = $('proSynthType'); if (st) st.value = pat.synthType || 'triangle';
    var info = $('proSampleInfo');
    if (info) {
      if (pat.instrument === 'sampler' && pat.sampleAssetId) {
        var meta = M.findAsset(s.project, pat.sampleAssetId);
        info.textContent = 'سمپلر: ' + (meta ? meta.name : 'نمونه');
      } else info.textContent = 'حالت سینتساز محلی';
    }
    var swing = Number(s.project.sequencer.swing) || 0;
    var sw = $('proSwing'); if (sw && document.activeElement !== sw) sw.value = swing;
    var swo = $('proSwingOut'); if (swo) swo.textContent = Math.round(swing * 100) + '%';
    renderPianoKeys(); drawPiano(); renderDrumGrid(pat); renderArrangement();
  }
  function renderPianoKeys() {
    var keys = $('proPianoKeys'); if (!keys) return;
    keys.innerHTML = '';
    for (var p = PITCH_HIGH; p >= PITCH_LOW; p--) {
      var pc = ((p % 12) + 12) % 12;
      var black = [1, 3, 6, 8, 10].indexOf(pc) > -1;
      keys.appendChild(make('div', 'pro-piano-key' + (black ? ' black' : ''), Q.pitchName(p)));
    }
  }
  function drawPiano() {
    var canvas = $('proPianoCanvas'); if (!canvas) return;
    var pat = currentPattern();
    var beats = Q.patternBeats(pat);
    var w = Math.max(480, beats * PPB), h = ROWS * KEY_H;
    var c = setupCanvas(canvas, w, h); if (!c) return;
    s.pianoGeom = { w: w, h: h };
    c.fillStyle = '#080d16'; c.fillRect(0, 0, w, h);
    for (var i = 0; i < ROWS; i++) {
      var pc = ((PITCH_HIGH - i) % 12 + 12) % 12;
      var black = [1, 3, 6, 8, 10].indexOf(pc) > -1;
      c.fillStyle = black ? '#0c1320' : '#0a1019'; c.fillRect(0, i * KEY_H, w, KEY_H);
      c.fillStyle = 'rgba(255,255,255,.05)'; c.fillRect(0, i * KEY_H + KEY_H - 1, w, 1);
    }
    var grid = Number($('proGrid') && $('proGrid').value) || 0.25;
    for (var b = 0; b <= beats + 1e-9; b += grid) {
      var gx = Math.round(b * PPB) + 0.5;
      var isBeat = Math.abs(b - Math.round(b)) < 1e-6;
      c.strokeStyle = isBeat ? 'rgba(143,211,255,.28)' : 'rgba(255,255,255,.07)';
      c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, h); c.stroke();
    }
    pat.notes.forEach(function (n) {
      var x = n.start * PPB, y = (PITCH_HIGH - n.pitch) * KEY_H + 1;
      var nw = Math.max(5, n.duration * PPB - 1), nh = KEY_H - 2;
      var selN = n.id === s.selectedNoteId;
      c.fillStyle = selN ? '#e6f7ff' : '#8fd3ff';
      c.fillRect(x, y, nw, nh);
      c.strokeStyle = selN ? '#ffffff' : '#4f9dff'; c.lineWidth = 1; c.strokeRect(x + 0.5, y + 0.5, nw - 1, nh - 1);
      if (nw > 34) { c.fillStyle = '#041424'; c.font = '9px Arial'; c.fillText(Q.pitchName(n.pitch), x + 4, y + nh - 2); }
    });
  }
  function pianoPoint(e) {
    var canvas = $('proPianoCanvas'); if (!canvas || !s.pianoGeom) return null;
    return canvasPoint(e, canvas, s.pianoGeom);
  }
  function pianoHit(x, y) {
    var pat = currentPattern();
    var row = Math.floor(y / KEY_H), pitch = PITCH_HIGH - row;
    for (var i = pat.notes.length - 1; i >= 0; i--) {
      var n = pat.notes[i];
      if (pitch < PITCH_LOW || pitch > PITCH_HIGH) continue;
      if (n.pitch === pitch && x >= n.start * PPB && x <= (n.start + n.duration) * PPB) return n;
    }
    return null;
  }
  function onPianoDown(e) {
    if (e.button === 2) return;
    e.preventDefault();
    var pt = pianoPoint(e); if (!pt) return;
    var pat = currentPattern();
    var beats = Q.patternBeats(pat), grid = Number($('proGrid').value) || 0.25;
    var hit = pianoHit(pt.x, pt.y);
    if (hit) {
      s.selectedNoteId = hit.id;
      s.noteDrag = { id: hit.id, startX: pt.x, startY: pt.y, origStart: hit.start, origPitch: hit.pitch, snap: snapshot(), moved: false };
      drawPiano(); return;
    }
    if (pt.x > beats * PPB || pt.y < 0 || pt.y > ROWS * KEY_H) return;
    var snap = snapshot();
    var pitch = Math.max(PITCH_LOW, Math.min(PITCH_HIGH, PITCH_HIGH - Math.floor(pt.y / KEY_H)));
    var start = Math.max(0, Q.quantizeBeat(pt.x / PPB, grid));
    var note = Q.addNote(pat, { pitch: pitch, start: start, duration: Number($('proNoteLen').value) || 0.25, velocity: 0.8 });
    s.selectedNoteId = note.id;
    touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); drawPiano(); status('نت اضافه شد');
  }
  function onPianoContext(e) {
    e.preventDefault();
    var pt = pianoPoint(e); if (!pt) return;
    var hit = pianoHit(pt.x, pt.y); if (!hit) return;
    var pat = currentPattern(); var snap = snapshot();
    Q.removeNote(pat, hit.id);
    if (s.selectedNoteId === hit.id) s.selectedNoteId = null;
    touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); drawPiano(); status('نت حذف شد');
  }
  function deleteSelectedNote() {
    var pat = currentPattern();
    if (!s.selectedNoteId || !Q.findNote(pat, s.selectedNoteId)) { status('نتی انتخاب نشده است.'); return; }
    var snap = snapshot();
    Q.removeNote(pat, s.selectedNoteId); s.selectedNoteId = null;
    touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); drawPiano(); status('نت حذف شد');
  }
  function renderDrumGrid(pat) {
    var wrap = $('proDrumGrid'); if (!wrap) return;
    wrap.innerHTML = '';
    Q.DRUM_KEYS.forEach(function (drum) {
      var row = make('div', 'pro-drum-row');
      row.appendChild(make('span', 'pro-drum-label', DRUM_LABELS[drum] || drum));
      for (var i = 0; i < pat.steps; i++) {
        var b = document.createElement('button');
        b.type = 'button'; b.className = 'pro-drum-step' + (pat.drums[drum] && pat.drums[drum][i] ? ' on' : '');
        b.dataset.drum = drum; b.dataset.step = String(i);
        b.title = (DRUM_LABELS[drum] || drum) + ' · گام ' + (i + 1);
        row.appendChild(b);
      }
      wrap.appendChild(row);
    });
  }
  function renderArrangement() {
    var wrap = $('proArrangement'); if (!wrap) return;
    wrap.innerHTML = '';
    var list = Q.arrangementList(s.project);
    if (!list.length) { wrap.appendChild(make('span', 'muted', 'هنوز الگویی به آرایش اضافه نشده است.')); return; }
    list.forEach(function (pid, idx) {
      var pat = s.project.sequencer.patterns.find(function (p) { return p.id === pid; });
      var chip = make('span', 'pro-arr-chip');
      chip.appendChild(make('span', null, (pat ? pat.name : '?') + ' #' + (idx + 1)));
      var b = document.createElement('button'); b.type = 'button'; b.dataset.arrIndex = String(idx); b.title = 'حذف از آرایش'; b.textContent = '×';
      chip.appendChild(b); wrap.appendChild(chip);
    });
  }
  function patternPlayOptions() {
    return { bpm: Number($('proBpm').value) || s.project.bpm || 120, swing: Number(s.project.sequencer.swing) || 0, grid: Number($('proGrid').value) || 0.25, assets: s.runtime, gain: 0.9 };
  }
  async function playPattern(mode) {
    if (s.playing) stopTransport();
    stopSeq();
    try {
      var ctx = getCtx(); await ctx.resume();
      var pat = currentPattern();
      var opts = patternPlayOptions();
      s.seqHandle = mode === 'arrangement' ? Q.scheduleArrangement(ctx, s.project, ctx.destination, opts) : Q.schedulePattern(ctx, pat, ctx.destination, opts);
      status(mode === 'arrangement' ? 'پخش آرایش' : 'پخش الگو');
      var dur = s.seqHandle.duration || 2;
      s.seqTimer = setTimeout(function () { s.seqHandle = null; s.seqTimer = null; status('پایان پخش الگو'); }, Math.max(200, (dur + 0.25) * 1000));
    } catch (e) { alert(e.message || String(e)); status('پخش الگو ممکن نشد'); }
  }
  async function exportPatternWav() {
    try {
      stopSeq();
      var pat = currentPattern();
      var opts = patternPlayOptions();
      opts.sampleRate = Number($('proSampleRate').value) || 44100;
      opts.bitDepth = Number($('proBitDepth').value) || 16;
      status('در حال رندر الگو...');
      var res = await Q.renderPatternOffline(pat, opts);
      M.downloadBlob(new Blob([res.wav], { type: 'audio/wav' }), M.sanitizeName(pat.name) + '-bokan.wav');
      status('خروجی WAV الگو آماده شد');
    } catch (e) { alert('خروجی الگو ممکن نشد: ' + (e.message || e)); status('خروجی ناموفق'); }
  }
  async function handleSampleFile(file) {
    if (!file) return;
    try {
      var ctx = getCtx();
      var ab = await file.arrayBuffer();
      var decoded = await ctx.decodeAudioData(ab.slice(0));
      var channels = audioBufferToChannels(decoded);
      var assetId = M.uid('asset');
      var asset = { id: assetId, name: file.name || 'Sample', sampleRate: decoded.sampleRate, duration: decoded.duration, channels: channels };
      var pat = currentPattern(); var snap = snapshot();
      s.runtime[assetId] = asset; s.buffers[assetId] = decoded;
      s.project.assets.push({ id: assetId, name: asset.name, sampleRate: asset.sampleRate, duration: asset.duration, channels: channels.length });
      pat.instrument = 'sampler'; pat.sampleAssetId = assetId;
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); renderComposer(); status('نمونه سمپلر بارگذاری شد');
    } catch (e) { alert('خواندن نمونه ممکن نشد: ' + (e.message || e)); }
  }
  async function triggerSample() {
    var pat = currentPattern();
    if (pat.instrument !== 'sampler' || !pat.sampleAssetId) { alert('ابتدا یک نمونه برای سمپلر وارد کن.'); return; }
    try {
      var ctx = getCtx(); await ctx.resume();
      var buf = ensureBuffer(pat.sampleAssetId); if (!buf) { alert('نمونه در حافظه نیست.'); return; }
      var src = ctx.createBufferSource(), g = ctx.createGain();
      src.buffer = buf; g.gain.value = 0.85; src.connect(g); g.connect(ctx.destination); src.start();
    } catch (e) { alert(e.message || String(e)); }
  }

  /* ---------- analysis ---------- */
  function renderAnalysisClipOptions() {
    var sel = $('proAnalysisClip'); if (!sel) return;
    var prev = sel.value; sel.innerHTML = '';
    if (!s.project.clips.length) { sel.appendChild(option('', 'کلیپ صوتی وجود ندارد')); sel.disabled = true; return; }
    sel.disabled = false;
    s.project.clips.forEach(function (c) {
      var t = findTrack(c.trackId);
      sel.appendChild(option(c.id, c.name + ' — ' + (t ? t.name : '?')));
    });
    if (findClip(prev)) sel.value = prev;
  }
  function fitCanvas(canvas, cssH) {
    if (!canvas) return null;
    var w = Math.max(320, canvas.clientWidth || (canvas.parentElement && canvas.parentElement.clientWidth) || 600);
    var c = setupCanvas(canvas, w, cssH);
    return c ? { c: c, w: w, h: cssH } : null;
  }
  function drawWaveCanvas(canvas, mono) {
    var g = fitCanvas(canvas, 150); if (!g) return;
    var c = g.c;
    c.fillStyle = '#080d16'; c.fillRect(0, 0, g.w, g.h);
    c.strokeStyle = '#1f2a3d'; c.beginPath(); c.moveTo(0, g.h / 2); c.lineTo(g.w, g.h / 2); c.stroke();
    if (!mono || !mono.length) return;
    var cols = Math.max(1, Math.floor(g.w)), step = mono.length / cols, amp = g.h * 0.4;
    c.strokeStyle = '#8fd3ff'; c.beginPath();
    for (var x = 0; x < cols; x++) {
      var a = Math.floor(x * step), b = Math.min(mono.length, Math.max(a + 1, Math.floor((x + 1) * step)));
      var q = Math.max(1, Math.floor((b - a) / 30));
      var mn = 0, mx = 0;
      for (var k = a; k < b; k += q) { var v = mono[k]; if (v < mn) mn = v; if (v > mx) mx = v; }
      c.moveTo(x + 0.5, g.h / 2 - mx * amp); c.lineTo(x + 0.5, g.h / 2 - mn * amp + 0.8);
    }
    c.stroke();
  }
  function drawSpectrumBars(canvas, bars, height) {
    var g = fitCanvas(canvas, height || 150); if (!g) return;
    var c = g.c;
    c.fillStyle = '#080d16'; c.fillRect(0, 0, g.w, g.h);
    if (!bars || !bars.length) return;
    var n = Math.min(bars.length, 128), bw = g.w / n;
    for (var i = 0; i < n; i++) {
      var idx = Math.floor(Math.pow(i / n, 1.6) * (bars.length - 1));
      var v = Math.max(0, Math.min(1, bars[idx]));
      var bh = v * (g.h - 6);
      var grad = c.createLinearGradient ? c.createLinearGradient(0, g.h, 0, 0) : null;
      if (grad) { grad.addColorStop(0, '#4f9dff'); grad.addColorStop(1, '#e6f7ff'); c.fillStyle = grad; } else c.fillStyle = '#8fd3ff';
      c.fillRect(i * bw + 1, g.h - bh, Math.max(1, bw - 2), bh);
    }
  }
  function spectrumToBars(spec) {
    var bars = new Float32Array(spec.length);
    var max = 0; for (var i = 0; i < spec.length; i++) if (spec[i] > max) max = spec[i];
    for (var k = 0; k < spec.length; k++) bars[k] = max > 0 ? spec[k] / max : 0;
    return bars;
  }
  function drawPitchCanvas(pitch, duration) {
    var canvas = $('proPitchCanvas'); var g = fitCanvas(canvas, 150); if (!g) return;
    var c = g.c;
    c.fillStyle = '#080d16'; c.fillRect(0, 0, g.w, g.h);
    c.strokeStyle = '#1f2a3d';
    for (var y = 0; y <= g.h; y += g.h / 4) { c.beginPath(); c.moveTo(0, y); c.lineTo(g.w, y); c.stroke(); }
    var info = $('proPitchInfo');
    if (!pitch || !pitch.length) {
      c.fillStyle = '#93a3ba'; c.font = '11px sans-serif'; c.fillText('زیر و بمی مشخصی پیدا نشد.', 12, g.h / 2);
      if (info) info.textContent = 'فرکانس پایه مشخصی پیدا نشد یا صدا کشیده نیست.';
      return;
    }
    var minHz = 60, maxHz = 1000, dur = Math.max(0.1, duration || pitch[pitch.length - 1].time + 0.1);
    function yOf(hz) {
      var t = Math.log(Math.max(minHz, Math.min(maxHz, hz)) / minHz) / Math.log(maxHz / minHz);
      return g.h - 8 - t * (g.h - 16);
    }
    c.fillStyle = '#8fd3ff';
    pitch.forEach(function (p) {
      var x = (p.time / dur) * g.w;
      c.fillRect(x - 1.5, yOf(p.frequency) - 2, 3, 4);
    });
    var notes = [];
    pitch.forEach(function (p) { if (notes.indexOf(p.note) < 0) notes.push(p.note); });
    c.fillStyle = '#93a3ba'; c.font = '10px sans-serif';
    c.fillText('60Hz', 4, g.h - 2); c.fillText('1000Hz', 4, 12);
    if (info) info.textContent = 'نت‌های شناسایی‌شده: ' + notes.slice(0, 12).join('، ');
  }
  function analyzeClip() {
    var id = $('proAnalysisClip').value;
    var clip = findClip(id);
    if (!clip) { status('کلیپی برای تحلیل انتخاب کن.'); return; }
    var asset = s.runtime[clip.assetId];
    if (!asset || !asset.channels) { alert('فایل صوتی این کلیپ در حافظه نیست.'); return; }
    var sr = asset.sampleRate || 44100;
    var startIdx = Math.max(0, Math.floor(clip.offset * sr));
    var len = Math.max(1, Math.floor(clip.duration * sr));
    var seg = asset.channels.map(function (ch) { return ch.slice(startIdx, Math.min(ch.length, startIdx + len)); });
    if (!seg[0] || !seg[0].length) seg = asset.channels;
    var mono = M.toMono(seg);
    var info = M.analyze(seg, sr, { name: asset.name });
    var bpm = M.estimateBpm(mono, sr);
    var key = M.estimateKey(mono, sr);
    var pitchHop = Math.max(2048, Math.floor(mono.length / 40));
    var pitch = M.pitchTrack(seg, sr, { size: 2048, hop: pitchHop });
    s.lastAnalysis = { mono: mono, spec: M.spectrum(mono, 2048, Math.max(0, Math.floor(mono.length / 2) - 1024)), pitch: pitch, duration: info.duration };
    var metrics = [
      ['مدت', fmtTime(info.duration)], ['نرخ نمونه', sr + ' Hz'], ['کانال‌ها', String(info.channels)],
      ['اوج (Peak)', isFinite(info.peakDb) ? info.peakDb.toFixed(1) + ' dB' : '-∞'],
      ['RMS', isFinite(info.rmsDb) ? info.rmsDb.toFixed(1) + ' dB' : '-∞'],
      ['کلیپینگ', info.clippedSamples + ' نمونه (' + info.clippedPercent.toFixed(2) + '%)'],
      ['BPM تخمینی', bpm.bpm ? bpm.bpm + ' (' + Math.round(bpm.confidence * 100) + '%)' : 'نامشخص'],
      ['گام/مقام تخمینی', key.key ? key.key + ' (' + Math.round(key.confidence * 100) + '%)' : 'نامشخص']
    ];
    var wrap = $('proAnalysisMetrics'); wrap.innerHTML = '';
    metrics.forEach(function (m) {
      var box = make('div', 'pro-metric');
      box.appendChild(make('small', null, m[0])); box.appendChild(make('b', null, m[1])); wrap.appendChild(box);
    });
    drawWaveCanvas($('proAnalysisWave'), mono);
    drawSpectrumBars($('proSpectrumCanvas'), spectrumToBars(s.lastAnalysis.spec), 150);
    drawPitchCanvas(pitch, info.duration);
    status('تحلیل صدا انجام شد');
  }
  function liveMeterTick() {
    if (s.tab !== 'analysis' || !s.graph || !s.graph.analyser) return;
    var an = s.graph.analyser, meter = $('proLiveMeter');
    try {
      if (an.getFloatTimeDomainData) {
        var arr = new Float32Array(an.fftSize || 2048);
        an.getFloatTimeDomainData(arr);
        var peak = M.computePeak([arr]), rms = M.computeRms([arr]);
        if (meter) meter.textContent = 'متر زنده: اوج ' + (peak.peak > 0 ? peak.peakDb.toFixed(1) : '-∞') + ' dB · RMS ' + (rms.rms > 0 ? rms.rmsDb.toFixed(1) : '-∞') + ' dB' + (peak.clippedSamples ? ' · کلیپینگ!' : '');
      }
      if (an.getByteFrequencyData) {
        var bins = new Uint8Array(an.frequencyBinCount || 1024);
        an.getByteFrequencyData(bins);
        var bars = new Float32Array(bins.length);
        for (var i = 0; i < bins.length; i++) bars[i] = bins[i] / 255;
        drawSpectrumBars($('proSpectrumCanvas'), bars, 150);
      }
    } catch (e) { /* analyser unavailable */ }
  }

  /* ---------- exports ---------- */
  async function exportMix(mode) {
    try {
      if (!s.project.clips.length) { status('کلیپی برای خروجی وجود ندارد.'); return; }
      var region = null;
      if ($('proExportRegion').value === 'region') {
        region = { start: Number($('proRegionStart').value) || 0, end: Number($('proRegionEnd').value) || 0 };
        if (!(region.end > region.start)) { alert('زمان پایان ناحیه باید بیشتر از شروع باشد.'); return; }
      }
      var trackId = '';
      if (mode === 'track') {
        trackId = $('proExportTrack').value;
        if (!trackId) { alert('برای خروجی تک‌آهنگ، یک آهنگ انتخاب کن.'); return; }
      }
      var opts = {
        region: region, trackId: trackId || null,
        sampleRate: Number($('proSampleRate').value) || 44100,
        bitDepth: Number($('proBitDepth').value) || 16,
        tail: region ? 0 : 0.5
      };
      status('در حال رندر خروجی...');
      var res = await M.renderMix(s.project, s.runtime, opts);
      var t = mode === 'track' ? findTrack(trackId) : null;
      var name = (mode === 'track' && t ? t.name : s.project.name) + (mode === 'track' ? '-track' : region ? '-region' : '-mix');
      M.downloadBlob(new Blob([res.wav], { type: 'audio/wav' }), M.sanitizeName(name) + '-bokan.wav');
      status('خروجی WAV آماده شد');
    } catch (e) { alert('خروجی گرفتن ممکن نشد: ' + (e.message || e)); status('خروجی ناموفق'); }
  }
  function exportBackup() {
    try {
      var text = M.projectToBackup(s.project, s.runtime);
      M.downloadBlob(new Blob([text], { type: 'application/json' }), M.sanitizeName(s.project.name) + '-backup.json');
      status('فایل پشتیبان آماده شد');
    } catch (e) { alert('ساخت پشتیبان ممکن نشد: ' + (e.message || e)); }
  }
  async function restoreBackup(file) {
    if (!file) return;
    try {
      var text = await file.text();
      var res = M.backupToProject(text);
      applyLoadedProject(res.project, res.assets || {}, 'پشتیبان بازیابی شد');
      scheduleAutosave();
    } catch (e) { alert('ساختار فایل پشتیبان معتبر نیست.'); }
  }

  /* ---------- projects / versions ---------- */
  async function refreshProjects() {
    var wrap = $('proProjectList'); if (!wrap) return;
    try {
      var list = await s.store.listProjects();
      wrap.innerHTML = '';
      if (!list.length) { wrap.appendChild(make('div', 'muted', 'هنوز پروژه‌ای ذخیره نشده است. دکمه «ذخیره پروژه» را بزن.')); return; }
      list.forEach(function (p) {
        var card = make('div', 'pro-project-card');
        card.appendChild(make('h4', null, p.name || 'پروژه'));
        card.appendChild(make('small', null, 'آخرین ذخیره: ' + (p.updatedAt ? new Date(p.updatedAt).toLocaleString('fa-IR') : '-') + ' · ' + (p.tracks ? p.tracks.length : 0) + ' آهنگ · ' + (p.clips ? p.clips.length : 0) + ' کلیپ'));
        var acts = make('div', 'pro-pc-actions');
        [['load', 'باز کردن'], ['duplicate', 'کپی'], ['versions', 'نسخه‌ها'], ['delete', 'حذف']].forEach(function (a) {
          var b = document.createElement('button'); b.type = 'button'; b.dataset.act = a[0]; b.dataset.id = p.id; b.textContent = a[1]; acts.appendChild(b);
        });
        card.appendChild(acts); wrap.appendChild(card);
      });
    } catch (e) { wrap.innerHTML = ''; wrap.appendChild(make('div', 'muted', 'خطا در خواندن پروژه‌ها.')); }
  }
  async function loadProjectById(id) {
    try {
      var res = await s.store.loadProject(id);
      if (!res) { alert('پروژه پیدا نشد.'); return; }
      applyLoadedProject(res.project, res.assets || {}, 'پروژه باز شد');
      if (s.project.clips.length && !Object.keys(s.runtime).length) alert('متادیتای پروژه باز شد، اما فایل‌های صوتی در حافظه نیستند (حالت LocalStorage). فایل صوتی را دوباره وارد کن.');
      refreshProjects();
    } catch (e) { alert('باز کردن پروژه ممکن نشد.'); }
  }
  async function duplicateProjectById(id) {
    try {
      var res = await s.store.loadProject(id);
      if (!res) return;
      var p = M.normalizeProject(res.project);
      p.id = M.uid('prj'); p.name = (p.name || 'پروژه') + ' کپی'; p.createdAt = new Date().toISOString(); p.updatedAt = p.createdAt;
      await s.store.saveProject(p, res.assets || {});
      status('پروژه کپی شد'); refreshProjects();
    } catch (e) { alert('کپی پروژه ممکن نشد.'); }
  }
  async function showVersions(projectId) {
    var wrap = $('proVersionList'); if (!wrap) return;
    wrap.innerHTML = '';
    try {
      var list = await s.store.listVersions(projectId);
      if (!list.length) { wrap.appendChild(make('span', 'muted', 'برای این پروژه نسخه‌ای ذخیره نشده است.')); return; }
      list.forEach(function (v) {
        var row = make('div', 'pro-version-row');
        row.appendChild(make('span', null, (v.label || 'Auto') + ' · ' + new Date(v.createdAt).toLocaleString('fa-IR')));
        var b = document.createElement('button'); b.type = 'button'; b.dataset.versionId = v.id; b.dataset.projectId = projectId; b.textContent = 'بازیابی نسخه';
        row.appendChild(b); wrap.appendChild(row);
      });
    } catch (e) { wrap.appendChild(make('span', 'muted', 'خطا در خواندن نسخه‌ها.')); }
  }
  async function restoreVersion(versionId) {
    try {
      var snap = await s.store.restoreVersion(versionId);
      if (!snap) { alert('نسخه پیدا نشد.'); return; }
      applyLoadedProject(snap, s.runtime, 'نسخه بازیابی شد');
      scheduleAutosave();
    } catch (e) { alert('بازیابی نسخه ممکن نشد.'); }
  }

  /* ---------- tabs & global ---------- */
  function showTab(name) {
    s.tab = name;
    var views = document.querySelectorAll('.pro-view');
    for (var i = 0; i < views.length; i++) views[i].classList.toggle('active', views[i].id === 'pro-view-' + name);
    var tabs = document.querySelectorAll('.pro-tabs .tab');
    for (var j = 0; j < tabs.length; j++) tabs[j].classList.toggle('active', tabs[j].dataset.proTab === name);
    if (name === 'timeline') { drawTimeline(); }
    if (name === 'mixer') { renderMixer(); }
    if (name === 'composer') { renderComposer(); }
    if (name === 'projects') { refreshProjects(); }
    if (name === 'analysis') {
      if (s.lastAnalysis) {
        drawWaveCanvas($('proAnalysisWave'), s.lastAnalysis.mono);
        drawSpectrumBars($('proSpectrumCanvas'), spectrumToBars(s.lastAnalysis.spec), 150);
        drawPitchCanvas(s.lastAnalysis.pitch, s.lastAnalysis.duration);
      }
    }
  }
  function renderAll() {
    renderProjectHeader(); renderTimeline(); renderMixer(); renderComposer(); updateUndo();
    var kind = $('proStoreKind'); if (kind) kind.textContent = s.store.kind === 'indexeddb' ? 'ذخیره‌سازی: IndexedDB (پروژه + فایل صوتی + نسخه‌ها)' : 'ذخیره‌سازی: LocalStorage (بدون فایل صوتی)';
  }

  function bindEvents() {
    $('proSaveBtn').onclick = function () { saveProject(true); };
    $('proNewBtn').onclick = function () { newProject(); };
    $('proUndoBtn').onclick = undo;
    $('proRedoBtn').onclick = redo;
    $('proBackupBtn').onclick = exportBackup;
    $('proRestoreInput').onchange = function (e) { restoreBackup(e.target.files[0]); e.target.value = ''; };
    $('proName').onchange = function () { mutate('نام پروژه تغییر کرد', function () { s.project.name = $('proName').value.trim() || 'پروژه بدون نام'; }); };
    $('proPlayBtn').onclick = togglePlay;
    $('proStopBtn').onclick = stopButton;
    $('proRecBtn').onclick = toggleRecord;
    $('proMonitorBtn').onclick = toggleMonitor;
    $('proBpm').onchange = function () {
      var v = Math.max(30, Math.min(300, Number($('proBpm').value) || 120));
      mutate('تمپو تغییر کرد', function () { s.project.bpm = v; });
    };
    $('proTimeSig').onchange = function () {
      var parts = $('proTimeSig').value.split('/').map(Number);
      mutate('امضای زمانی تغییر کرد', function () { s.project.timeSig = parts; });
    };
    $('proAddTrackBtn').onclick = addTrack;
    $('proFileInput').onchange = function (e) {
      var file = e.target.files[0]; var tid = s.pendingTrackId;
      e.target.value = ''; s.pendingTrackId = null;
      handleAudioFile(file, tid);
    };
    $('proExportMixBtn').onclick = function () { exportMix('mix'); };
    $('proExportTrackBtn').onclick = function () { exportMix('track'); };
    $('proSplitBtn').onclick = splitSelectedClip;
    $('proDuplicateBtn').onclick = duplicateSelectedClip;
    $('proDeleteClipBtn').onclick = deleteSelectedClip;
    $('proZoom').oninput = function (e) { s.pxPerSec = Number(e.target.value) || 60; drawTimeline(); };
    var heads = $('proTrackHeads');
    heads.addEventListener('click', function (e) {
      var b = e.target.closest('[data-act]'); if (!b) return;
      var head = b.closest('.pro-track-head'); if (!head) return;
      var track = findTrack(head.dataset.trackId); if (!track) return;
      var act = b.dataset.act;
      if (act === 'add') { s.pendingTrackId = track.id; $('proFileInput').click(); return; }
      if (act === 'del') {
        mutate('آهنگ حذف شد', function () {
          M.removeTrack(s.project, track.id);
          if (s.selectedTrackId === track.id) s.selectedTrackId = s.project.tracks[0] ? s.project.tracks[0].id : null;
          if (s.selectedClipId && !findClip(s.selectedClipId)) s.selectedClipId = null;
        });
        return;
      }
      if (act === 'arm' || act === 'mute' || act === 'solo') {
        mutate(act === 'arm' ? 'وضعیت ضبط تغییر کرد' : act === 'mute' ? 'Mute تغییر کرد' : 'Solo تغییر کرد', function () {
          if (act === 'arm') track.armed = !track.armed;
          if (act === 'mute') track.mute = !track.mute;
          if (act === 'solo') track.solo = !track.solo;
        });
      }
    });
    heads.addEventListener('input', function (e) {
      var t = e.target;
      if (t.matches('input[type=range]')) {
        var head = t.closest('.pro-track-head'); var track = findTrack(head.dataset.trackId); if (!track) return;
        if (!s.headSnap) s.headSnap = snapshot();
        var v = Number(t.value);
        if (t.dataset.act === 'volume') { track.volume = v; t.title = 'بلندی ' + Math.round(v * 100) + '%'; }
        else if (t.dataset.act === 'pan') { track.pan = v; t.title = 'پن ' + Math.round(v * 100); }
        updateGraphTrack(track); touch(); scheduleAutosave();
      }
    });
    heads.addEventListener('change', function (e) {
      var t = e.target;
      if (t.matches('input[type=range]')) {
        if (s.headSnap) { s.history.record(s.headSnap); s.headSnap = null; updateUndo(); }
        return;
      }
      if (t.matches('.pro-th-name')) {
        var head = t.closest('.pro-track-head'); var track = findTrack(head.dataset.trackId); if (!track) return;
        var val = t.value.trim() || 'Track';
        mutate('نام آهنگ تغییر کرد', function () { track.name = val; });
      }
    });
    var timelineCanvas = $('proTimelineCanvas');
    timelineCanvas.addEventListener('pointerdown', onTimelineDown);
    timelineCanvas.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    root.addEventListener('pointermove', onWindowPointerMove);
    root.addEventListener('pointerup', onWindowPointerUp);
    root.addEventListener('pointercancel', onWindowPointerUp);

    var tabs = document.querySelector('.pro-tabs');
    tabs.addEventListener('click', function (e) {
      var b = e.target.closest('[data-pro-tab]'); if (b) showTab(b.dataset.proTab);
    });
    $('proMixerTrackSelect').onchange = function (e) {
      s.selectedTrackId = e.target.value; markSelectedTrackHeads(); drawTimeline(); renderMixer();
    };
    $('proApplyPresetBtn').onclick = function () {
      if (!findTrack(s.selectedTrackId)) { status('آهنگی انتخاب نشده است.'); return; }
      var name = $('proPresetSelect').value;
      mutate('پریست اعمال شد', function () {
        M.applyPreset(s.project, s.selectedTrackId, name, M.TRACK_PRESETS);
        var t = findTrack(s.selectedTrackId); updateGraphTrack(t);
      });
    };
    $('proPatternSelect').onchange = function (e) { s.currentPatternId = e.target.value; s.selectedNoteId = null; renderComposer(); };
    $('proAddPatternBtn').onclick = function () {
      mutate('الگوی جدید ساخته شد', function () {
        var pat = Q.addPattern(s.project, Q.createPattern('الگو ' + (s.project.sequencer.patterns.length + 1)));
        s.currentPatternId = pat.id; s.selectedNoteId = null;
      });
    };
    $('proDeletePatternBtn').onclick = function () {
      var pat = currentPattern();
      mutate('الگو حذف شد', function () {
        Q.removePattern(s.project, pat.id); s.currentPatternId = null; s.selectedNoteId = null;
      });
    };
    $('proPlayPatternBtn').onclick = function () { playPattern('pattern'); };
    $('proPlayArrangementBtn').onclick = function () { playPattern('arrangement'); };
    $('proStopSeqBtn').onclick = function () { stopSeq(); status('پخش الگو متوقف شد'); };
    $('proExportPatternBtn').onclick = exportPatternWav;
    $('proSynthType').onchange = function (e) {
      var pat = currentPattern(); var snap = snapshot();
      pat.synthType = e.target.value; pat.instrument = 'synth'; pat.sampleAssetId = null;
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); renderComposer(); status('ساز سینتساز انتخاب شد');
    };
    $('proSwing').oninput = function (e) {
      var v = Number(e.target.value) || 0;
      if (!s.swingSnap) s.swingSnap = snapshot();
      s.project.sequencer = s.project.sequencer || {};
      s.project.sequencer.swing = v;
      $('proSwingOut').textContent = Math.round(v * 100) + '%';
      touch(); scheduleAutosave();
    };
    $('proSwing').onchange = function () {
      if (s.swingSnap) { s.history.record(s.swingSnap); s.swingSnap = null; updateUndo(); }
    };
    $('proGrid').onchange = function () { drawPiano(); };
    $('proQuantizeBtn').onclick = function () {
      var pat = currentPattern();
      mutate('الگو کوانتایز شد', function () { Q.quantizePattern(pat, Number($('proGrid').value) || 0.25); });
    };
    $('proDeleteNoteBtn').onclick = deleteSelectedNote;
    $('proAddToArrBtn').onclick = function () {
      var pat = currentPattern();
      var snap = snapshot();
      var ok = Q.addToArrangement(s.project, pat.id);
      if (!ok) return;
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); renderArrangement(); status('به آرایش اضافه شد');
    };
    $('proTriggerSampleBtn').onclick = triggerSample;
    $('proSampleInput').onchange = function (e) { var f = e.target.files[0]; e.target.value = ''; handleSampleFile(f); };
    var piano = $('proPianoCanvas');
    piano.addEventListener('pointerdown', onPianoDown);
    piano.addEventListener('contextmenu', onPianoContext);
    $('proDrumGrid').addEventListener('click', function (e) {
      var b = e.target.closest('.pro-drum-step'); if (!b) return;
      var pat = currentPattern(); var snap = snapshot();
      Q.toggleDrum(pat, b.dataset.drum, Number(b.dataset.step));
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); renderDrumGrid(pat); status('درام تغییر کرد');
    });
    $('proArrangement').addEventListener('click', function (e) {
      var b = e.target.closest('[data-arr-index]'); if (!b) return;
      var snap = snapshot();
      Q.removeFromArrangement(s.project, Number(b.dataset.arrIndex));
      touch(); s.history.record(snap); updateUndo(); scheduleAutosave(); renderArrangement(); status('از آرایش حذف شد');
    });
    $('proAnalyzeBtn').onclick = analyzeClip;
    $('proRefreshProjectsBtn').onclick = refreshProjects;
    $('proProjectList').addEventListener('click', function (e) {
      var b = e.target.closest('button[data-act]'); if (!b) return;
      var id = b.dataset.id, act = b.dataset.act;
      if (act === 'load') loadProjectById(id);
      else if (act === 'duplicate') duplicateProjectById(id);
      else if (act === 'delete') { if (!confirm('این پروژه حذف شود؟')) return; s.store.deleteProject(id).then(function () { status('پروژه حذف شد'); refreshProjects(); }).catch(function () { alert('حذف ممکن نشد.'); }); }
      else if (act === 'versions') showVersions(id);
    });
    $('proVersionList').addEventListener('click', function (e) {
      var b = e.target.closest('[data-version-id]'); if (b) restoreVersion(b.dataset.versionId);
    });
    document.addEventListener('keydown', function (e) {
      var page = $('page-pro'); if (!page || !page.classList.contains('active')) return;
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      var typing = /INPUT|TEXTAREA|SELECT/.test(tag);
      var mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveProject(true); return; }
      if (mod && e.key.toLowerCase() === 'z') {
        if (typing) return;
        e.preventDefault(); if (e.shiftKey) redo(); else undo(); return;
      }
      if (mod && e.key.toLowerCase() === 'y') { if (!typing) { e.preventDefault(); redo(); } return; }
      if (typing) return;
      if (e.code === 'Space') { e.preventDefault(); togglePlay(); return; }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (s.tab === 'timeline') deleteSelectedClip();
        else if (s.tab === 'composer') deleteSelectedNote();
      }
    });
    var resizeTimer = null;
    root.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        if (s.tab === 'timeline') drawTimeline();
        if (s.tab === 'composer') drawPiano();
        if (s.tab === 'analysis' && s.lastAnalysis) {
          drawWaveCanvas($('proAnalysisWave'), s.lastAnalysis.mono);
          drawSpectrumBars($('proSpectrumCanvas'), spectrumToBars(s.lastAnalysis.spec), 150);
          drawPitchCanvas(s.lastAnalysis.pitch, s.lastAnalysis.duration);
        }
      }, 150);
    });
  }

  function init() {
    if (s.initialized) return;
    if (!$('page-pro')) return;
    s.initialized = true;
    s.store = M.createStore();
    s.history = new M.History(50);
    s.autosave = M.debounce(autosaveNow, 2000);
    bindEvents();
    newProject();
    refreshProjects();
  }
  function show() {
    if (!s.initialized) init();
    renderProjectHeader();
    if (s.tab === 'timeline') drawTimeline();
    if (s.tab === 'mixer') renderMixer();
    if (s.tab === 'composer') renderComposer();
    if (s.tab === 'projects') refreshProjects();
  }
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
  }
  return { init: init, show: show, state: s, showTab: showTab, analyzeClip: analyzeClip };
});
