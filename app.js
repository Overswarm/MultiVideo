'use strict';

// ================================================================
// MultiVideo — app.js
// ================================================================

// -- Layout definitions -----------------------------------------------

const LAYOUTS = [
  { id: '1x1',              name: '1\u00d71',                   slots: 1  },
  { id: '1x2',              name: '1\u00d72 (stacked)',         slots: 2  },
  { id: '2x1',              name: '2\u00d71 (side by side)',    slots: 2  },
  { id: '2x2',              name: '2\u00d72 Grid',              slots: 4  },
  { id: '3x3',              name: '3\u00d73 Grid',              slots: 9  },
  { id: '4x4',              name: '4\u00d74 Grid',              slots: 16 },
  { id: 'top1-bot2',        name: '1 Top + 2 Bottom',          slots: 3  },
  { id: 'top1-bot3',        name: '1 Top + 3 Bottom',          slots: 4  },
  { id: 'top1-bot4',        name: '1 Top + 4 Bottom',          slots: 5  },
  { id: 'center-surround',  name: 'Center + Surround',         slots: 9  },
  { id: 'theater3',         name: 'Theater (3-pane)',           slots: 3  },
  { id: 'theater4',         name: 'Theater (4-pane)',           slots: 4  },
  { id: 'pip',              name: 'Picture-in-Picture',         slots: 2  },
];

// -- Application state ------------------------------------------------

const state = {
  videos: [],
  players: new Map(),
  layoutIndex: 3,
  rotationOffset: 0,
  autoCycle: { enabled: false, intervalSec: 30, jitterSec: 10 },
  cycleTimer: null,
  sidebarOpen: true,
  isFullscreen: false,
  allMuted: true,
  allPlaying: true,
  folder: null,   // { name, pool, deck, bad, dirHandle, recursive } when folder mode is on
};

// -- DOM references ---------------------------------------------------

const $ = (sel) => document.querySelector(sel);
const dom = {};

function cacheDom() {
  dom.app              = $('#app');
  dom.sidebar          = $('#sidebar');
  dom.collapseBtn      = $('#collapseBtn');
  dom.toggleSidebarBtn = $('#toggleSidebarBtn');
  dom.dropZone         = $('#dropZone');
  dom.pickFilesBtn     = $('#pickFilesBtn');
  dom.urlInput         = $('#urlInput');
  dom.addUrlBtn        = $('#addUrlBtn');
  dom.videoCount       = $('#videoCount');
  dom.videoList        = $('#videoList');
  dom.clearAllBtn      = $('#clearAllBtn');
  dom.layoutSelect     = $('#layoutSelect');
  dom.prevLayoutBtn    = $('#prevLayoutBtn');
  dom.nextLayoutBtn    = $('#nextLayoutBtn');
  dom.playAllBtn       = $('#playAllBtn');
  dom.pauseAllBtn      = $('#pauseAllBtn');
  dom.muteAllBtn       = $('#muteAllBtn');
  dom.unmuteAllBtn     = $('#unmuteAllBtn');
  dom.restartAllBtn    = $('#restartAllBtn');
  dom.autoCycleToggle  = $('#autoCycleToggle');
  dom.cycleIntervalInput = $('#cycleIntervalInput');
  dom.cycleJitterInput = $('#cycleJitterInput');
  dom.cycleStatus      = $('#cycleStatus');
  dom.fullscreenBtn    = $('#fullscreenBtn');
  dom.stage            = $('#stage');
  dom.emptyState       = $('#emptyState');
  dom.topBar           = $('#topBar');
  dom.presetNameInput  = $('#presetNameInput');
  dom.savePresetBtn    = $('#savePresetBtn');
  dom.presetList       = $('#presetList');
  dom.exportPresetsBtn = $('#exportPresetsBtn');
  dom.importPresetsBtn = $('#importPresetsBtn');
  dom.importFileInput  = $('#importFileInput');
  dom.toastStack       = $('#toastStack');
  dom.pickFolderBtn    = $('#pickFolderBtn');
  dom.folderInput      = $('#folderInput');
  dom.folderRecursive  = $('#folderRecursive');
  dom.folderStatus     = $('#folderStatus');
  dom.folderActions    = $('#folderActions');
  dom.folderShuffleBtn = $('#folderShuffleBtn');
  dom.folderStopBtn    = $('#folderStopBtn');
  dom.folderResumeBtn  = $('#folderResumeBtn');
}

// -- Utilities --------------------------------------------------------

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
}

function toast(msg, type = 'info', duration = 3000) {
  const el = document.createElement('div');
  el.className = 'toast ' + type;
  el.textContent = msg;
  dom.toastStack.appendChild(el);
  setTimeout(() => { if (el.parentNode) el.remove(); }, duration);
}

const hasFSA = typeof window.showOpenFilePicker === 'function';
const hasDirPicker = typeof window.showDirectoryPicker === 'function';
const VIDEO_EXT_RE = /\.(mp4|webm|ogg|ogv|mov|mkv|avi|m4v|wmv)$/i;

function isVideoFile(file) {
  return (file.type && file.type.startsWith('video/')) || VIDEO_EXT_RE.test(file.name);
}

function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// -- Time parsing -----------------------------------------------------

// Parses time strings like "1h2m3s", "2m30s", "90", "5m", or plain seconds
// Returns time in seconds, or 0 if no valid time found
function parseTimeParam(value) {
  if (!value) return 0;
  // Pure number (seconds)
  if (/^\d+$/.test(value)) return parseInt(value, 10);
  // XhYmZs format (any combination)
  let seconds = 0;
  const h = value.match(/(\d+)h/);
  const m = value.match(/(\d+)m/);
  const s = value.match(/(\d+)s/);
  if (h) seconds += parseInt(h[1], 10) * 3600;
  if (m) seconds += parseInt(m[1], 10) * 60;
  if (s) seconds += parseInt(s[1], 10);
  return seconds;
}

// Converts seconds to "XhYmZs" string for Twitch embed URLs
function secondsToHms(totalSec) {
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  let str = '';
  if (h) str += h + 'h';
  if (m) str += m + 'm';
  str += s + 's';
  return str;
}

// -- URL parsing ------------------------------------------------------

function parseVideoUrl(urlStr) {
  let url;
  try { url = new URL(urlStr); } catch { return null; }

  // YouTube
  if (url.hostname.includes('youtube.com') || url.hostname.includes('youtu.be')) {
    let videoId = null;
    if (url.hostname.includes('youtu.be')) {
      videoId = url.pathname.slice(1).split('/')[0];
    } else if (url.pathname.startsWith('/watch')) {
      videoId = url.searchParams.get('v');
    } else if (url.pathname.startsWith('/embed/')) {
      videoId = url.pathname.split('/embed/')[1]?.split(/[/?]/)[0];
    } else if (url.pathname.startsWith('/live/')) {
      videoId = url.pathname.split('/live/')[1]?.split(/[/?]/)[0];
    } else if (url.pathname.startsWith('/shorts/')) {
      videoId = url.pathname.split('/shorts/')[1]?.split(/[/?]/)[0];
    }
    if (videoId) {
      // Extract start time: ?t=90 or ?t=1m30s or &start=90
      const startTime = parseTimeParam(url.searchParams.get('t'))
                     || parseTimeParam(url.searchParams.get('start'))
                     || 0;
      const label = startTime ? ' @' + secondsToHms(startTime) : '';
      return { type: 'youtube', videoId, startTime, originalUrl: urlStr, name: 'YouTube: ' + videoId + label };
    }
  }

  // Twitch
  if (url.hostname.includes('twitch.tv')) {
    if (url.hostname === 'clips.twitch.tv') {
      const slug = url.pathname.slice(1).split('/')[0];
      if (slug) return { type: 'twitch', twitchInfo: { subtype: 'clip', value: slug }, startTime: 0, originalUrl: urlStr, name: 'Twitch clip: ' + slug };
    }
    if (url.pathname.startsWith('/videos/')) {
      const vodId = url.pathname.split('/videos/')[1]?.split(/[/?]/)[0];
      const startTime = parseTimeParam(url.searchParams.get('t')) || 0;
      const label = startTime ? ' @' + secondsToHms(startTime) : '';
      if (vodId) return { type: 'twitch', twitchInfo: { subtype: 'vod', value: vodId }, startTime, originalUrl: urlStr, name: 'Twitch VOD: ' + vodId + label };
    }
    const clipMatch = url.pathname.match(/\/[^/]+\/clip\/([^/?]+)/);
    if (clipMatch) {
      return { type: 'twitch', twitchInfo: { subtype: 'clip', value: clipMatch[1] }, startTime: 0, originalUrl: urlStr, name: 'Twitch clip: ' + clipMatch[1] };
    }
    const channel = url.pathname.slice(1).split('/')[0];
    if (channel) {
      return { type: 'twitch', twitchInfo: { subtype: 'channel', value: channel }, startTime: 0, originalUrl: urlStr, name: 'Twitch: ' + channel };
    }
  }

  // Direct video URL
  if (/\.(mp4|webm|ogg|mov|m4v)(\?|$)/i.test(url.pathname)) {
    return { type: 'direct-url', url: urlStr, startTime: 0, originalUrl: urlStr, name: url.pathname.split('/').pop() };
  }

  return null;
}

// -- IndexedDB --------------------------------------------------------

const DB_NAME = 'multivideo';
const DB_VERSION = 1;
let _dbInstance = null;

function openDB() {
  if (_dbInstance) return Promise.resolve(_dbInstance);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('presets'))     db.createObjectStore('presets',     { keyPath: 'id' });
      if (!db.objectStoreNames.contains('fileHandles')) db.createObjectStore('fileHandles', { keyPath: 'key' });
    };
    req.onsuccess = () => { _dbInstance = req.result; resolve(_dbInstance); };
    req.onerror   = () => reject(req.error);
  });
}

async function dbGetAll(storeName) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).getAll();
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function dbPut(storeName, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).put(value);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

async function dbDelete(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readwrite');
    const req = tx.objectStore(storeName).delete(key);
    req.onsuccess = () => resolve();
    req.onerror   = () => reject(req.error);
  });
}

async function dbGet(storeName, key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, 'readonly');
    const req = tx.objectStore(storeName).get(key);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

// -- Video item management --------------------------------------------

function makeVideoItem(item) {
  const videoItem = {
    id: uid(),
    type: item.type,
    name: item.name || 'Untitled',
    file: item.file || null,
    handleKey: item.handleKey || null,
    objectUrl: null,
    videoId: item.videoId || null,
    twitchInfo: item.twitchInfo || null,
    url: item.url || null,
    originalUrl: item.originalUrl || null,
    startTime: item.startTime || 0,
    fromFolder: !!item.fromFolder,
    folderEntry: item.folderEntry || null,
    initialMuted: item.initialMuted !== undefined ? item.initialMuted : true,
  };
  if (videoItem.file) {
    videoItem.objectUrl = URL.createObjectURL(videoItem.file);
  }
  return videoItem;
}

function disposeVideoItem(item) {
  const player = state.players.get(item.id);
  if (player) { player.destroy(); state.players.delete(item.id); }
  if (item.objectUrl) URL.revokeObjectURL(item.objectUrl);
}

function addVideoItem(item) {
  const videoItem = makeVideoItem(item);
  state.videos.push(videoItem);
  updateUI();
  // A manually added video takes a slot away from the random-folder fill
  if (state.folder) queueFolderSync();
  return videoItem;
}

function removeVideoItem(id) {
  const idx = state.videos.findIndex(v => v.id === id);
  if (idx < 0) return;
  const item = state.videos[idx];
  disposeVideoItem(item);
  state.videos.splice(idx, 1);
  if (state.rotationOffset >= state.videos.length) state.rotationOffset = 0;
  updateUI();
  if (state.folder) queueFolderSync();   // refill the freed slot
  if (state.autoCycle.enabled) startAutoCycle();
}

function moveVideoItem(id, direction) {
  const idx = state.videos.findIndex(v => v.id === id);
  const newIdx = idx + direction;
  if (newIdx < 0 || newIdx >= state.videos.length) return;
  [state.videos[idx], state.videos[newIdx]] = [state.videos[newIdx], state.videos[idx]];
  updateUI();
}

function clearAllVideos() {
  state.folder = null;
  for (const item of state.videos) disposeVideoItem(item);
  for (const [, player] of state.players) player.destroy();
  state.players.clear();
  state.videos = [];
  state.rotationOffset = 0;
  renderFolderStatus();
  updateUI();
}

// -- File picking -----------------------------------------------------

async function pickFiles() {
  if (hasFSA) {
    try {
      const handles = await window.showOpenFilePicker({
        multiple: true,
        types: [{
          description: 'Video files',
          accept: { 'video/*': ['.mp4','.webm','.ogg','.mov','.mkv','.avi','.m4v','.wmv'] },
        }],
      });
      for (const handle of handles) {
        const file = await handle.getFile();
        const handleKey = uid();
        await dbPut('fileHandles', { key: handleKey, handle });
        addVideoItem({ type: 'file', file, handleKey, name: file.name });
      }
    } catch (err) {
      if (err.name !== 'AbortError') toast('File picker error: ' + err.message, 'err');
    }
  } else {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = 'video/*';
    input.onchange = () => {
      for (const file of input.files) {
        addVideoItem({ type: 'file', file, name: file.name });
      }
    };
    input.click();
  }
}

function handleDrop(files) {
  const videoFiles = [...files].filter(isVideoFile);
  if (videoFiles.length === 0) {
    toast('No video files found in drop', 'warn');
    return;
  }
  for (const file of videoFiles) {
    addVideoItem({ type: 'file', file, name: file.name });
  }
  toast('Added ' + videoFiles.length + ' video(s)', 'ok');
}

// Handles a drop anywhere on the page.  Dropping a folder starts random
// folder mode; dropping files adds them (with persistent handles when the
// browser offers them, so they survive in presets).
async function handleDropEvent(e) {
  const dt = e.dataTransfer;
  if (!dt) return;
  const files = [...(dt.files || [])];
  const items = [...(dt.items || [])].filter(i => i.kind === 'file');

  // getAsFileSystemHandle must be called synchronously inside the event
  let handles = [];
  if (items.length && typeof items[0].getAsFileSystemHandle === 'function') {
    const pending = items.map(i => i.getAsFileSystemHandle().catch(() => null));
    handles = await Promise.all(pending);
  }

  const dir = handles.find(h => h && h.kind === 'directory');
  if (dir) { await openFolderHandle(dir); return; }

  const fileHandles = handles.filter(h => h && h.kind === 'file');
  if (fileHandles.length === 0 || fileHandles.length !== files.length) {
    if (files.length) handleDrop(files);
    return;
  }

  let added = 0;
  for (const handle of fileHandles) {
    try {
      const file = await handle.getFile();
      if (!isVideoFile(file)) continue;
      const handleKey = uid();
      await dbPut('fileHandles', { key: handleKey, handle }).catch(() => {});
      addVideoItem({ type: 'file', file, handleKey, name: file.name });
      added++;
    } catch {}
  }
  if (added) toast('Added ' + added + ' video(s)', 'ok');
  else toast('No video files found in drop', 'warn');
}

// -- Random folder mode -----------------------------------------------
//
// Pick a folder; the stage is filled with as many random videos from it as
// the current layout has slots.  When a video ends (or can't be played) it
// is swapped for another random one.  Videos are dealt from a shuffled
// deck, so nothing repeats until the whole folder has been shown.

async function collectFolderEntries(dirHandle, recursive, out = [], prefix = '') {
  for await (const entry of dirHandle.values()) {
    if (entry.kind === 'file') {
      if (VIDEO_EXT_RE.test(entry.name)) {
        out.push({ name: entry.name, path: prefix + entry.name, getFile: () => entry.getFile() });
      }
    } else if (recursive && entry.kind === 'directory') {
      try { await collectFolderEntries(entry, true, out, prefix + entry.name + '/'); } catch {}
    }
  }
  return out;
}

async function pickFolder() {
  if (!hasDirPicker) { dom.folderInput.click(); return; }
  try {
    const dirHandle = await window.showDirectoryPicker({ id: 'multivideo-folder', mode: 'read' });
    await openFolderHandle(dirHandle);
  } catch (err) {
    if (err.name !== 'AbortError') toast('Folder picker error: ' + err.message, 'err');
  }
}

async function openFolderHandle(dirHandle, recursive = dom.folderRecursive.checked) {
  toast('Scanning ' + dirHandle.name + '\u2026', 'info', 1500);
  let pool;
  try {
    pool = await collectFolderEntries(dirHandle, recursive);
  } catch (err) {
    toast('Could not read folder: ' + err.message, 'err');
    return false;
  }
  dbPut('fileHandles', { key: 'lastFolder', handle: dirHandle, name: dirHandle.name, recursive }).catch(() => {});
  return startFolderMode({ name: dirHandle.name, pool, dirHandle, recursive });
}

// Fallback for browsers without showDirectoryPicker (<input webkitdirectory>)
function openFolderFromInput(fileList) {
  const recursive = dom.folderRecursive.checked;
  const files = [...fileList].filter(f => {
    if (!isVideoFile(f)) return false;
    const depth = (f.webkitRelativePath || '').split('/').length;
    return recursive || depth <= 2;
  });
  const first = fileList[0];
  const name = first && first.webkitRelativePath ? first.webkitRelativePath.split('/')[0] : 'Folder';
  const pool = files.map(f => ({ name: f.name, path: f.webkitRelativePath || f.name, getFile: async () => f }));
  startFolderMode({ name, pool, dirHandle: null, recursive });
}

async function startFolderMode({ name, pool, dirHandle, recursive }) {
  if (pool.length === 0) {
    toast('No video files found in "' + name + '"', 'warn', 4000);
    return false;
  }
  removeFolderItems();
  state.folder = { name, pool, dirHandle, recursive, deck: [], bad: new Set() };
  renderFolderStatus();
  toast(name + ': ' + pool.length + ' video(s) found', 'ok');
  await queueFolderSync();
  return true;
}

function removeFolderItems() {
  const keep = [];
  for (const item of state.videos) {
    if (item.fromFolder) disposeVideoItem(item);
    else keep.push(item);
  }
  state.videos = keep;
  state.rotationOffset = 0;
}

function stopFolderMode() {
  if (!state.folder) return;
  state.folder = null;
  removeFolderItems();
  renderFolderStatus();
  updateUI();
}

function renderFolderStatus() {
  const f = state.folder;
  dom.folderActions.hidden = !f;
  if (f) {
    const bad = f.bad.size ? ' (' + f.bad.size + ' unplayable skipped)' : '';
    dom.folderStatus.textContent = '\uD83D\uDCC1 ' + f.name + ' \u2014 ' + f.pool.length + ' video(s)' + bad;
    dom.folderResumeBtn.hidden = true;
  } else {
    dom.folderStatus.textContent = '';
  }
}

// Deal the next entry from the shuffled deck, reshuffling when it runs out
function drawFolderEntry(f) {
  for (let pass = 0; pass < 2; pass++) {
    const showing = new Set(state.videos.filter(v => v.fromFolder).map(v => v.folderEntry));
    f.deck = f.deck.filter(e => !f.bad.has(e));
    if (f.deck.length) {
      // Prefer a video that isn't already on screen
      let i = f.deck.length - 1;
      while (i >= 0 && showing.has(f.deck[i])) i--;
      if (i < 0) i = f.deck.length - 1;
      return f.deck.splice(i, 1)[0];
    }
    const usable = f.pool.filter(e => !f.bad.has(e));
    if (usable.length === 0) return null;
    const fresh = usable.filter(e => !showing.has(e));
    f.deck = shuffle(fresh.length ? fresh : usable);
  }
  return null;
}

async function nextFolderSpec(f, initialMuted = true) {
  for (let attempts = 0; attempts <= f.pool.length; attempts++) {
    const entry = drawFolderEntry(f);
    if (!entry) return null;
    try {
      const file = await entry.getFile();
      return { type: 'file', file, name: entry.name, fromFolder: true, folderEntry: entry, initialMuted };
    } catch {
      f.bad.add(entry);   // deleted / unreadable
    }
  }
  return null;
}

// All folder mutations run one at a time through this chain, because
// reading files is async and "ended" events can arrive in bursts.
let _folderChain = Promise.resolve();
function folderTask(fn) {
  _folderChain = _folderChain.then(fn).catch(err => console.error('folder mode:', err));
  return _folderChain;
}

function queueFolderSync() {
  return folderTask(async () => {
    const f = state.folder;
    if (!f) return;
    const slots = LAYOUTS[state.layoutIndex].slots;
    const manual = state.videos.filter(v => !v.fromFolder).length;
    const target = Math.max(0, slots - manual);

    const folderItems = state.videos.filter(v => v.fromFolder);
    while (folderItems.length > target) {
      const extra = folderItems.pop();
      disposeVideoItem(extra);
      state.videos.splice(state.videos.indexOf(extra), 1);
    }

    let need = target - folderItems.length;
    while (need > 0) {
      const spec = await nextFolderSpec(f);
      if (state.folder !== f) return;
      if (!spec) break;
      state.videos.push(makeVideoItem(spec));
      need--;
    }
    if (state.rotationOffset >= state.videos.length) state.rotationOffset = 0;
    renderFolderStatus();
    updateUI();
    if (target > 0 && need === target && f.pool.every(e => f.bad.has(e))) {
      toast('None of the videos in "' + f.name + '" can be played by this browser', 'warn', 6000);
    }
  });
}

// Swap one folder video for a fresh random one, keeping its slot
function replaceFolderItem(id, markBad = false) {
  return folderTask(async () => {
    const f = state.folder;
    const old = state.videos.find(v => v.id === id);
    if (!f || !old || !old.fromFolder) return;
    if (markBad) f.bad.add(old.folderEntry);

    const oldPlayer = state.players.get(id);
    const muted = oldPlayer && oldPlayer.element ? oldPlayer.element.muted !== false : true;
    const spec = await nextFolderSpec(f, muted);

    const idx = state.videos.findIndex(v => v.id === id);
    if (state.folder !== f || idx < 0) return;
    disposeVideoItem(old);
    if (spec) state.videos[idx] = makeVideoItem(spec);
    else state.videos.splice(idx, 1);
    if (state.rotationOffset >= state.videos.length) state.rotationOffset = 0;
    renderFolderStatus();
    updateUI();
  });
}

function reshuffleFolder() {
  if (!state.folder) return;
  removeFolderItems();
  state.folder.deck = [];
  queueFolderSync();
}

async function resumeLastFolder() {
  const record = await dbGet('fileHandles', 'lastFolder').catch(() => null);
  if (!record || !record.handle) return;
  try {
    let perm = await record.handle.queryPermission({ mode: 'read' });
    if (perm !== 'granted') perm = await record.handle.requestPermission({ mode: 'read' });
    if (perm !== 'granted') { toast('Permission to read the folder was not granted', 'warn'); return; }
    dom.folderRecursive.checked = record.recursive !== false;
    await openFolderHandle(record.handle, record.recursive !== false);
  } catch (err) {
    toast('Could not reopen folder: ' + err.message, 'err');
  }
}

// -- SDK loaders ------------------------------------------------------

let _ytAPIPromise = null;
function loadYouTubeAPI() {
  if (_ytAPIPromise) return _ytAPIPromise;
  if (window.YT && window.YT.Player) return Promise.resolve();
  _ytAPIPromise = new Promise((resolve, reject) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => {
      if (prev) prev();
      resolve();
    };
    const tag = document.createElement('script');
    tag.src = 'https://www.youtube.com/iframe_api';
    tag.onerror = () => reject(new Error('Failed to load YouTube API'));
    document.head.appendChild(tag);
    setTimeout(() => reject(new Error('YouTube API load timeout')), 15000);
  });
  return _ytAPIPromise;
}

// -- Player creation --------------------------------------------------

function getOrCreatePlayer(videoItem) {
  if (state.players.has(videoItem.id)) return state.players.get(videoItem.id);

  let player;

  switch (videoItem.type) {
    case 'file':
    case 'direct-url': {
      const video = document.createElement('video');
      video.src = videoItem.objectUrl || videoItem.url || videoItem.originalUrl;
      video.autoplay = true;
      video.muted = videoItem.initialMuted !== false;
      video.loop = !videoItem.fromFolder;
      video.playsInline = true;
      video.preload = 'auto';
      const fileStartTime = videoItem.startTime || 0;
      if (fileStartTime > 0) {
        video.addEventListener('loadedmetadata', () => { video.currentTime = fileStartTime; }, { once: true });
      }
      if (videoItem.fromFolder) {
        // Random folder mode: swap in a new video when this one finishes,
        // and silently skip files the browser can't decode.
        video.addEventListener('ended', () => replaceFolderItem(videoItem.id), { once: true });
        video.addEventListener('error', () => replaceFolderItem(videoItem.id, true), { once: true });
      } else {
        video.addEventListener('error', () => {
          const isWmv = /\.wmv$/i.test(videoItem.name || '');
          const hint = isWmv ? ' (Chrome does not support WMV \u2014 try converting to MP4)' : ' (unsupported format or codec)';
          toast('Cannot play: ' + videoItem.name + hint, 'warn', 6000);
        });
      }
      player = {
        play()    { video.play().catch(() => {}); },
        pause()   { video.pause(); },
        mute()    { video.muted = true; },
        unmute()  { video.muted = false; },
        restart() { video.currentTime = fileStartTime; video.play().catch(() => {}); },
        prepareRestart() {
          return new Promise(resolve => {
            video.pause();
            video.currentTime = fileStartTime;
            video.addEventListener('seeked', () => resolve(), { once: true });
            setTimeout(resolve, 2000);
          });
        },
        destroy() { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); },
        element: video,
        type: 'local',
      };
      break;
    }

    case 'youtube': {
      // Use the official YouTube IFrame Player API for reliable control
      const wrapper = document.createElement('div');
      wrapper.style.cssText = 'width:100%;height:100%;background:#000;';
      const target = document.createElement('div');
      const divId = 'yt-' + uid();
      target.id = divId;
      wrapper.appendChild(target);

      const vid = videoItem.videoId;
      const ytStart = videoItem.startTime || 0;
      let ytPlayer = null;
      let ready = false;
      let initialSeekDone = false;
      let pendingCmds = [];

      const whenReady = (fn) => {
        if (ready && ytPlayer) fn(ytPlayer);
        else pendingCmds.push(fn);
      };

      const styleIframe = () => {
        const iframe = wrapper.querySelector('iframe');
        if (iframe) {
          iframe.style.width = '100%';
          iframe.style.height = '100%';
          iframe.style.border = '0';
        }
      };

      const tryInit = () => {
        loadYouTubeAPI().then(() => {
          if (!document.getElementById(divId)) {
            setTimeout(tryInit, 250);
            return;
          }
          ytPlayer = new YT.Player(divId, {
            videoId: vid,
            width: '100%',
            height: '100%',
            playerVars: {
              autoplay: 1,
              mute: 1,
              start: ytStart,
              enablejsapi: 1,
              playsinline: 1,
              rel: 0,
              modestbranding: 1,
            },
            events: {
              onReady: () => {
                ready = true;
                styleIframe();
                if (ytStart > 0) {
                  ytPlayer.seekTo(ytStart, true);
                  ytPlayer.playVideo();
                }
                for (const fn of pendingCmds) fn(ytPlayer);
                pendingCmds = [];
              },
              onStateChange: (event) => {
                if (!initialSeekDone && event.data === 1 && ytStart > 0) {
                  initialSeekDone = true;
                  ytPlayer.seekTo(ytStart, true);
                }
              },
            },
          });
        }).catch(err => {
          toast('YouTube API: ' + err.message, 'err');
        });
      };
      tryInit();

      player = {
        play()    { whenReady(p => p.playVideo()); },
        pause()   { whenReady(p => p.pauseVideo()); },
        mute()    { whenReady(p => p.mute()); },
        unmute()  { whenReady(p => p.unMute()); },
        restart() {
          whenReady(p => {
            initialSeekDone = true;
            p.seekTo(ytStart, true);
            p.playVideo();
          });
        },
        prepareRestart() {
          return new Promise(resolve => {
            whenReady(p => {
              initialSeekDone = true;
              p.seekTo(ytStart, true);
              p.pauseVideo();
              setTimeout(resolve, 500);
            });
            setTimeout(resolve, 5000);
          });
        },
        destroy() {
          pendingCmds = [];
          if (ytPlayer && ytPlayer.destroy) try { ytPlayer.destroy(); } catch {}
          wrapper.remove();
        },
        element: wrapper,
        type: 'youtube',
      };
      break;
    }

    case 'twitch': {
      const info = videoItem.twitchInfo;
      const twitchStart = videoItem.startTime || 0;

      // Each Twitch player lives inside its own twitch-wrapper.html iframe.
      // The wrapper loads the Twitch Player SDK in an isolated browsing
      // context, which prevents the cross-embed autoplay interference that
      // happens when multiple Twitch players share the same page.  We
      // communicate with the wrapper via postMessage for play/pause/mute.
      const buildWrapperSrc = (autoplay) => {
        let src = 'twitch-wrapper.html'
                + '?type='     + encodeURIComponent(info.subtype)
                + '&value='    + encodeURIComponent(info.value)
                + '&autoplay=' + (autoplay ? 'true' : 'false');
        if (twitchStart > 0) src += '&time=' + secondsToHms(twitchStart);
        return src;
      };

      const makeWrapper = (autoplay) => {
        const f = document.createElement('iframe');
        f.allow = 'autoplay; encrypted-media; fullscreen';
        f.setAttribute('allowfullscreen', '');
        f.setAttribute('frameborder', '0');
        // Defer the src until after the iframe is in the DOM and laid
        // out — Twitch refuses to autoplay if the player is "not visible"
        // (zero size) when its SDK initialises.
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            if (!f.src || f.src === 'about:blank') {
              f.src = buildWrapperSrc(autoplay);
            }
          });
        });
        return f;
      };

      let iframe = makeWrapper(true);
      let needsRebuild = false;

      const sendCmd = (cmd) => {
        try { iframe.contentWindow.postMessage({ mvCmd: cmd }, '*'); } catch {}
      };

      player = {
        play() {
          if (needsRebuild) {
            needsRebuild = false;
            const old = iframe;
            iframe = makeWrapper(true);
            if (old.parentNode) old.parentNode.replaceChild(iframe, old);
            player.element = iframe;
          } else {
            sendCmd('play');
          }
        },
        pause()  { sendCmd('pause'); },
        mute()   { sendCmd('mute'); },
        unmute() { sendCmd('unmute'); },
        restart() {
          const old = iframe;
          iframe = makeWrapper(true);
          if (old.parentNode) old.parentNode.replaceChild(iframe, old);
          player.element = iframe;
        },
        prepareRestart() {
          return new Promise(resolve => {
            iframe.src = 'about:blank';
            needsRebuild = true;
            resolve();
          });
        },
        destroy() { iframe.src = ''; iframe.remove(); },
        element: iframe,
        type: 'twitch',
      };
      break;
    }

    default:
      return null;
  }

  state.players.set(videoItem.id, player);
  return player;
}

// -- Hidden container for off-screen players --------------------------

let _hiddenContainer = null;

function getHiddenContainer() {
  if (!_hiddenContainer) {
    _hiddenContainer = document.createElement('div');
    _hiddenContainer.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden;pointer-events:none;opacity:0;';
    document.body.appendChild(_hiddenContainer);
  }
  return _hiddenContainer;
}

// -- Rendering --------------------------------------------------------

function updateUI() {
  renderVideoList();
  renderStage();
  dom.videoCount.textContent = state.videos.length;
  dom.app.classList.toggle('has-videos', state.videos.length > 0);
}

function renderVideoList() {
  dom.videoList.innerHTML = '';
  state.videos.forEach((item, idx) => {
    const li = document.createElement('li');

    const typeSpan = document.createElement('span');
    typeSpan.className = 'vi-type ' + (item.type === 'direct-url' ? 'file' : item.type);
    typeSpan.textContent = item.type === 'direct-url' ? 'URL' : item.type;

    const nameSpan = document.createElement('span');
    nameSpan.className = 'vi-name';
    nameSpan.textContent = item.name;
    nameSpan.title = item.name;

    const actions = document.createElement('span');
    actions.className = 'vi-actions';

    if (idx > 0) {
      const upBtn = document.createElement('button');
      upBtn.className = 'icon-btn';
      upBtn.title = 'Move up';
      upBtn.textContent = '\u25B2';
      upBtn.onclick = () => moveVideoItem(item.id, -1);
      actions.appendChild(upBtn);
    }
    if (idx < state.videos.length - 1) {
      const downBtn = document.createElement('button');
      downBtn.className = 'icon-btn';
      downBtn.title = 'Move down';
      downBtn.textContent = '\u25BC';
      downBtn.onclick = () => moveVideoItem(item.id, 1);
      actions.appendChild(downBtn);
    }

    const removeBtn = document.createElement('button');
    removeBtn.className = 'icon-btn';
    removeBtn.title = 'Remove';
    removeBtn.textContent = '\u2715';
    removeBtn.onclick = () => removeVideoItem(item.id);
    actions.appendChild(removeBtn);

    li.appendChild(typeSpan);
    li.appendChild(nameSpan);
    li.appendChild(actions);
    dom.videoList.appendChild(li);
  });
}

function renderStage() {
  const layout = LAYOUTS[state.layoutIndex];
  dom.stage.setAttribute('data-layout', layout.id);

  const n = state.videos.length;
  if (n === 0) {
    for (const [, player] of state.players) {
      if (player.element.parentNode !== getHiddenContainer()) {
        getHiddenContainer().appendChild(player.element);
      }
    }
    while (dom.stage.firstChild) dom.stage.removeChild(dom.stage.firstChild);
    return;
  }

  const slotCount = Math.min(layout.slots, n);

  // Determine which videos are visible in current rotation
  const visibleItems = [];
  const visibleIds = new Set();
  for (let i = 0; i < slotCount; i++) {
    const videoIdx = (state.rotationOffset + i) % n;
    const item = state.videos[videoIdx];
    visibleItems.push(item);
    visibleIds.add(item.id);
  }

  // Index existing slots by their video ID so we can re-use them
  const existingSlots = new Map();
  for (const slot of Array.from(dom.stage.children)) {
    const id = slot.dataset.videoId;
    if (id) existingSlots.set(id, slot);
  }

  // Move only NON-visible players to the hidden container.  Visible
  // players keep their iframes in their slots — important for Twitch,
  // whose embeds pause themselves the moment they detect they aren't
  // visible (zero size, opacity:0, etc).
  for (const [id, player] of state.players) {
    if (!visibleIds.has(id) && player.element.parentNode !== getHiddenContainer()) {
      getHiddenContainer().appendChild(player.element);
    }
  }

  // Build (or reuse) slots in the order dictated by the current layout
  for (const item of visibleItems) {
    let slot = existingSlots.get(item.id);
    if (!slot) {
      slot = document.createElement('div');
      slot.className = 'vid-slot';
      slot.dataset.videoId = item.id;

      const player = getOrCreatePlayer(item);
      if (!player) continue;

      slot.appendChild(player.element);

      const overlay = document.createElement('div');
      overlay.className = 'slot-overlay';

      const header = document.createElement('div');
      header.className = 'slot-header';
      const title = document.createElement('span');
      title.className = 'slot-title';
      title.textContent = item.name;
      header.appendChild(title);

      const footer = document.createElement('div');
      footer.className = 'slot-footer';

      const soloBtn = document.createElement('button');
      soloBtn.textContent = '\uD83D\uDD09 Solo audio';
      soloBtn.onclick = () => {
        for (const [otherId, otherPlayer] of state.players) {
          if (otherId === item.id) otherPlayer.unmute();
          else otherPlayer.mute();
        }
        state.allMuted = false;
        toast('Audio: ' + item.name, 'ok');
      };
      footer.appendChild(soloBtn);

      const ppBtn = document.createElement('button');
      ppBtn.textContent = '\u23EF';
      ppBtn.title = 'Play / Pause';
      ppBtn.onclick = () => {
        const el = player.element;
        if (el.paused !== undefined) {
          el.paused ? player.play() : player.pause();
        }
      };
      footer.appendChild(ppBtn);

      if (item.fromFolder) {
        const nextBtn = document.createElement('button');
        nextBtn.textContent = '\u23ED Next';
        nextBtn.title = 'Swap for another random video';
        nextBtn.onclick = () => replaceFolderItem(item.id);
        footer.appendChild(nextBtn);
      }

      overlay.appendChild(header);
      overlay.appendChild(footer);
      slot.appendChild(overlay);
    }

    // appendChild moves the slot if it's already a child — preserves
    // the iframe inside without ever detaching it from the document
    dom.stage.appendChild(slot);
  }

  // Remove any stale slots whose video is no longer visible
  for (const [id, slot] of existingSlots) {
    if (!visibleIds.has(id)) slot.remove();
  }
}

// -- Global controls --------------------------------------------------

function playAll() {
  for (const [, p] of state.players) p.play();
  state.allPlaying = true;
}

function pauseAll() {
  for (const [, p] of state.players) p.pause();
  state.allPlaying = false;
}

function muteAll() {
  for (const [, p] of state.players) p.mute();
  state.allMuted = true;
}

function unmuteAll() {
  for (const [, p] of state.players) p.unmute();
  state.allMuted = false;
}

async function restartAll() {
  // Phase 1: Prepare all players (seek + pause, or blank Twitch wrappers)
  toast('Syncing...', 'info', 2000);
  const promises = [];
  for (const [, p] of state.players) {
    promises.push(p.prepareRestart());
  }
  await Promise.allSettled(promises);

  // Phase 2: Play all simultaneously.  YouTube/local resume instantly;
  // Twitch wrappers reload (each wrapper is its own isolated context, so
  // they no longer fight over autoplay).
  for (const [, p] of state.players) p.play();
  state.allPlaying = true;
}

// -- Layout switching -------------------------------------------------

function setLayout(index) {
  state.layoutIndex = ((index % LAYOUTS.length) + LAYOUTS.length) % LAYOUTS.length;
  dom.layoutSelect.value = state.layoutIndex;
  state.rotationOffset = 0;
  renderStage();
  if (state.folder) queueFolderSync();   // more / fewer slots to fill
  if (state.autoCycle.enabled) startAutoCycle();
}

function nextLayout() { setLayout(state.layoutIndex + 1); }
function prevLayout() { setLayout(state.layoutIndex - 1); }

// -- Auto-cycle -------------------------------------------------------

function startAutoCycle() {
  stopAutoCycle();
  if (!state.autoCycle.enabled) return;

  const layout = LAYOUTS[state.layoutIndex];
  if (state.videos.length <= layout.slots) {
    dom.cycleStatus.textContent = '(all visible)';
    return;
  }

  scheduleCycleTick();
  dom.cycleStatus.textContent = 'cycling\u2026';
}

function stopAutoCycle() {
  if (state.cycleTimer) { clearTimeout(state.cycleTimer); state.cycleTimer = null; }
  dom.cycleStatus.textContent = '';
}

function scheduleCycleTick() {
  const base   = state.autoCycle.intervalSec;
  const jitter = state.autoCycle.jitterSec;
  const delay  = Math.max(1000, (base + (Math.random() * 2 - 1) * jitter) * 1000);

  state.cycleTimer = setTimeout(() => {
    advanceCycle();
    scheduleCycleTick();
  }, delay);
}

function advanceCycle() {
  if (state.videos.length === 0) return;
  state.rotationOffset = (state.rotationOffset + 1) % state.videos.length;
  renderStage();
}

// -- Fullscreen -------------------------------------------------------

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen().then(() => {
      state.isFullscreen = true;
      dom.app.classList.add('fullscreen-mode');
    }).catch(err => toast('Fullscreen error: ' + err.message, 'err'));
  } else {
    document.exitFullscreen();
  }
}

document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement) {
    state.isFullscreen = false;
    dom.app.classList.remove('fullscreen-mode');
  }
});

// -- Presets ----------------------------------------------------------

async function savePreset(name) {
  if (!name.trim()) { toast('Enter a preset name', 'warn'); return; }

  const preset = {
    id: uid(),
    name: name.trim(),
    createdAt: new Date().toISOString(),
    layoutIndex: state.layoutIndex,
    autoCycle: { ...state.autoCycle },
    items: state.videos.filter(v => !v.fromFolder).map(v => {
      const base = { type: v.type, name: v.name, startTime: v.startTime || 0 };
      if (v.type === 'file')       { base.handleKey = v.handleKey; base.fileName = v.name; }
      if (v.type === 'youtube')    { base.videoId = v.videoId; base.originalUrl = v.originalUrl; }
      if (v.type === 'twitch')     { base.twitchInfo = v.twitchInfo; base.originalUrl = v.originalUrl; }
      if (v.type === 'direct-url') { base.url = v.url || v.originalUrl; base.originalUrl = v.originalUrl; }
      return base;
    }),
  };

  if (state.folder) {
    preset.folder = { name: state.folder.name, recursive: state.folder.recursive };
    if (state.folder.dirHandle) {
      preset.folder.handleKey = uid();
      await dbPut('fileHandles', { key: preset.folder.handleKey, handle: state.folder.dirHandle }).catch(() => {});
    }
  }

  await dbPut('presets', preset);
  toast('Saved preset: ' + name, 'ok');
  dom.presetNameInput.value = '';
  renderPresetList();
}

async function loadPreset(id) {
  const preset = await dbGet('presets', id);
  if (!preset) { toast('Preset not found', 'err'); return; }

  clearAllVideos();

  // Restore layout
  state.layoutIndex = preset.layoutIndex ?? 3;
  dom.layoutSelect.value = state.layoutIndex;

  // Restore auto-cycle settings
  if (preset.autoCycle) {
    state.autoCycle = { ...preset.autoCycle };
    dom.autoCycleToggle.checked   = state.autoCycle.enabled;
    dom.cycleIntervalInput.value  = state.autoCycle.intervalSec;
    dom.cycleJitterInput.value    = state.autoCycle.jitterSec;
  }

  // Restore video items
  let filesMissing = 0;
  for (const item of preset.items) {
    if (item.type === 'file') {
      // Attempt to restore from File System Access handle
      if (item.handleKey && hasFSA) {
        const record = await dbGet('fileHandles', item.handleKey);
        if (record?.handle) {
          try {
            let perm = await record.handle.queryPermission({ mode: 'read' });
            if (perm === 'prompt') perm = await record.handle.requestPermission({ mode: 'read' });
            if (perm === 'granted') {
              const file = await record.handle.getFile();
              addVideoItem({ type: 'file', file, handleKey: item.handleKey, name: file.name, startTime: item.startTime || 0 });
              continue;
            }
          } catch {}
        }
      }
      filesMissing++;
    } else if (item.type === 'youtube') {
      addVideoItem({ type: 'youtube', videoId: item.videoId, startTime: item.startTime || 0, originalUrl: item.originalUrl, name: item.name });
    } else if (item.type === 'twitch') {
      addVideoItem({ type: 'twitch', twitchInfo: item.twitchInfo, startTime: item.startTime || 0, originalUrl: item.originalUrl, name: item.name });
    } else if (item.type === 'direct-url') {
      addVideoItem({ type: 'direct-url', url: item.url, startTime: item.startTime || 0, originalUrl: item.originalUrl, name: item.name });
    }
  }

  if (filesMissing > 0) {
    toast(filesMissing + ' local file(s) need re-adding (permission expired)', 'warn', 5000);
  }

  // Restore random-folder mode
  if (preset.folder) {
    let restored = false;
    const record = preset.folder.handleKey ? await dbGet('fileHandles', preset.folder.handleKey).catch(() => null) : null;
    if (record && record.handle) {
      try {
        let perm = await record.handle.queryPermission({ mode: 'read' });
        if (perm !== 'granted') perm = await record.handle.requestPermission({ mode: 'read' });
        if (perm === 'granted') {
          dom.folderRecursive.checked = preset.folder.recursive !== false;
          restored = await openFolderHandle(record.handle, preset.folder.recursive !== false);
        }
      } catch {}
    }
    if (!restored) toast('Choose the folder "' + preset.folder.name + '" again to resume random mode', 'warn', 6000);
  }

  // Apply layout after items are loaded
  renderStage();
  if (state.autoCycle.enabled) startAutoCycle();
  toast('Loaded preset: ' + preset.name, 'ok');
}

async function deletePreset(id) {
  await dbDelete('presets', id);
  toast('Preset deleted', 'ok');
  renderPresetList();
}

async function exportAllPresets() {
  const presets = await dbGetAll('presets');
  if (presets.length === 0) { toast('No presets to export', 'warn'); return; }

  const exportData = presets.map(p => ({
    ...p,
    items: p.items.map(i => { const c = { ...i }; delete c.handleKey; return c; }),
    ...(p.folder ? { folder: { name: p.folder.name, recursive: p.folder.recursive } } : {}),
  }));

  const blob = new Blob([JSON.stringify(exportData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'multivideo-presets.json';
  a.click();
  URL.revokeObjectURL(a.href);
  toast('Exported ' + presets.length + ' preset(s)', 'ok');
}

async function importPresets(file) {
  try {
    const text = await file.text();
    const data = JSON.parse(text);
    if (!Array.isArray(data)) throw new Error('Expected a JSON array');
    let count = 0;
    for (const preset of data) {
      if (preset.name && preset.items) {
        preset.id = uid();
        await dbPut('presets', preset);
        count++;
      }
    }
    toast('Imported ' + count + ' preset(s)', 'ok');
    renderPresetList();
  } catch (err) {
    toast('Import failed: ' + err.message, 'err');
  }
}

async function renderPresetList() {
  const presets = await dbGetAll('presets');
  dom.presetList.innerHTML = '';

  if (presets.length === 0) {
    const li = document.createElement('li');
    li.style.color = 'var(--text-faint)';
    li.style.justifyContent = 'center';
    li.textContent = 'No saved presets';
    dom.presetList.appendChild(li);
    return;
  }

  presets.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));

  for (const preset of presets) {
    const li = document.createElement('li');

    const nameSpan = document.createElement('span');
    nameSpan.className = 'pr-name';
    nameSpan.textContent = preset.name;
    nameSpan.title = preset.items.length + ' video(s) \u2014 ' + (LAYOUTS[preset.layoutIndex]?.name || '?') + ' layout';

    const metaSpan = document.createElement('span');
    metaSpan.className = 'pr-meta';
    metaSpan.textContent = preset.items.length + 'v';

    const actions = document.createElement('span');
    actions.className = 'pr-actions';

    const loadBtn = document.createElement('button');
    loadBtn.className = 'icon-btn';
    loadBtn.title = 'Load preset';
    loadBtn.textContent = '\u25B6';
    loadBtn.onclick = () => loadPreset(preset.id);

    const delBtn = document.createElement('button');
    delBtn.className = 'icon-btn';
    delBtn.title = 'Delete preset';
    delBtn.textContent = '\u2715';
    delBtn.onclick = () => deletePreset(preset.id);

    actions.appendChild(loadBtn);
    actions.appendChild(delBtn);
    li.appendChild(nameSpan);
    li.appendChild(metaSpan);
    li.appendChild(actions);
    dom.presetList.appendChild(li);
  }
}

// -- Sidebar toggle ---------------------------------------------------

function toggleSidebar() {
  state.sidebarOpen = !state.sidebarOpen;
  dom.app.classList.toggle('sidebar-collapsed', !state.sidebarOpen);
  dom.app.classList.toggle('sidebar-open', state.sidebarOpen);
}

// -- Add URL ----------------------------------------------------------

function addUrl() {
  const urlStr = dom.urlInput.value.trim();
  if (!urlStr) return;
  const parsed = parseVideoUrl(urlStr);
  if (!parsed) {
    toast('Unsupported URL. Supported: YouTube, Twitch, or direct video links (.mp4, .webm, etc.)', 'warn', 4000);
    return;
  }
  addVideoItem(parsed);
  dom.urlInput.value = '';
  toast('Added: ' + parsed.name, 'ok');
}

// -- Keyboard shortcuts -----------------------------------------------

function handleKeydown(e) {
  const tag = e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

  switch (e.key.toLowerCase()) {
    case ' ':
      e.preventDefault();
      state.allPlaying ? pauseAll() : playAll();
      break;
    case 'm':
      e.preventDefault();
      state.allMuted ? unmuteAll() : muteAll();
      break;
    case 'l':
      e.preventDefault();
      nextLayout();
      break;
    case 'f':
      e.preventDefault();
      toggleFullscreen();
      break;
    case 'c':
      e.preventDefault();
      toggleSidebar();
      break;
    case 'r':
      if (e.ctrlKey || e.metaKey || !state.folder) break;
      e.preventDefault();
      reshuffleFolder();
      break;
    case 'escape':
      if (state.isFullscreen) document.exitFullscreen();
      break;
  }
}

// -- Initialisation ---------------------------------------------------

function init() {
  cacheDom();

  // Populate layout dropdown
  LAYOUTS.forEach((layout, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = layout.name + ' (' + layout.slots + ' slot' + (layout.slots > 1 ? 's' : '') + ')';
    dom.layoutSelect.appendChild(opt);
  });
  dom.layoutSelect.value = state.layoutIndex;

  // -- Wire up events -------------------------------------------------

  dom.collapseBtn.addEventListener('click', toggleSidebar);
  dom.toggleSidebarBtn.addEventListener('click', toggleSidebar);
  dom.pickFilesBtn.addEventListener('click', pickFiles);
  dom.addUrlBtn.addEventListener('click', addUrl);
  dom.urlInput.addEventListener('keydown', e => { if (e.key === 'Enter') addUrl(); });
  dom.clearAllBtn.addEventListener('click', clearAllVideos);

  dom.layoutSelect.addEventListener('change', () => setLayout(+dom.layoutSelect.value));
  dom.prevLayoutBtn.addEventListener('click', prevLayout);
  dom.nextLayoutBtn.addEventListener('click', nextLayout);

  dom.playAllBtn.addEventListener('click', playAll);
  dom.pauseAllBtn.addEventListener('click', pauseAll);
  dom.muteAllBtn.addEventListener('click', muteAll);
  dom.unmuteAllBtn.addEventListener('click', unmuteAll);
  dom.restartAllBtn.addEventListener('click', restartAll);

  dom.autoCycleToggle.addEventListener('change', () => {
    state.autoCycle.enabled = dom.autoCycleToggle.checked;
    if (state.autoCycle.enabled) startAutoCycle(); else stopAutoCycle();
  });
  dom.cycleIntervalInput.addEventListener('change', () => {
    state.autoCycle.intervalSec = Math.max(5, +dom.cycleIntervalInput.value || 30);
    dom.cycleIntervalInput.value = state.autoCycle.intervalSec;
    if (state.autoCycle.enabled) startAutoCycle();
  });
  dom.cycleJitterInput.addEventListener('change', () => {
    state.autoCycle.jitterSec = Math.max(0, +dom.cycleJitterInput.value || 10);
    dom.cycleJitterInput.value = state.autoCycle.jitterSec;
    if (state.autoCycle.enabled) startAutoCycle();
  });

  dom.fullscreenBtn.addEventListener('click', toggleFullscreen);

  dom.savePresetBtn.addEventListener('click', () => savePreset(dom.presetNameInput.value));
  dom.presetNameInput.addEventListener('keydown', e => {
    if (e.key === 'Enter') savePreset(dom.presetNameInput.value);
  });
  dom.exportPresetsBtn.addEventListener('click', exportAllPresets);
  dom.importPresetsBtn.addEventListener('click', () => dom.importFileInput.click());
  dom.importFileInput.addEventListener('change', () => {
    if (dom.importFileInput.files[0]) importPresets(dom.importFileInput.files[0]);
    dom.importFileInput.value = '';
  });

  // -- Drag & drop ----------------------------------------------------

  dom.dropZone.addEventListener('dragover', e => {
    e.preventDefault();
    dom.dropZone.classList.add('drag-active');
  });
  dom.dropZone.addEventListener('dragleave', () => dom.dropZone.classList.remove('drag-active'));
  dom.dropZone.addEventListener('drop', () => dom.dropZone.classList.remove('drag-active'));

  // One drop handler for the whole page.  (There used to be a second one
  // on the drop zone as well, so a drop there bubbled up and every file
  // was added twice.)
  document.body.addEventListener('dragover', e => e.preventDefault());
  document.body.addEventListener('drop', e => {
    e.preventDefault();
    handleDropEvent(e);
  });

  // -- Random folder mode ---------------------------------------------

  dom.pickFolderBtn.addEventListener('click', pickFolder);
  dom.folderInput.addEventListener('change', () => {
    if (dom.folderInput.files.length) openFolderFromInput(dom.folderInput.files);
    dom.folderInput.value = '';
  });
  dom.folderShuffleBtn.addEventListener('click', reshuffleFolder);
  dom.folderStopBtn.addEventListener('click', stopFolderMode);
  dom.folderResumeBtn.addEventListener('click', resumeLastFolder);
  if (hasDirPicker) {
    dbGet('fileHandles', 'lastFolder').then(record => {
      if (record && record.handle && !state.folder) {
        dom.folderResumeBtn.textContent = '\u21BA Reopen "' + (record.name || record.handle.name) + '"';
        dom.folderResumeBtn.hidden = false;
      }
    }).catch(() => {});
  }

  // -- Keyboard -------------------------------------------------------

  document.addEventListener('keydown', handleKeydown);

  // -- Initial render -------------------------------------------------

  renderPresetList();
  updateUI();

  if (!hasFSA) {
    toast('This browser cannot remember local files between sessions (use Chrome or Edge)', 'warn', 5000);
  }
  if (location.protocol === 'file:') {
    dom.urlInput.placeholder = 'YouTube / Twitch need http:// (see README)';
  }
}

init();
