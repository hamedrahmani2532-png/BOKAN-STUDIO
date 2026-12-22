/* BOKAN STUDIO PRO — microphone recording through getUserMedia + MediaRecorder, with optional monitoring. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  function isSupported(nav) {
    var n = nav || (typeof navigator !== 'undefined' ? navigator : null);
    return !!(n && n.mediaDevices && typeof n.mediaDevices.getUserMedia === 'function' && typeof MediaRecorder !== 'undefined');
  }

  function pickMimeType(candidates) {
    var list = candidates || ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'];
    if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return '';
    for (var i = 0; i < list.length; i++) {
      if (MediaRecorder.isTypeSupported(list[i])) return list[i];
    }
    return '';
  }

  function friendlyError(err) {
    var name = (err && err.name) || '';
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'دسترسی میکروفون رد شد. اجازه دسترسی را در مرورگر فعال کن.';
    if (name === 'NotFoundError') return 'میکروفونی پیدا نشد.';
    if (name === 'NotReadableError') return 'میکروفون در حال استفاده یا در دسترس نیست.';
    return 'شروع ضبط ممکن نشد' + (err && err.message ? ': ' + err.message : '');
  }

  function startMic(options) {
    var o = options || {};
    if (!isSupported()) return Promise.reject(new Error('ضبط صدا در این مرورگر پشتیبانی نمی‌شود.'));
    var constraints = {
      audio: Object.assign({ echoCancellation: false, noiseSuppression: false, autoGainControl: false }, o.deviceId ? { deviceId: { exact: o.deviceId } } : {}),
      video: false
    };
    return navigator.mediaDevices.getUserMedia(constraints).then(function (stream) {
      var mimeType = pickMimeType(o.mimeTypes);
      var chunks = [];
      var recorder;
      try { recorder = mimeType ? new MediaRecorder(stream, { mimeType: mimeType }) : new MediaRecorder(stream); }
      catch (e) { stream.getTracks().forEach(function (t) { t.stop(); }); throw e; }
      recorder.ondataavailable = function (ev) { if (ev.data && ev.data.size) chunks.push(ev.data); };
      var monitor = null;
      function setMonitor(on) {
        if (on && !monitor && typeof AudioContext !== 'undefined') {
          monitor = new AudioContext();
          var src = monitor.createMediaStreamSource(stream);
          var g = monitor.createGain();
          g.gain.value = Number(o.monitorGain) || 0.25;
          src.connect(g); g.connect(monitor.destination);
          monitor._bokanInput = src;
        } else if (!on && monitor) {
          monitor.close().catch(function () {});
          monitor = null;
        }
      }
      var controller = {
        mimeType: recorder.mimeType || mimeType || 'audio/webm',
        state: function () { return recorder.state; },
        setMonitor: setMonitor,
        start: function () { if (recorder.state === 'inactive') recorder.start(250); return this; },
        stop: function () {
          return new Promise(function (resolve, reject) {
            recorder.onstop = function () {
              setMonitor(false);
              stream.getTracks().forEach(function (t) { t.stop(); });
              var blob = new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' });
              blob.arrayBuffer().then(function (ab) { resolve({ blob: blob, arrayBuffer: ab, mimeType: recorder.mimeType || mimeType }); })
                .catch(reject);
            };
            recorder.onerror = function (ev) { reject(ev.error || new Error('RECORD_ERROR')); };
            if (recorder.state === 'inactive') { reject(new Error('RECORDER_INACTIVE')); return; }
            recorder.stop();
          });
        },
        cancel: function () {
          try { if (recorder.state !== 'inactive') recorder.stop(); } catch (e) { /* ignore */ }
          setMonitor(false);
          stream.getTracks().forEach(function (t) { t.stop(); });
        }
      };
      recorder.start(250);
      return controller;
    }).catch(function (err) {
      throw new Error(friendlyError(err));
    });
  }

  function bufferToAsset(audioBuffer, name) {
    var channels = [];
    for (var c = 0; c < audioBuffer.numberOfChannels; c++) channels.push(new Float32Array(audioBuffer.getChannelData(c)));
    return {
      id: 'asset_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      name: name || 'Recording', sampleRate: audioBuffer.sampleRate,
      duration: audioBuffer.duration, channels: channels
    };
  }

  return { isSupported: isSupported, pickMimeType: pickMimeType, startMic: startMic, bufferToAsset: bufferToAsset, friendlyError: friendlyError };
});
