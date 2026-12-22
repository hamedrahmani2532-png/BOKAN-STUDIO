/* BOKAN STUDIO PRO — audio analysis: FFT, meters, clipping, BPM, key and pitch. Pure JavaScript. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function toMono(channels) {
    if (!channels || !channels.length) return new Float32Array(0);
    if (channels.length === 1) return channels[0];
    var len = channels[0].length, out = new Float32Array(len);
    for (var c = 0; c < channels.length; c++) {
      var ch = channels[c];
      for (var i = 0; i < len; i++) out[i] += (ch[i] || 0) / channels.length;
    }
    return out;
  }

  function fft(re, im) {
    var n = re.length, i, j, k, m, t, ang, wr, wi, uR, uI, vR, vI;
    for (i = 1, j = 0; i < n; i++) {
      var bit = n >> 1;
      for (; j & bit; bit >>= 1) j ^= bit;
      j ^= bit;
      if (i < j) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
    }
    for (m = 2; m <= n; m <<= 1) {
      ang = -2 * Math.PI / m;
      wr = Math.cos(ang); wi = Math.sin(ang);
      for (k = 0; k < n; k += m) {
        var cR = 1, cI = 0;
        for (j = 0; j < m / 2; j++) {
          uR = re[k + j]; uI = im[k + j];
          vR = re[k + j + m / 2] * cR - im[k + j + m / 2] * cI;
          vI = re[k + j + m / 2] * cI + im[k + j + m / 2] * cR;
          re[k + j] = uR + vR; im[k + j] = uI + vI;
          re[k + j + m / 2] = uR - vR; im[k + j + m / 2] = uI - vI;
          var nR = cR * wr - cI * wi; cI = cR * wi + cI * wr; cR = nR;
        }
      }
    }
  }

  var hannCache = {};
  function hann(n) {
    if (hannCache[n]) return hannCache[n];
    var w = new Float32Array(n);
    for (var i = 0; i < n; i++) w[i] = 0.5 * (1 - Math.cos(2 * Math.PI * i / (n - 1)));
    hannCache[n] = w; return w;
  }

  function spectrum(mono, fftSize, centerIndex) {
    var n = fftSize || 2048;
    var start = centerIndex !== undefined ? Math.floor(centerIndex - n / 2) : 0;
    if (start < 0) start = 0;
    if (start + n > mono.length) start = Math.max(0, mono.length - n);
    var re = new Float64Array(n), im = new Float64Array(n), w = hann(n);
    for (var i = 0; i < n; i++) re[i] = (mono[start + i] || 0) * w[i];
    fft(re, im);
    var out = new Float32Array(n / 2);
    for (var k = 0; k < n / 2; k++) out[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]) / (n / 2);
    return out;
  }

  function computePeak(channels) {
    var peak = 0, clipped = 0, total = 0;
    for (var c = 0; c < channels.length; c++) {
      var ch = channels[c];
      for (var i = 0; i < ch.length; i++) {
        var a = Math.abs(ch[i]);
        if (a > peak) peak = a;
        if (a >= 0.999) clipped++;
        total++;
      }
    }
    return { peak: peak, peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity, clippedSamples: clipped, totalSamples: total };
  }
  function computeRms(channels) {
    var sum = 0, total = 0;
    for (var c = 0; c < channels.length; c++) {
      var ch = channels[c];
      for (var i = 0; i < ch.length; i++) { sum += ch[i] * ch[i]; total++; }
    }
    var rms = total ? Math.sqrt(sum / total) : 0;
    return { rms: rms, rmsDb: rms > 0 ? 20 * Math.log10(rms) : -Infinity };
  }
  function analyze(channels, sampleRate, extra) {
    var peak = computePeak(channels), rms = computeRms(channels);
    var len = channels[0] ? channels[0].length : 0;
    return Object.assign({
      sampleRate: sampleRate || 0, channels: channels.length,
      frames: len, duration: sampleRate ? len / sampleRate : 0,
      peak: peak.peak, peakDb: peak.peakDb, clippedSamples: peak.clippedSamples,
      clippedPercent: peak.totalSamples ? (peak.clippedSamples / peak.totalSamples) * 100 : 0,
      rms: rms.rms, rmsDb: rms.rmsDb
    }, extra || {});
  }

  function estimateBpm(mono, sampleRate, opts) {
    var o = opts || {};
    var hop = o.hop || 512, frame = o.frame || 1024;
    if (!mono || mono.length < frame * 4 || !sampleRate) return { bpm: 0, confidence: 0 };
    var frames = Math.floor((mono.length - frame) / hop) + 1;
    var energy = new Float32Array(frames);
    var maxEnergy = 0;
    for (var f = 0; f < frames; f++) {
      var sum = 0, off = f * hop;
      for (var i = 0; i < frame; i++) { var v = mono[off + i]; sum += v * v; }
      energy[f] = sum;
      if (sum > maxEnergy) maxEnergy = sum;
    }
    var onset = new Float32Array(frames);
    for (var k = 1; k < frames; k++) onset[k] = Math.max(0, Math.sqrt(energy[k]) - Math.sqrt(energy[k - 1]));
    var maxOnset = 0, onsetCount = 0;
    for (var x = 0; x < frames; x++) if (onset[x] > maxOnset) maxOnset = onset[x];
    if (maxOnset <= 1e-7) return { bpm: 0, confidence: 0 };
    // A real rhythmic signal needs several clear energy jumps, not tiny frame-to-frame ripple of a steady tone.
    var onsetFloor = Math.max(maxOnset * 0.15, Math.sqrt(maxEnergy) * 0.05);
    for (var ox = 0; ox < frames; ox++) if (onset[ox] > onsetFloor) onsetCount++;
    if (onsetCount < 4) return { bpm: 0, confidence: 0 };
    var minBpm = o.minBpm || 60, maxBpm = o.maxBpm || 180;
    var minLag = Math.max(2, Math.floor(60 * sampleRate / (hop * maxBpm)));
    var maxLag = Math.min(frames - 2, Math.ceil(60 * sampleRate / (hop * minBpm)));
    var bestLag = -1, bestScore = -1, scores = [];
    for (var lag = minLag; lag <= maxLag; lag++) {
      var score = 0;
      for (var t = lag; t < frames; t++) score += onset[t] * onset[t - lag];
      // mild preference for shorter lags to avoid half-tempo octave errors
      var weighted = score * (1 - 0.25 * lag / frames);
      scores[lag] = weighted;
      if (weighted > bestScore) { bestScore = weighted; bestLag = lag; }
    }
    if (bestLag < 0 || bestScore <= 0) return { bpm: 0, confidence: 0 };
    var bpm = 60 * sampleRate / (hop * bestLag);
    // confidence from autocorrelation peak ratio over mean score
    var mean = 0, count = 0;
    for (var l = minLag; l <= maxLag; l++) { mean += scores[l] || 0; count++; }
    mean = count ? mean / count : 0;
    var confidence = mean > 0 ? Math.min(1, Math.max(0, (bestScore - mean) / bestScore)) : 0;
    return { bpm: Math.round(bpm * 10) / 10, confidence: Math.round(confidence * 100) / 100 };
  }

  var NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  var MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var MINOR = [6.33, 2.68, 3.52, 5.38, 2.60, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function chromaVector(mono, sampleRate, fftSize) {
    var n = fftSize || 4096;
    var chroma = new Float32Array(12);
    var hop = Math.max(n, Math.floor((mono.length - n) / 8) || n);
    var used = 0;
    for (var start = 0; start + n <= mono.length && used < 12; start += hop) {
      var spec = spectrum(mono.subarray ? mono.subarray(start, start + n) : mono.slice(start, start + n), n, 0);
      for (var k = 1; k < spec.length; k++) {
        var freq = k * sampleRate / n;
        if (freq < 55 || freq > 2500) continue;
        var midi = Math.round(69 + 12 * Math.log2(freq / 440));
        var pc = ((midi % 12) + 12) % 12;
        chroma[pc] += spec[k] * spec[k];
      }
      used++;
    }
    return chroma;
  }
  function corr(a, b, rot) {
    var n = 12, ma = 0, mb = 0;
    for (var i = 0; i < n; i++) { ma += a[i]; mb += b[(i + rot) % 12]; }
    ma /= n; mb /= n;
    var num = 0, da = 0, db = 0;
    for (var j = 0; j < n; j++) {
      var x = a[j] - ma, y = b[(j + rot) % 12] - mb;
      num += x * y; da += x * x; db += y * y;
    }
    return (da > 0 && db > 0) ? num / Math.sqrt(da * db) : 0;
  }
  function estimateKey(mono, sampleRate) {
    if (!mono || mono.length < 2048 || !sampleRate) return { key: '', root: '', mode: '', confidence: 0 };
    var chroma = chromaVector(mono, sampleRate, 4096);
    var total = 0; for (var i = 0; i < 12; i++) total += chroma[i];
    if (total <= 1e-9) return { key: '', root: '', mode: '', confidence: 0 };
    var best = { key: '', root: '', mode: '', confidence: -2 };
    for (var r = 0; r < 12; r++) {
      // rotate the profile so index 0 (tonic) lines up with chroma[r]
      var rot = (12 - r) % 12;
      var maj = corr(chroma, MAJOR, rot), min = corr(chroma, MINOR, rot);
      if (maj > best.confidence) best = { key: NOTE_NAMES[r] + ' major', root: NOTE_NAMES[r], mode: 'major', confidence: maj };
      if (min > best.confidence) best = { key: NOTE_NAMES[r] + ' minor', root: NOTE_NAMES[r], mode: 'minor', confidence: min };
    }
    best.confidence = Math.round(Math.max(0, best.confidence) * 100) / 100;
    return best;
  }

  function noteFromFreq(freq) {
    if (!(freq > 0)) return '';
    var midi = Math.round(69 + 12 * Math.log2(freq / 440));
    return NOTE_NAMES[((midi % 12) + 12) % 12] + (Math.floor(midi / 12) - 1);
  }

  function detectPitch(mono, sampleRate, opts) {
    var o = opts || {};
    var minHz = o.minHz || 60, maxHz = o.maxHz || 1200;
    if (!mono || mono.length < 64 || !sampleRate) return { frequency: 0, note: '', confidence: 0 };
    var start = o.start !== undefined ? o.start : 0;
    var size = Math.min(o.size || 4096, mono.length - start);
    if (size < 64) return { frequency: 0, note: '', confidence: 0 };
    var minLag = Math.max(2, Math.floor(sampleRate / maxHz));
    var maxLag = Math.min(size - 2, Math.ceil(sampleRate / minHz));
    var bestLag = -1, bestCorr = 0;
    var energy = 0;
    for (var i = 0; i < size; i++) energy += mono[start + i] * mono[start + i];
    if (energy < 1e-9) return { frequency: 0, note: '', confidence: 0 };
    var corrs = new Float32Array(maxLag - minLag + 1);
    for (var lag = minLag; lag <= maxLag; lag++) {
      var corr = 0, e1 = 0, e2 = 0;
      for (var j = 0; j < size - lag; j += 2) {
        var a = mono[start + j], b = mono[start + j + lag];
        corr += a * b; e1 += a * a; e2 += b * b;
      }
      var norm = (e1 > 0 && e2 > 0) ? corr / Math.sqrt(e1 * e2) : 0;
      corrs[lag - minLag] = norm;
      if (norm > bestCorr) { bestCorr = norm; bestLag = lag; }
    }
    if (bestLag < 0 || bestCorr < 0.3) return { frequency: 0, note: '', confidence: Math.max(0, bestCorr) };
    // Prefer the shortest lag with a strong correlation to avoid octave (period multiple) errors.
    for (var l = minLag; l <= maxLag; l++) {
      var c = corrs[l - minLag];
      var prev = l > minLag ? corrs[l - minLag - 1] : -1;
      var next = l < maxLag ? corrs[l - minLag + 1] : -1;
      if (c >= bestCorr * 0.9 && c >= prev && c >= next) { bestLag = l; break; }
    }
    bestCorr = corrs[bestLag - minLag];
    // parabolic refinement around best lag
    var l1 = bestLag > minLag ? bestLag - 1 : bestLag, l2 = bestLag < maxLag ? bestLag + 1 : bestLag;
    var c0 = 0, c1 = 0, c2 = 0;
    function corrAt(lag) {
      var cc = 0, a1 = 0, a2 = 0;
      for (var j = 0; j < size - lag; j += 2) { var a = mono[start + j], b = mono[start + j + lag]; cc += a * b; a1 += a * a; a2 += b * b; }
      return (a1 > 0 && a2 > 0) ? cc / Math.sqrt(a1 * a2) : 0;
    }
    c0 = corrAt(l1); c1 = bestCorr; c2 = corrAt(l2);
    var shift = 0;
    if (l1 !== bestLag && l2 !== bestLag && (c0 - 2 * c1 + c2) !== 0) shift = 0.5 * (c0 - c2) / (c0 - 2 * c1 + c2);
    var refined = bestLag + Math.max(-0.5, Math.min(0.5, shift));
    var freq = sampleRate / refined;
    return { frequency: Math.round(freq * 100) / 100, note: noteFromFreq(freq), confidence: Math.round(Math.max(0, Math.min(1, bestCorr)) * 100) / 100 };
  }

  /* Live pitch samples for the recorded buffer: array of {time, frequency, note, confidence}. */
  function pitchTrack(channels, sampleRate, opts) {
    var mono = toMono(channels), o = opts || {};
    var size = o.size || 2048, hop = o.hop || 4096;
    var out = [];
    for (var start = 0; start + size <= mono.length; start += hop) {
      var p = detectPitch(mono, sampleRate, { start: start, size: size });
      if (p.frequency > 0) out.push({ time: start / sampleRate, frequency: p.frequency, note: p.note, confidence: p.confidence });
    }
    return out;
  }

  return {
    toMono: toMono, fft: fft, spectrum: spectrum,
    computePeak: computePeak, computeRms: computeRms, analyze: analyze,
    estimateBpm: estimateBpm, estimateKey: estimateKey, detectPitch: detectPitch, pitchTrack: pitchTrack,
    noteFromFreq: noteFromFreq
  };
});
