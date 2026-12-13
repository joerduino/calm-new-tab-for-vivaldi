// Settings and caches in chrome.storage.local (localStorage when the page is served outside the extension, for
// layout work only). Loaded once at start into S, so reads are synchronous like the Firefox prefs were; writes go
// through set(); other open new tabs hear about them through onChange.

// First-run defaults: your own time zone's clock, its city's weather, empty shortcut bars, four feeds.
export const DEFAULTS = {
  clocks: [], // empty = one clock in your own time zone; add more from the page
  hour12: /^h1[12]$/.test(new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle || ""), // your locale's habit
  weatherPlace: null, // null = the city of your time zone, looked up once (then yours to change)
  units: /^en-US$/.test(navigator.language) ? "f" : "c",
  links: [],
  linksWork: [],
  news: [{ name: "TechCrunch", url: "https://techcrunch.com/feed/" },
    { name: "The Verge", url: "https://www.theverge.com/rss/index.xml" },
    { name: "Vivaldi", url: "https://vivaldi.com/blog/feed/" },
    { name: "Ars Technica", url: "https://arstechnica.com/feed/" }],
  topicsHidden: [],
  saved: [],
  read: [],
  readBefore: 0, // Mark all as read: every story published up to this time (ms)
  archive: [], // saved stories: every story the reader got in the last 30 days (feeds.js)
  notes: [], // the checklist: [{id, t, done}], newest first (notes.js)
  notesDoneOpen: false, // the checklist's Completed section unfolded
  corner: "news", // the corner button: news (the reader) or notes (the checklist); right-click it to switch
  background: "photo", // photo (Bing's photo of the day), custom (your image, background.js) or plain
  customAt: 0, // when your image was picked (tells other tabs to load the new one)
  newsMode: "latest", // the reader's switch: latest (everything, read stories dimmed) or unread
  market: "en-US", // Bing's edition: picks the photo and the story's language
  photo: null, // today's photo: {id, date, head, title, copy, desc, quiz, learn, map, url}
  photoChecked: 0,
  newsCache: null, // {key, at, feeds: [{name, url, items}], failed}
  weatherCache: null, // {key, at, data}
};

const area = globalThis.chrome?.storage?.local;
export const S = {};
const listeners = new Set();

export async function load() {
  let got = {};
  if (area) got = await area.get(null);
  else {
    for (const k of Object.keys(DEFAULTS)) {
      const v = localStorage.getItem("nt." + k);
      if (v != null) try { got[k] = JSON.parse(v); } catch (e) {}
    }
  }
  for (const k of Object.keys(DEFAULTS)) S[k] = k in got ? got[k] : structuredClone(DEFAULTS[k]);
  return S;
}

// This tab's own writes come back through chrome.storage.onChanged too. Each one is remembered (as JSON, for 5 s) so
// its echo is skipped even when a newer write to the same key has already replaced it in S; an echo that isn't
// remembered is another tab's change.
const echoes = {};
const remember = (k, v) => {
  const now = Date.now();
  (echoes[k] = (echoes[k] || []).filter(e => now - e.at < 5000)).push({ json: JSON.stringify(v), at: now });
};
const isEcho = (k, v) => {
  const list = echoes[k];
  if (!list) return false;
  const json = JSON.stringify(v);
  const i = list.findIndex(e => e.json === json && Date.now() - e.at < 5000);
  if (i < 0) return false;
  list.splice(0, i + 1); // this write and any older ones of ours have landed
  return true;
};

export function set(obj) {
  Object.assign(S, obj);
  for (const [k, v] of Object.entries(obj)) remember(k, v);
  if (area) return area.set(obj).catch(() => {});
  for (const [k, v] of Object.entries(obj)) localStorage.setItem("nt." + k, JSON.stringify(v));
  return Promise.resolve();
}

// fn(keys): called with the names that changed in another tab (this tab's own writes are already in S)
export function onChange(fn) {
  listeners.add(fn);
}
if (area) {
  chrome.storage.onChanged.addListener((ch, a) => {
    if (a !== "local") return;
    const keys = [];
    for (const [k, { newValue }] of Object.entries(ch)) {
      if (isEcho(k, newValue) || JSON.stringify(S[k]) === JSON.stringify(newValue)) continue; // our own write
      S[k] = newValue === undefined ? structuredClone(DEFAULTS[k]) : newValue;
      keys.push(k);
    }
    if (keys.length) for (const fn of listeners) fn(keys);
  });
}
