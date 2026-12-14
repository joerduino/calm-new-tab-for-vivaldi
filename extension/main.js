// Calm New Tab for Vivaldi: the photo view of Calm Smart Window for Firefox as a plain extension page.
import { S, load, onChange } from "./store.js";
import { photoNow, photoUpdate } from "./photo.js";
import { buildClocks, buildWeather, buildDocks, buildStory } from "./widgets.js";
import { buildReader } from "./reader.js";
import { inkFor } from "./ink.js";
import { customNow, backgroundItems } from "./background.js";
import { showMenu } from "./ui.js";

await load();

// the wordmark comes from vivaldi.com; offline, the row stays empty instead of showing a broken image
const wm = document.querySelector(".wordmark img");
wm?.addEventListener("error", () => wm.closest(".wordmark").classList.add("wm-off"), { once: true });

// --- the background: the photo of the day (the saved one at once, then a check with Bing at most every 2 hours), your
// own image, or a plain field (background.js; right-click the empty page)
const bg = document.getElementById("photo");
const root = document.getElementById("widgets");
const paintStory = buildStory(root);
let shownKey = "";
let photoSrc = null;
// ink.js: white or near-black ink, and light or dark glass, from the part of the picture behind each piece
const reink = () => inkFor(document.documentElement.classList.contains("has-photo") ? photoSrc : null)
  .then(z => document.documentElement.classList.toggle("inked", !!z));
let inkT = 0;
const reinkSoon = () => { clearTimeout(inkT); inkT = setTimeout(reink, 200); };
let bgGen = 0; // a newer call wins: an older one still decoding a big photo gives up when it wakes
const showBackground = async () => {
  const my = ++bgGen;
  let src = null;
  let key = "";
  let ph = null;
  if (S.background === "custom") {
    key = "custom:" + S.customAt;
    src = key === shownKey ? photoSrc : await customNow();
  } else if (S.background !== "plain") {
    ph = await photoNow();
    if (ph) {
      key = "photo:" + ph.id;
      src = ph.src;
    }
  }
  const stale = () => {
    if (my === bgGen) return false;
    if (src && src !== photoSrc) URL.revokeObjectURL(src);
    return true;
  };
  if (stale()) return false;
  const root = document.documentElement;
  if (src) {
    if (key !== shownKey) {
      const img = new Image();
      img.src = src;
      await img.decode().catch(() => {});
      if (stale()) return false;
      bg.style.backgroundImage = `url("${src}")`;
      if (photoSrc) URL.revokeObjectURL(photoSrc);
      shownKey = key;
      photoSrc = src;
    } else if (src !== photoSrc) URL.revokeObjectURL(src); // the same picture, already shown
    root.classList.add("has-photo");
  } else {
    root.classList.remove("has-photo");
    shownKey = "";
  }
  if (root.classList.contains("ready")) reink();
  paintStory(ph); // the story belongs to Bing's photo only
  return !!ph;
};
const had = await showBackground();
photoUpdate(!had && S.background !== "custom" && S.background !== "plain").then(changed => changed && showBackground());
onChange(keys => ["photo", "background", "customAt"].some(k => keys.includes(k)) && showBackground()); // another tab
// right-click the empty page (nothing you use or read under the pointer) for the background menu
const NOT_BACKGROUND = "a, button, input, textarea, select, label, [contenteditable], [role=dialog], .search, .lw-dock, "
  + ".lw-clocks, .lw-weather, .lw-story, .lw-rbtn, .lw-reader, .lw-panel, .lw-npanel, .lw-menu";
document.addEventListener("contextmenu", e => {
  if (e.defaultPrevented || document.documentElement.classList.contains("reading")) return;
  if (e.composedPath().some(n => n.nodeType === 1 && n.matches(NOT_BACKGROUND))) return;
  showMenu(e, backgroundItems(() => {
    showBackground();
    if (S.background === "photo") photoUpdate().then(changed => changed && showBackground());
  }));
});

// --- search: a web address opens; anything else goes to the search engine you chose in Vivaldi (chrome.search), never one of ours
const form = document.getElementById("search");
const q = document.getElementById("q");
const looksLikeUrl = t => {
  if (/\s/.test(t)) return false;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^(about|vivaldi|chrome|file|mailto|data):/i.test(t)) return true;
  if (/^localhost(:\d+)?(\/.*)?$/i.test(t)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/.test(t)) return true;
  // a host with a dot and a top-level domain of letters ("nytimes.com", "news.ycombinator.com/item?id=1")
  return /^([a-z0-9-]+\.)+[a-z]{2,63}(:\d+)?([/?#].*)?$/i.test(t);
};
form.addEventListener("submit", e => {
  e.preventDefault();
  const t = q.value.trim();
  if (!t) return;
  if (!looksLikeUrl(t)) { chrome.search.query({ text: t, disposition: "CURRENT_TAB" }); return; }
  location.assign(/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^localhost:/i.test(t) ? t : (/^localhost|^\d/.test(t) ? "http://" : "https://") + t);
});

// --- corners, docks, reader
buildClocks(root);
buildWeather(root);
document.getElementById("docks").append(buildDocks(document.createDocumentFragment()));
const reader = buildReader(root);
// the feeds every 30 minutes while a new tab is open (the 30-minute cache shared by every tab keeps it to one fetch),
// so the saved stories keep up even when the reader stays closed
import("./feeds.js").then(({ getNews }) => {
  const fetchNews = () => getNews(false).catch(() => {});
  fetchNews();
  setInterval(fetchNews, 30 * 60 * 1000 + 1000);
});
document.documentElement.classList.add("ready");
reink();
// measure again when the window or a corner or bar changes size (a city added, a bar filling up)
addEventListener("resize", reinkSoon);
const inkRO = new ResizeObserver(reinkSoon);
for (const e of document.querySelectorAll(".lw-clocks, .lw-weather, #docks, .lw-story")) inkRO.observe(e);

// for headless tests and captures only (no effect on use)
globalThis.__nt = { S, reader, looksLikeUrl, showBackground };
