/**
 * setting-dashboard-background — Settings › Background: a per-device picture behind the work area.
 *
 * Source: C-12 Accommodation-DASH `main` (2026-11-25) — `BG_PRESETS`, `bgFile()`, `setBg()`, `cycleBg()`,
 * `bgCardHtml()`, the early <head> restore script, and the "My image" uploads (`addCustomBgFile`,
 * `removeCustomBgById`, IndexedDB store, darken slider). Artwork comes from D-03 (see sync-from-d03.mjs).
 *
 * The pick is one attribute: <html data-bg="<id>">. '' = Plain. 'custom' = one of the user's own uploads.
 */

export const CUSTOM_ID = 'custom';
export const CUSTOM_MAX = 8;                       // C-12 CUSTOM_BG_MAX
export const CUSTOM_MAX_BYTES = 10 * 1024 * 1024;  // C-12 CUSTOM_BG_MAX_BYTES
export const CUSTOM_TYPES = /^image\/(jpeg|png|webp)$/;
export const DIM_MAX = 60;

/** Verbatim from C-12: dawn 5-8, day 8-17, dusk 17-20, night otherwise. */
export function phaseAt(date) {
  const h = date.getHours();
  return h >= 5 && h < 8 ? 'dawn' : h >= 8 && h < 17 ? 'day' : h >= 17 && h < 20 ? 'dusk' : 'night';
}

/**
 * Resolve the image path for a manifest entry (D-03 manifest.json shape).
 *  files: string | {light,dark} | {dawn,day,dusk,night}. `thumb` is used for pickers when present.
 * Dark theme + phase 'day' uses `dusk` (C-12: a bright day scene looks wrong under a dark UI),
 * unless the entry sets `darkPhase` (e.g. 'night'): then dark theme always uses that phase's art.
 */
export function resolveFile(entry, { dark = false, phase = 'day', thumb = false, prefix = '' } = {}) {
  if (!entry) return '';
  if (thumb && entry.thumb) return prefix + entry.thumb;
  // scene pickers show a still of the current art (`thumbs`, same shape as `files`) instead of the full SVG
  const f = (thumb && entry.thumbs) || entry.files;
  if (!f) return '';
  if (typeof f === 'string') return prefix + f;
  let v;
  if (f.dawn || f.day || f.dusk || f.night) {
    const ph = dark && entry.darkPhase && f[entry.darkPhase] ? entry.darkPhase : dark && phase === 'day' && f.dusk ? 'dusk' : phase;
    v = f[ph] || f.day || f.dusk || f.night || f.dawn;
  } else {
    v = (dark ? f.dark : f.light) || f.light || f.dark;
  }
  return v ? prefix + v : '';
}

/** Which manifest files an entry needs (for the sync script and for checks). */
export function entryFiles(entry) {
  const out = [];
  if (typeof entry.files === 'string') out.push(entry.files); else out.push(...Object.values(entry.files || {}));
  if (entry.thumb) out.push(entry.thumb);
  if (entry.thumbs) out.push(...Object.values(entry.thumbs));
  if (entry.animated) out.push(...Object.values(entry.animated));
  return out;
}

/** CSS for the shipped entries + the custom slot. `prefix` is the folder in the target system. Pure. */
export function cssFor(entries, prefix = 'dash-backgrounds/') {
  const base = '--bg-size:cover;--bg-pos:center bottom;--bg-attach:scroll;';
  const u = (p) => `url("${prefix}${p}")`;
  const out = [];
  for (const e of entries) {
    const sel = `[data-bg="${e.id}"]`, f = e.files;
    if (typeof f === 'string') { out.push(`html${sel}{--bg-art:${u(f)};${base}}`); continue; }
    if (f.day || f.dusk || f.night || f.dawn) {
      out.push(`html${sel}{--bg-art:${u(f.day || f.dusk)};${base}}`);
      if (f.dawn) out.push(`html${sel}[data-bgphase="dawn"]{--bg-art:${u(f.dawn)};}`);
      const dp = e.darkPhase && f[e.darkPhase];   // dark theme always shows this phase (4 attributes beat the 3-attribute phase rules)
      if (f.dusk) out.push(`html${sel}[data-bgphase="dusk"]${dp ? '' : `,html[data-theme="dark"]${sel}[data-bgphase="day"]`}{--bg-art:${u(f.dusk)};}`);
      if (f.night) out.push(`html${sel}[data-bgphase="night"]{--bg-art:${u(f.night)};}`);
      if (dp) out.push(`html[data-theme="dark"]${sel}[data-bgphase]{--bg-art:${u(dp)};}`);
    } else {
      out.push(`html${sel}{--bg-art:${u(f.light || f.dark)};${base}}`);
      if (f.dark) out.push(`html[data-theme="dark"]${sel}{--bg-art:${u(f.dark)};}`);
    }
  }
  // Animated art: only when data-bganim is set (Settings toggle, on by default) AND the OS allows motion.
  const anim = [];
  for (const e of entries) {
    const sel = `[data-bg="${e.id}"]`, f = e.animated;
    if (!f || typeof f === 'string') continue;
    if (f.day || f.dusk || f.night || f.dawn) {
      anim.push(`html[data-bganim]${sel}{--bg-art:${u(f.day || f.dusk)};}`);
      if (f.dawn) anim.push(`html[data-bganim]${sel}[data-bgphase="dawn"]{--bg-art:${u(f.dawn)};}`);
      const dpa = e.darkPhase && f[e.darkPhase];
      if (f.dusk) anim.push(`html[data-bganim]${sel}[data-bgphase="dusk"]${dpa ? '' : `,html[data-theme="dark"][data-bganim]${sel}[data-bgphase="day"]`}{--bg-art:${u(f.dusk)};}`);
      if (f.night) anim.push(`html[data-bganim]${sel}[data-bgphase="night"]{--bg-art:${u(f.night)};}`);
      if (dpa) anim.push(`html[data-theme="dark"][data-bganim]${sel}[data-bgphase]{--bg-art:${u(dpa)};}`);
    } else {
      anim.push(`html[data-bganim]${sel}{--bg-art:${u(f.light || f.dark)};}`);
      if (f.dark) anim.push(`html[data-theme="dark"][data-bganim]${sel}{--bg-art:${u(f.dark)};}`);
    }
  }
  if (anim.length) out.push('@media (prefers-reduced-motion:no-preference){', ...anim, '}');
  out.push(`html[data-bg="${CUSTOM_ID}"]{--bg-art:var(--custom-bg,none);--bg-size:cover;--bg-pos:center;--bg-attach:scroll;}`);
  return out.join('\n');
}

/** The inline <head> script as a string, so a build step can embed it. Mirrors C-12. */
export function earlyScript(storageKey, idList) {
  const re = '^(' + idList.join('|') + ')$';
  return `(function(){try{var b=localStorage.getItem(${JSON.stringify(storageKey)});if(b&&/${re}/.test(b))document.documentElement.setAttribute('data-bg',b)}catch(e){}try{if(localStorage.getItem(${JSON.stringify(storageKey + 'anim')})!=='0')document.documentElement.setAttribute('data-bganim','')}catch(e){document.documentElement.setAttribute('data-bganim','')}var h=new Date().getHours();document.documentElement.setAttribute('data-bgphase',h>=5&&h<8?'dawn':h>=8&&h<17?'day':h>=17&&h<20?'dusk':'night')})();`;
}

/** Default shrinker (browser only): longest side 1920, redrawn to WebP q0.85, which also drops EXIF. */
export async function shrinkImage(file) {
  const bmp = await createImageBitmap(file);
  const sc = Math.min(1, 1920 / bmp.width), cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * sc); cv.height = Math.round(bmp.height * sc);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  return new Promise((r) => cv.toBlob(r, 'image/webp', 0.85));
}

/** IndexedDB key-value store, same DB/object-store names as C-12 (`accdash` / `kv`). Browser only. */
export function createIdbKv(dbName = 'accdash') {
  const open = () => new Promise((res, rej) => {
    const r = indexedDB.open(dbName, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
  const run = async (mode, key, val) => {
    const db = await open();
    return new Promise((res, rej) => {
      const st = db.transaction('kv', mode === 'get' ? 'readonly' : 'readwrite').objectStore('kv');
      const rq = mode === 'get' ? st.get(key) : mode === 'put' ? st.put(val, key) : st.delete(key);
      rq.onsuccess = () => res(rq.result); rq.onerror = () => rej(rq.error);
    });
  };
  return { get: (k) => run('get', k), put: (k, v) => run('put', k, v), del: (k) => run('del', k) };
}

/**
 * @param {object} opts
 * @param {Array}  opts.entries      manifest entries from D-03 (backgrounds/manifest.json `.entries`), in picker order
 * @param {string} [opts.prefix]     folder the files were synced into, default 'dash-backgrounds/'
 * @param {string} [opts.storageKey] per-system key, e.g. 'accdash:bg' (also: <key>customid, <key>dim)
 * @param {object} [opts.storage]    localStorage-like. Default window.localStorage.
 * @param {object} [opts.kv]         {get,put,del} for the uploaded blobs. Default createIdbKv().
 * @param {Function} [opts.shrink]   (file)=>Promise<Blob>. Default shrinkImage.
 * @param {Element} [opts.root]      Default <html>.
 * @param {()=>Date} [opts.now]
 * @param {Function} [opts.makeUrl]/[opts.freeUrl]  default URL.createObjectURL / revokeObjectURL
 */
export function createBackgroundSetting(opts = {}) {
  const entries = opts.entries || [];
  const prefix = opts.prefix ?? 'dash-backgrounds/';
  const key = opts.storageKey || 'app:bg';
  const store = opts.storage || (typeof localStorage !== 'undefined' ? localStorage : null);
  const root = opts.root || (typeof document !== 'undefined' ? document.documentElement : null);
  const now = opts.now || (() => new Date());
  const kv = opts.kv || (typeof indexedDB !== 'undefined' ? createIdbKv() : null);
  const shrink = opts.shrink || shrinkImage;
  const makeUrl = opts.makeUrl || ((b) => URL.createObjectURL(b));
  const freeUrl = opts.freeUrl || ((u) => { try { URL.revokeObjectURL(u); } catch { /* ignore */ } });
  const isDark = opts.isDark || (() => root?.getAttribute?.('data-theme') === 'dark');

  const rd = (k) => { try { return store ? store.getItem(k) : null; } catch { return null; } };
  const wr = (k, v) => { try { if (store) store.setItem(k, v); } catch { /* private mode */ } };
  const rm = (k) => { try { if (store) store.removeItem?.(k); } catch { /* ignore */ } };
  const shipped = () => entries.map((e) => e.id);
  const validIds = () => ['', ...shipped(), CUSTOM_ID];

  let list = [];   // [{id, blob, url}] — the user's own images

  const api = {
    entries, prefix,
    get custom() { return list; },
    phase: () => phaseAt(now()),
    ids: () => ['', ...shipped()],
    find: (id) => entries.find((e) => e.id === id) || null,
    /** Thumbnail / art URL for the current theme + phase. */
    file(id, thumb = true) { return resolveFile(api.find(id), { dark: isDark(), phase: api.phase(), thumb, prefix }); },

    /** Saved id. An unknown id, or 'custom' with no uploads, reads as Plain. */
    current() {
      const v = rd(key) || '';
      if (!validIds().includes(v)) return '';
      if (v === CUSTOM_ID && !list.length) return '';
      return v;
    },
    /** Validate, set data-bg, persist. */
    set(id) {
      if (!validIds().includes(id) || (id === CUSTOM_ID && !list.length)) id = '';
      if (root) { if (id) root.setAttribute('data-bg', id); else root.removeAttribute('data-bg'); }
      wr(key, id);
      return id;
    },
    /** Early restore (also done by earlyScript before paint) + phase attribute. */
    restore() {
      const v = rd(key) || '';
      const id = validIds().includes(v) ? v : '';
      if (root) { if (id) root.setAttribute('data-bg', id); root.setAttribute('data-bgphase', api.phase()); if (api.anim()) root.setAttribute('data-bganim', ''); }
      return id;
    },
    /** Animate the scenes (default on; saved as key+'anim' = '0' when off). CSS still stops it under prefers-reduced-motion. */
    anim() { return rd(key + 'anim') !== '0'; },
    setAnim(on) { wr(key + 'anim', on ? '1' : '0'); if (root?.toggleAttribute) root.toggleAttribute('data-bganim', !!on); return !!on; },
    refreshPhase() { if (root) root.setAttribute('data-bgphase', api.phase()); return api.phase(); },

    // ---- My image (add / use / delete) -----------------------------------------------------------
    dim() { const d = parseInt(rd(key + 'dim'), 10) || 0; return Math.min(DIM_MAX, Math.max(0, d)); },
    setDim(n) { const d = Math.min(DIM_MAX, Math.max(0, Math.round(+n) || 0)); wr(key + 'dim', String(d)); api.applyCustom(); return d; },
    activeId() { return rd(key + 'customid') || ''; },
    active() { return list.find((x) => x.id === api.activeId()) || list[0] || null; },
    /** Paint --custom-bg (optional black overlay for dimming + the image). */
    applyCustom() {
      if (!root?.style) return;
      const a = api.active();
      if (!a) { root.style.removeProperty('--custom-bg'); return; }
      const d = api.dim() / 100;
      root.style.setProperty('--custom-bg', (d ? `linear-gradient(rgba(0,0,0,${d}),rgba(0,0,0,${d})),` : '') + `url("${a.url}")`);
    },
    async persist() { await kv.put('customBgs', list.map((x) => ({ id: x.id, blob: x.blob }))); },
    /** Call once at boot (after the early script). */
    async load() {
      try {
        const arr = (kv && await kv.get('customBgs')) || [];
        list = arr.map((x) => ({ id: x.id, blob: x.blob, url: makeUrl(x.blob) }));
      } catch { /* IndexedDB blocked: no uploads, shipped list still works */ }
      api.applyCustom();
      if (!list.length && root?.getAttribute?.('data-bg') === CUSTOM_ID) api.set('');
      return list.length;
    },
    /** Validate, shrink, store. Throws Error(code) with code in 'type' | 'size' | 'full' | 'save'. */
    async add(file) {
      if (!CUSTOM_TYPES.test(file.type)) throw new Error('type');
      if (file.size > CUSTOM_MAX_BYTES) throw new Error('size');
      if (list.length >= CUSTOM_MAX) throw new Error('full');
      const blob = await shrink(file);
      if (!blob) throw new Error('type');
      const item = { id: 'c' + now().getTime().toString(36) + Math.random().toString(36).slice(2, 5), blob, url: makeUrl(blob) };
      list.push(item);
      try { await api.persist(); } catch { list.pop(); freeUrl(item.url); throw new Error('save'); }
      return item;
    },
    /** Select one of the uploads and make it the background. */
    use(id) { wr(key + 'customid', id); api.applyCustom(); return api.set(CUSTOM_ID); },
    /** Delete an upload. If it was showing (or it was the last one) the background goes back to Plain. */
    async remove(id) {
      const i = list.findIndex((x) => x.id === id);
      if (i < 0) return false;
      const wasActive = root?.getAttribute?.('data-bg') === CUSTOM_ID && api.active()?.id === id;
      freeUrl(list[i].url);
      list.splice(i, 1);
      try { await api.persist(); } catch { /* keep going: the in-memory list is already right */ }
      if (api.activeId() === id) rm(key + 'customid');
      api.applyCustom();
      if (wasActive || !list.length) api.set('');
      return true;
    },

    /** Top-bar button: Plain -> shipped... -> each upload -> Plain. Returns {id, name} ('custom N' for uploads). */
    cycle() {
      const cur = root?.getAttribute?.('data-bg') || '';
      const keys = api.ids().concat(list.map((x) => 'custom:' + x.id));
      const curKey = cur === CUSTOM_ID && api.active() ? 'custom:' + api.active().id : cur;
      const next = keys[(keys.indexOf(curKey) + 1) % keys.length];
      if (next.startsWith('custom:')) { api.use(next.slice(7)); return { id: CUSTOM_ID, n: list.findIndex((x) => 'custom:' + x.id === next) + 1 }; }
      api.set(next); return { id: next, n: 0 };
    },
  };
  return api;
}
