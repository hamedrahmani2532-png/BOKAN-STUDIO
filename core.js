/* BOKAN STUDIO — shared pure helpers. No DOM access, so they are testable in Node. */
(function (root, factory) {
  var core = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = core;
  if (root) root.BokanCore = core;
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var STORAGE_KEY = 'bokanProjects';

  function normalizeProjects(value) {
    return Array.isArray(value) ? value : [];
  }

  function loadProjects(storage) {
    try {
      if (!storage || typeof storage.getItem !== 'function') return [];
      var raw = storage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        if (typeof console !== 'undefined') console.warn('BOKAN: stored projects were not an array. Starting with an empty list.');
        return [];
      }
      return parsed;
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('BOKAN: stored projects could not be read. Starting with an empty list.', e);
      return [];
    }
  }

  function saveProjects(storage, key, projects) {
    try {
      if (!storage || typeof storage.setItem !== 'function') return false;
      storage.setItem(key || STORAGE_KEY, JSON.stringify(projects || []));
      return true;
    } catch (e) {
      if (typeof console !== 'undefined') console.warn('BOKAN: projects could not be saved.', e);
      return false;
    }
  }

  function isValidProject(p) {
    return !!p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim() !== '' && Number.isFinite(Number(p.id));
  }

  function parseBackup(text, existingProjects) {
    var obj = JSON.parse(text);
    if (!obj || !Array.isArray(obj.projects)) throw new Error('INVALID_BACKUP');
    var existing = normalizeProjects(existingProjects);
    var valid = obj.projects.filter(isValidProject);
    var known = new Set(existing.map(function (p) { return String(p.id); }));
    var fresh = valid.filter(function (p) { return !known.has(String(p.id)); });
    return { valid: valid, fresh: fresh, merged: existing.concat(fresh) };
  }

  function exportFilter(value) {
    return (value === 'lowpass' || value === 'highpass' || value === 'bandpass') ? value : 'allpass';
  }

  function exportCutoff(value, frequency) {
    if (value !== 'lowpass' && value !== 'highpass' && value !== 'bandpass') return null;
    var f = Number(frequency);
    return Number.isFinite(f) && f > 0 ? f : 1000;
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  return {
    STORAGE_KEY: STORAGE_KEY,
    loadProjects: loadProjects,
    saveProjects: saveProjects,
    isValidProject: isValidProject,
    parseBackup: parseBackup,
    exportFilter: exportFilter,
    exportCutoff: exportCutoff,
    escapeHtml: escapeHtml
  };
});
