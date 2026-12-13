// Photo of the day: Bing's homepage model (the JSON bing.com reads; not a documented API, so if it changes the last
// photo stays). Ported from the Firefox cfg section 16 on 2026-12-11. One small JSON at most every 2 hours; the UHD
// image (~3 MB) only when the photo changes, kept in the extension's Cache Storage (today's only). No cookies.
import { S, set } from "./store.js";
import { htmlText, fetchText } from "./feeds.js";

const BING = "https://www.bing.com";
const CACHE = "photo-of-the-day";
const KEY = "https://photo-of-the-day.invalid/today.jpg"; // one fixed key (Cache Storage takes http(s) keys only): a new photo replaces the old one

// The cached photo as an object URL with its story, or null.
export async function photoNow() {
  if (!S.photo?.id) return null;
  try {
    const res = await (await caches.open(CACHE)).match(KEY);
    if (!res || res.headers.get("x-photo-id") !== S.photo.id) return null;
    return { ...S.photo, src: URL.createObjectURL(await res.blob()) };
  } catch (e) {
    return null;
  }
}

let busy = null;
// Resolves to true when a new photo was saved.
export function photoUpdate(force = false) {
  if (busy) return busy;
  if (!force && Date.now() - (S.photoChecked || 0) < 2 * 60 * 60 * 1000) return Promise.resolve(false);
  busy = (async () => {
    set({ photoChecked: Date.now() });
    let mkt = String(S.market || "en-US").trim();
    if (!/^[a-z]{2}-[A-Za-z]{2}$/.test(mkt)) mkt = "en-US";
    const j = JSON.parse(await fetchText(`${BING}/hp/api/model?mkt=${encodeURIComponent(mkt)}`, 20000));
    const m = j?.MediaContents?.[0];
    const ic = m?.ImageContent;
    const im = ic?.Image;
    if (!im?.Url) throw new Error("no image in Bing's answer");
    const id = (String(m.Ssd || "").replace(/\D/g, "") + "-" + String(m.Name || "photo").replace(/\W/g, "")).slice(0, 80);
    const cache = await caches.open(CACHE);
    const have = await cache.match(KEY);
    if (S.photo?.id === id && have?.headers.get("x-photo-id") === id) return false; // same photo, still saved
    // only Bing's own image paths (/th?id=…), largest first: _1920x1080.webp -> _UHD.jpg
    const paths = [String(im.Url).replace(/_\d+x\d+\.(webp|jpg)/, "_UHD.jpg"), im.Wallpaper, im.Url]
      .filter(u => typeof u === "string" && u.startsWith("/th?"));
    let blob = null;
    let used = "";
    for (const u of paths) {
      try {
        const r = await fetch(BING + u, { credentials: "omit" });
        if (r.ok && /^image\//.test(r.headers.get("content-type") || "")) {
          const b = await r.blob();
          if (b.size > 20000) {
            blob = b;
            used = BING + u;
            break;
          }
        }
      } catch (e) {}
    }
    if (!blob) throw new Error("image download failed");
    await cache.put(KEY, new Response(blob, { headers: { "content-type": blob.type, "x-photo-id": id } }));
    const t = v => htmlText(String(v || ""));
    const link = v => (typeof v === "string" && v.startsWith("/") && !v.startsWith("//") ? BING + v : "");
    const ll = String(ic.MapLink?.Url || "").match(/\/(-?\d{1,3}\.\d+),(-?\d{1,3}\.\d+)\//);
    const title = t(ic.Title);
    await set({ photo: {
      id, url: used, date: t(m.FullDateString), head: t(ic.Headline), title, copy: t(ic.Copyright), desc: t(ic.Description),
      quiz: link(ic.TriviaUrl), learn: link(ic.BackstageUrl),
      map: ll ? `${BING}/maps?cp=${ll[1]}~${ll[2]}&lvl=9&q=${encodeURIComponent(title)}` : "",
    } });
    console.info(`photo of the day: ${id} (${Math.round(blob.size / 1024)} KB)`);
    return true;
  })().catch(e => {
    console.warn(`photo error: ${e}`);
    return false;
  }).finally(() => {
    busy = null;
  });
  return busy;
}
