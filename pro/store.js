/* BOKAN STUDIO PRO — project storage: IndexedDB for projects, audio assets and version history, with a local fallback. */
(function (root, factory) {
  var api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) { root.BokanPro = root.BokanPro || {}; Object.assign(root.BokanPro, api); }
})(typeof window !== 'undefined' ? window : null, function () {
  'use strict';

  var DB_NAME = 'bokan-studio-pro';
  var DB_VERSION = 1;

  function req(req) {
    return new Promise(function (resolve, reject) {
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IDB_ERROR')); };
    });
  }
  function txDone(tx) {
    return new Promise(function (resolve, reject) {
      tx.oncomplete = function () { resolve(); };
      tx.onerror = function () { reject(tx.error || new Error('IDB_TX_ERROR')); };
      tx.onabort = function () { reject(tx.error || new Error('IDB_ABORT')); };
    });
  }

  function openDatabase(idb) {
    return new Promise(function (resolve, reject) {
      var request = idb.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = function () {
        var db = request.result;
        if (!db.objectStoreNames.contains('projects')) db.createObjectStore('projects', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('assets')) db.createObjectStore('assets', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('versions')) {
          var vs = db.createObjectStore('versions', { keyPath: 'id' });
          vs.createIndex('projectId', 'projectId', { unique: false });
        }
      };
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error || new Error('IDB_OPEN_ERROR')); };
    });
  }

  function IdbStore(idb) {
    this.idb = idb;
    this.kind = 'indexeddb';
    this._dbPromise = null;
  }
  IdbStore.prototype._db = function () {
    if (!this._dbPromise) this._dbPromise = openDatabase(this.idb);
    return this._dbPromise;
  };
  IdbStore.prototype.saveProject = async function (project, runtimeAssets) {
    var db = await this._db();
    var tx = db.transaction(['projects', 'assets'], 'readwrite');
    var projects = tx.objectStore('projects'), assets = tx.objectStore('assets');
    projects.put(JSON.parse(JSON.stringify(project)));
    var ids = {};
    (project.assets || []).forEach(function (meta) {
      ids[meta.id] = true;
      var a = runtimeAssets && runtimeAssets[meta.id];
      if (a && Array.isArray(a.channels)) {
        assets.put({
          id: meta.id, name: meta.name || a.name || 'Audio', sampleRate: a.sampleRate || meta.sampleRate || 44100,
          duration: a.duration || meta.duration || 0,
          channels: a.channels.map(function (ch) { return ch instanceof Float32Array ? ch : new Float32Array(ch); })
        });
      }
    });
    await txDone(tx);
    return { persistedAssets: true, assetCount: Object.keys(ids).length };
  };
  IdbStore.prototype.loadProject = async function (id) {
    var db = await this._db();
    var tx = db.transaction(['projects', 'assets'], 'readonly');
    var project = await req(tx.objectStore('projects').get(id));
    if (!project) return null;
    var runtime = {};
    for (var i = 0; i < (project.assets || []).length; i++) {
      var meta = project.assets[i];
      var asset = await req(tx.objectStore('assets').get(meta.id));
      if (asset) {
        runtime[meta.id] = {
          id: asset.id, name: asset.name, sampleRate: asset.sampleRate, duration: asset.duration,
          channels: asset.channels.map(function (ch) { return ch instanceof Float32Array ? ch : new Float32Array(ch); })
        };
      }
    }
    return { project: project, assets: runtime };
  };
  IdbStore.prototype.listProjects = async function () {
    var db = await this._db();
    var tx = db.transaction('projects', 'readonly');
    var all = await req(tx.objectStore('projects').getAll());
    return all.sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  };
  IdbStore.prototype.deleteProject = async function (id) {
    var db = await this._db();
    var tx = db.transaction(['projects', 'assets', 'versions'], 'readwrite');
    var loaded = await req(tx.objectStore('projects').get(id));
    tx.objectStore('projects').delete(id);
    if (loaded) (loaded.assets || []).forEach(function (a) { tx.objectStore('assets').delete(a.id); });
    var idx = tx.objectStore('versions').index('projectId');
    var versions = await req(idx.getAll(id));
    versions.forEach(function (v) { tx.objectStore('versions').delete(v.id); });
    await txDone(tx);
    return true;
  };
  IdbStore.prototype.saveVersion = async function (project, label) {
    var db = await this._db();
    var tx = db.transaction('versions', 'readwrite');
    var store = tx.objectStore('versions');
    var existing = await req(tx.objectStore('versions').index('projectId').getAll(project.id));
    var entry = {
      id: 'ver_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      projectId: project.id, createdAt: new Date().toISOString(), label: label || 'Auto',
      snapshot: JSON.stringify(project)
    };
    store.put(entry);
    existing.sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
    while (existing.length >= 10) {
      var old = existing.shift();
      tx.objectStore('versions').delete(old.id);
    }
    await txDone(tx);
    return entry;
  };
  IdbStore.prototype.listVersions = async function (projectId) {
    var db = await this._db();
    var tx = db.transaction('versions', 'readonly');
    var all = await req(tx.objectStore('versions').index('projectId').getAll(projectId));
    return all.sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
      .map(function (v) { return { id: v.id, projectId: v.projectId, createdAt: v.createdAt, label: v.label }; });
  };
  IdbStore.prototype.restoreVersion = async function (versionId) {
    var db = await this._db();
    var tx = db.transaction('versions', 'readonly');
    var v = await req(tx.objectStore('versions').get(versionId));
    if (!v) return null;
    return JSON.parse(v.snapshot);
  };

  function LocalStore(storage) {
    this.storage = storage;
    this.kind = 'localstorage';
  }
  LocalStore.prototype._read = function (key, fallback) {
    try {
      if (!this.storage) return fallback;
      var raw = this.storage.getItem(key);
      if (!raw) return fallback;
      var val = JSON.parse(raw);
      return val == null ? fallback : val;
    } catch (e) { return fallback; }
  };
  LocalStore.prototype._write = function (key, value) {
    try { if (!this.storage) return false; this.storage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  };
  LocalStore.prototype.saveProject = async function (project) {
    var projects = this._read('bokanProProjects', {});
    projects[project.id] = JSON.parse(JSON.stringify(project));
    if (!this._write('bokanProProjects', projects)) throw new Error('STORAGE_FULL');
    return { persistedAssets: false, assetCount: (project.assets || []).length };
  };
  LocalStore.prototype.loadProject = async function (id) {
    var projects = this._read('bokanProProjects', {});
    return projects[id] ? { project: projects[id], assets: {} } : null;
  };
  LocalStore.prototype.listProjects = async function () {
    var projects = this._read('bokanProProjects', {});
    return Object.keys(projects).map(function (k) { return projects[k]; })
      .sort(function (a, b) { return String(b.updatedAt).localeCompare(String(a.updatedAt)); });
  };
  LocalStore.prototype.deleteProject = async function (id) {
    var projects = this._read('bokanProProjects', {});
    delete projects[id];
    this._write('bokanProProjects', projects);
    var versions = this._read('bokanProVersions', []).filter(function (v) { return v.projectId !== id; });
    this._write('bokanProVersions', versions);
    return true;
  };
  LocalStore.prototype.saveVersion = async function (project, label) {
    var versions = this._read('bokanProVersions', []);
    var entry = {
      id: 'ver_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6),
      projectId: project.id, createdAt: new Date().toISOString(), label: label || 'Auto',
      snapshot: JSON.stringify(project)
    };
    versions.push(entry);
    var mine = versions.filter(function (v) { return v.projectId === project.id; })
      .sort(function (a, b) { return String(a.createdAt).localeCompare(String(b.createdAt)); });
    while (mine.length > 10) {
      var old = mine.shift();
      versions = versions.filter(function (v) { return v.id !== old.id; });
    }
    if (!this._write('bokanProVersions', versions)) throw new Error('STORAGE_FULL');
    return { id: entry.id, projectId: entry.projectId, createdAt: entry.createdAt, label: entry.label };
  };
  LocalStore.prototype.listVersions = async function (projectId) {
    return this._read('bokanProVersions', []).filter(function (v) { return v.projectId === projectId; })
      .sort(function (a, b) { return String(b.createdAt).localeCompare(String(a.createdAt)); })
      .map(function (v) { return { id: v.id, projectId: v.projectId, createdAt: v.createdAt, label: v.label }; });
  };
  LocalStore.prototype.restoreVersion = async function (versionId) {
    var v = this._read('bokanProVersions', []).find(function (x) { return x.id === versionId; });
    return v ? JSON.parse(v.snapshot) : null;
  };

  function createStore(options) {
    var o = options || {};
    var idb = o.indexedDB !== undefined ? o.indexedDB : (typeof indexedDB !== 'undefined' ? indexedDB : null);
    var storage = o.localStorage !== undefined ? o.localStorage : (typeof localStorage !== 'undefined' ? localStorage : null);
    if (idb) {
      try { return new IdbStore(idb); } catch (e) { /* fall through */ }
    }
    return new LocalStore(storage);
  }

  function debounce(fn, ms) {
    var timer = null;
    function wrapped() {
      var args = arguments, self = this;
      clearTimeout(timer);
      timer = setTimeout(function () { timer = null; fn.apply(self, args); }, ms || 500);
    }
    wrapped.cancel = function () { clearTimeout(timer); timer = null; };
    wrapped.pending = function () { return timer !== null; };
    return wrapped;
  }

  return { createStore: createStore, debounce: debounce, IdbStore: IdbStore, LocalStore: LocalStore };
});
