/* BOKAN STUDIO PRO — plain JavaScript DSP for offline repair and vocal processing. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function dbToGain(db) { return Math.pow(10, db / 20); }
  function gainToDb(g) { return g > 0 ? 20 * Math.log10(g) : -Infinity; }

  function biquadCoefficients(type, freq, sampleRate, q, gainDb) {
    var w0 = 2 * Math.PI * Math.max(1, Math.min(sampleRate * 0.49, freq)) / sampleRate;
    var cos = Math.cos(w0), sin = Math.sin(w0);
    var alpha = sin / (2 * Math.max(0.0001, q || 0.707));
    var A = Math.pow(10, (gainDb || 0) / 40);
    var b0, b1, b2, a0, a1, a2;
    if (type === 'lowpass') {
      b0 = (1 - cos) / 2; b1 = 1 - cos; b2 = (1 - cos) / 2;
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'highpass') {
      b0 = (1 + cos) / 2; b1 = -(1 + cos); b2 = (1 + cos) / 2;
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'bandpass') {
      b0 = alpha; b1 = 0; b2 = -alpha;
      a0 = 1 + alpha; a1 = -2 * cos; a2 = 1 - alpha;
    } else if (type === 'peaking') {
      b0 = 1 + alpha * A; b1 = -2 * cos; b2 = 1 - alpha * A;
      a0 = 1 + alpha / A; a1 = -2 * cos; a2 = 1 - alpha / A;
    } else if (type === 'highshelf') {
      var sA = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) + (A - 1) * cos + sA);
      b1 = -2 * A * ((A - 1) + (A + 1) * cos);
      b2 = A * ((A + 1) + (A - 1) * cos - sA);
      a0 = (A + 1) - (A - 1) * cos + sA;
      a1 = 2 * ((A - 1) - (A + 1) * cos);
      a2 = (A + 1) - (A - 1) * cos - sA;
    } else { // lowshelf
      var lA = 2 * Math.sqrt(A) * alpha;
      b0 = A * ((A + 1) - (A - 1) * cos + lA);
      b1 = 2 * A * ((A - 1) - (A + 1) * cos);
      b2 = A * ((A + 1) - (A - 1) * cos - lA);
      a0 = (A + 1) + (A - 1) * cos + lA;
      a1 = -2 * ((A - 1) + (A + 1) * cos);
      a2 = (A + 1) + (A - 1) * cos - lA;
    }
    return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
  }

  function processBiquad(input, sampleRate, type, freq, q, gainDb) {
    var out = new Float32Array(input.length);
    var c = biquadCoefficients(type, freq, sampleRate, q, gainDb);
    var x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (var i = 0; i < input.length; i++) {
      var x0 = input[i];
      var y0 = c.b0 * x0 + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;
      out[i] = y0;
    }
    return out;
  }

  function filterChannels(channels, sampleRate, type, freq, q, gainDb) {
    return channels.map(function (ch) { return processBiquad(ch, sampleRate, type, freq, q, gainDb); });
  }

  /* Real envelope-following noise gate. Signals below threshold are attenuated smoothly. */
  function applyGate(channels, sampleRate, opts) {
    var o = opts || {};
    var threshold = dbToGain(Number(o.thresholdDb) || -45);
    var atk = 1 - Math.exp(-1 / (sampleRate * Math.max(0.0005, Number(o.attack) || 0.005)));
    var rel = 1 - Math.exp(-1 / (sampleRate * Math.max(0.005, Number(o.release) || 0.08)));
    var env = 0;
    var out = channels.map(function () { return new Float32Array(channels[0].length); });
    for (var i = 0; i < channels[0].length; i++) {
      var level = 0;
      for (var c = 0; c < channels.length; c++) { var a = Math.abs(channels[c][i] || 0); if (a > level) level = a; }
      var target = level >= threshold ? 1 : 0;
      env += (target - env) * (target > env ? atk : rel);
      for (var d = 0; d < channels.length; d++) out[d][i] = (channels[d][i] || 0) * env;
    }
    return out;
  }

  /* Noise reduction: rumble high-pass plus envelope gate. Real DSP, not a fake toggle. */
  function reduceNoise(channels, sampleRate, opts) {
    var o = opts || {};
    var hp = filterChannels(channels, sampleRate, 'highpass', Number(o.highpassHz) || 80, 0.707);
    return applyGate(hp, sampleRate, { thresholdDb: o.thresholdDb !== undefined ? o.thresholdDb : -50, attack: o.attack || 0.004, release: o.release || 0.1 });
  }

  /* De-esser: split highs, follow their envelope, reduce the high band above threshold. */
  function deEss(channels, sampleRate, opts) {
    var o = opts || {};
    var threshold = dbToGain(Number(o.thresholdDb) !== undefined ? Number(o.thresholdDb) : -28);
    var ratio = Math.max(1, Number(o.ratio) || 4);
    var freq = Number(o.freq) || 5500;
    var highs = filterChannels(channels, sampleRate, 'highpass', freq, 0.707);
    var env = 0;
    var atk = 1 - Math.exp(-1 / (sampleRate * 0.001));
    var rel = 1 - Math.exp(-1 / (sampleRate * 0.06));
    var len = channels[0].length;
    var out = channels.map(function (ch) { return new Float32Array(ch.length); });
    for (var i = 0; i < len; i++) {
      var level = 0;
      for (var c = 0; c < channels.length; c++) { var a = Math.abs(highs[c][i]); if (a > level) level = a; }
      env += (level - env) * (level > env ? atk : rel);
      var gain = env > threshold ? Math.pow(env / threshold, -(1 - 1 / ratio)) : 1;
      for (var d = 0; d < channels.length; d++) {
        var low = (channels[d][i] || 0) - highs[d][i];
        out[d][i] = low + highs[d][i] * gain;
      }
    }
    return out;
  }

  function normalize(channels, targetDb) {
    var peak = 0;
    channels.forEach(function (ch) { for (var i = 0; i < ch.length; i++) { var a = Math.abs(ch[i]); if (a > peak) peak = a; } });
    if (peak <= 0) return channels;
    var target = dbToGain(Number(targetDb) !== undefined ? Number(targetDb) : -1);
    var g = target / peak;
    return channels.map(function (ch) { var o = new Float32Array(ch.length); for (var i = 0; i < ch.length; i++) o[i] = Math.max(-1, Math.min(1, ch[i] * g)); return o; });
  }

  /* Full vocal cleanup chain for recorded material. */
  function processVocal(channels, sampleRate, opts) {
    var o = opts || {};
    var out = channels;
    out = filterChannels(out, sampleRate, 'highpass', Number(o.highpassHz) || 85, 0.707);
    if (o.noiseReduction !== false) out = applyGate(out, sampleRate, { thresholdDb: o.gateDb !== undefined ? o.gateDb : -50, attack: 0.004, release: 0.1 });
    if (o.deEss !== false) out = deEss(out, sampleRate, { thresholdDb: o.deEssDb !== undefined ? o.deEssDb : -28, ratio: 4, freq: 5500 });
    if (o.normalize !== false) out = normalize(out, -1);
    return out;
  }

  return {
    dbToGain: dbToGain, gainToDb: gainToDb,
    biquadCoefficients: biquadCoefficients, processBiquad: processBiquad, filterChannels: filterChannels,
    applyGate: applyGate, reduceNoise: reduceNoise, deEss: deEss, normalize: normalize, processVocal: processVocal
  };
});
