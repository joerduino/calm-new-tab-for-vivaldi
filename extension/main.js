// Calm New Tab for Vivaldi: the photo view of Calm Smart Window for Firefox as a plain extension page.
import { S, load, onChange } from "./store.js";
import { photoNow, photoUpdate } from "./photo.js";
import { buildClocks, buildWeather, buildDocks, buildStory } from "./widgets.js";
import { buildReader } from "./reader.js";
import { inkFor } from "./ink.js";

await load();

// the wordmark comes from vivaldi.com; offline, the row stays empty instead of showing a broken image
const wm = document.querySelector(".wordmark img");
wm?.addEventListener("error", () => wm.closest(".wordmark").classList.add("wm-off"), { once: true });

// --- photo of the day: the saved one at once, then a check with Bing (at most every 2 hours)
const bg = document.getElementById("photo");
const root = document.getElementById("widgets");
const paintStory = buildStory(root);
let shownId = "";
let photoSrc = null;
// ink.js: white or near-black ink, and light or dark glass, from the part of the photo behind each piece
const reink = () => inkFor(document.documentElement.classList.contains("has-photo") ? photoSrc : null)
  .then(z => document.documentElement.classList.toggle("inked", !!z));
let inkT = 0;
const reinkSoon = () => { clearTimeout(inkT); inkT = setTimeout(reink, 200); };
const showPhoto = async () => {
  const ph = await photoNow();
  if (!ph) return false;
  if (ph.id !== shownId) {
    const img = new Image();
    img.src = ph.src;
    await img.decode().catch(() => {});
    bg.style.backgroundImage = `url("${ph.src}")`;
    shownId = ph.id;
    photoSrc = ph.src;
  }
  document.documentElement.classList.add("has-photo");
  if (document.documentElement.classList.contains("ready")) reink();
  paintStory(ph);
  return true;
};
const had = await showPhoto();
photoUpdate(!had).then(changed => changed && showPhoto());
onChange(keys => keys.includes("photo") && showPhoto()); // another tab saved a new photo

// --- search: a web address opens; anything else searches Google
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
  const url = looksLikeUrl(t) ? (/^[a-z][a-z0-9+.-]*:/i.test(t) && !/^localhost:/i.test(t) ? t : (/^localhost|^\d/.test(t) ? "http://" : "https://") + t)
    : "https://www.google.com/search?q=" + encodeURIComponent(t);
  location.assign(url);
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
globalThis.__nt = { S, reader, looksLikeUrl };
