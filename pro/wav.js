/* BOKAN STUDIO PRO — WAV encoder supporting 16-bit, 24-bit PCM and 32-bit float. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function clampSample(s) { return Math.max(-1, Math.min(1, s)); }

  function encodeWav(buffer, bitDepth) {
    var bits = Number(bitDepth) || 16;
    if (bits !== 16 && bits !== 24 && bits !== 32) throw new Error('Unsupported bit depth: ' + bitDepth);
    var channels = buffer.numberOfChannels;
    var frames = buffer.length;
    var sampleRate = buffer.sampleRate;
    var bytesPerSample = bits === 16 ? 2 : bits === 24 ? 3 : 4;
    var isFloat = bits === 32;
    var dataSize = frames * channels * bytesPerSample;
    var ab = new ArrayBuffer(44 + dataSize);
    var view = new DataView(ab);
    function str(off, s) { for (var i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); }
    str(0, 'RIFF');
    view.setUint32(4, 36 + dataSize, true);
    str(8, 'WAVE');
    str(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, isFloat ? 3 : 1, true);
    view.setUint16(22, channels, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * channels * bytesPerSample, true);
    view.setUint16(32, channels * bytesPerSample, true);
    view.setUint16(34, bits, true);
    str(36, 'data');
    view.setUint32(40, dataSize, true);
    var data = [];
    for (var c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
    var off = 44;
    for (var i = 0; i < frames; i++) {
      for (var ch = 0; ch < channels; ch++) {
        var s = clampSample(data[ch][i]);
        if (isFloat) {
          view.setFloat32(off, s, true); off += 4;
        } else if (bits === 24) {
          var v24 = Math.round(s < 0 ? s * 8388608 : s * 8388607);
          if (v24 < 0) v24 += 16777216;
          view.setUint8(off, v24 & 0xff);
          view.setUint8(off + 1, (v24 >> 8) & 0xff);
          view.setUint8(off + 2, (v24 >> 16) & 0xff);
          off += 3;
        } else {
          view.setInt16(off, Math.round(s < 0 ? s * 32768 : s * 32767), true);
          off += 2;
        }
      }
    }
    return ab;
  }

  function wavBlob(buffer, bitDepth) {
    return new Blob([encodeWav(buffer, bitDepth)], { type: 'audio/wav' });
  }

  function downloadBlob(blob, name) {
    var a = document.createElement('a'), u = URL.createObjectURL(blob);
    a.href = u; a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(u); }, 1500);
  }

  function sanitizeName(name) {
    return String(name || 'audio').replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 80) || 'audio';
  }

  function makeAudioBuffer(ctx, asset) {
    var sr = asset.sampleRate || ctx.sampleRate || 44100;
    var chans = asset.channels || [];
    var len = chans[0] ? chans[0].length : Math.ceil((asset.duration || 0) * sr);
    var buf = ctx.createBuffer(Math.max(1, chans.length || 1), len, sr);
    for (var c = 0; c < (chans.length || 1); c++) {
      var target = buf.getChannelData(c);
      if (chans[c]) target.set(chans[c].subarray ? chans[c].subarray(0, Math.min(len, chans[c].length)) : chans[c].slice(0, len));
    }
    return buf;
  }

  return { encodeWav: encodeWav, wavBlob: wavBlob, downloadBlob: downloadBlob, sanitizeName: sanitizeName, makeAudioBuffer: makeAudioBuffer };
});
