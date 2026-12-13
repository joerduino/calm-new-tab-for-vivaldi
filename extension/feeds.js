// News feeds: fetch, parse (RSS 2.0, RSS 1.0, Atom), mix fairly, find topics. Ported from the Firefox cfg sections
// 7i and 17 (parseFeed, loadFeed, readerMix, readerTopics, htmlText, ogImage) on 2026-12-11. The extension's
// host_permissions let the page fetch the feeds without CORS; no cookies are sent.
import { S, set } from "./store.js";

export const MAX_FEEDS = 12;

export const hostOf = url => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch (e) {
    return "";
  }
};
// "nytimes.com" -> "https://nytimes.com/"; null when it isn't a web address
export const normUrl = raw => {
  let t = String(raw || "").trim();
  if (!t) return null;
  if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = "https://" + t;
  try {
    const u = new URL(t);
    return /^https?:$/.test(u.protocol) && u.hostname.includes(".") ? u.href : null;
  } catch (e) {
    return null;
  }
};

export const newsFeeds = () => (Array.isArray(S.news) ? S.news : []).filter(f => f && normUrl(f.url)).slice(0, MAX_FEEDS)
  .map(f => ({ name: String(f.name || hostOf(f.url)), url: normUrl(f.url) }));
export const newsWrite = list => set({ news: list.map(f => ({ name: f.name, url: f.url })) });

export const fetchText = async (url, ms = 15000, fresh = false) => {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), ms);
  try {
    // fresh: past the HTTP cache (a feed may be cached for minutes), for Refresh and the reader's updates
    const res = await fetch(url, { credentials: "omit", redirect: "follow", cache: fresh ? "reload" : "default", signal: ac.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
};

const parser = new DOMParser();
// a space after each block or line break first, so "…AEDT</li><li>The 100…" doesn't read "AEDTThe"
export const htmlText = s => (/[<&]/.test(s) ? parser.parseFromString(s.replace(/<\/(p|li|div|h[1-6]|tr|td|blockquote)>|<br\s*\/?>/gi, "$& "), "text/html").documentElement.textContent : s).replace(/\s+/g, " ").trim();
const kids = (n, name) => (n ? [...n.children].filter(c => c.localName === name) : []);
const txt = n => (n?.textContent || "").trim();
export const absUrl = (u, base) => {
  try {
    const a = new URL(htmlText(u), base);
    return /^https?:$/.test(a.protocol) ? a.href : "";
  } catch (e) {
    return "";
  }
};
const feedImage = (e, base) => {
  let best = "";
  let bw = -1;
  const take = (u, w) => {
    const a = u && absUrl(u, base);
    if (a && w > bw) {
      best = a;
      bw = w;
    }
  };
  const scan = n => {
    for (const c of n.children) {
      const ns = c.namespaceURI || "";
      if (c.localName === "group" && /mrss/.test(ns)) scan(c);
      else if (/mrss/.test(ns) && (c.localName === "content" || c.localName === "thumbnail")) {
        const kind = (c.getAttribute("medium") || c.getAttribute("type") || "image").toLowerCase();
        if (kind.startsWith("image")) take(c.getAttribute("url"), +c.getAttribute("width") || (c.localName === "content" ? 400 : 200));
      } else if (c.localName === "enclosure" && /^image\//i.test(c.getAttribute("type") || "")) take(c.getAttribute("url"), 500);
      else if (c.localName === "image" && /sitemap-image/.test(ns)) take(txt(kids(c, "loc")[0]), 600);
    }
  };
  scan(e);
  if (!best) {
    for (const name of ["encoded", "content", "description", "summary"]) {
      const m = kids(e, name).map(txt).join(" ").match(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/i);
      if (m) {
        take(m[1], 300);
        break;
      }
    }
  }
  return best;
};
// BBC's feed gives 240px thumbnails, blurry on the big tile (2026-12-11): its image server has the same photo at 976.
const bigger = u => u.replace(/^(https:\/\/ichef\.bbci\.co\.uk\/ace\/standard\/)\d+\//, "$1976/");
// -> {title, items: [{title, link, at, img, cats, author, sum}]} or null when the text isn't a feed
export const parseFeed = (text, base) => {
  const x = parser.parseFromString(text, "application/xml");
  const root = x.documentElement;
  if (!root || x.getElementsByTagName("parsererror").length) return null;
  let entries;
  let title;
  if (root.localName === "feed") {
    entries = kids(root, "entry");
    title = txt(kids(root, "title")[0]);
  } else if (root.localName === "rss" || root.localName === "RDF") {
    const ch = kids(root, "channel")[0];
    entries = [...kids(ch, "item"), ...kids(root, "item")]; // RSS 1.0 keeps its items beside the channel
    title = txt(kids(ch, "title")[0]);
  } else {
    return null;
  }
  const items = [];
  for (const e of entries) {
    let link = "";
    for (const l of kids(e, "link")) {
      const href = l.getAttribute("href");
      if (href && (l.getAttribute("rel") || "alternate") === "alternate") {
        link = href;
        break;
      }
      if (!href && txt(l)) {
        link = txt(l);
        break;
      }
    }
    const guid = kids(e, "guid")[0];
    if (!link && guid && guid.getAttribute("isPermaLink") !== "false") link = txt(guid);
    link = link && absUrl(link, base);
    const t = htmlText(txt(kids(e, "title")[0]));
    if (!link || !t) continue;
    const date = ["pubDate", "published", "updated", "date"].map(n => txt(kids(e, n)[0])).find(Boolean);
    // the feed's own categories (RSS <category>, Atom term/label, dc:subject), the author and a short summary
    const cats = [];
    for (const c of [...kids(e, "category"), ...kids(e, "subject")]) {
      const v = htmlText(c.getAttribute("label") || c.getAttribute("term") || txt(c));
      if (v && v.length <= 40 && !cats.some(y => y.toLowerCase() === v.toLowerCase())) cats.push(v);
      if (cats.length >= 8) break;
    }
    const au = kids(e, "creator")[0] || kids(e, "author")[0];
    let author = au ? htmlText(txt(kids(au, "name")[0]) || txt(au)) : "";
    author = author.replace(/^\S+@\S+\s*\((.*)\)$/, "$1").slice(0, 60);
    let sum = htmlText(["description", "summary", "encoded", "content"].map(n => txt(kids(e, n)[0])).find(Boolean) || "");
    if (sum.length > 260) sum = sum.slice(0, 260).replace(/\s+\S*$/, "") + "…";
    if (sum === t) sum = "";
    items.push({ title: t, link, at: Date.parse(date || "") || 0, img: bigger(feedImage(e, link)), cats, author, sum });
  }
  items.sort((a, b) => b.at - a.at);
  return { title: htmlText(title || ""), items: items.slice(0, 60) };
};
// A feed's address, or a web page that links one (<link rel="alternate" type="application/rss+xml">).
export const loadFeed = async (url, fresh = false) => {
  const text = await fetchText(url, 15000, fresh);
  const feed = parseFeed(text, url);
  if (feed) return { url, ...feed };
  const page = parser.parseFromString(text, "text/html");
  const alt = [...page.querySelectorAll('link[rel~="alternate"][href]')].find(l => /(rss|atom)\+xml/i.test(l.getAttribute("type") || ""));
  const furl = alt && absUrl(alt.getAttribute("href"), url);
  const found = furl && parseFeed(await fetchText(furl), furl);
  if (found) return { url: furl, ...found };
  // not linked from the page (Ars Technica): the usual places, first one that is a feed
  for (const path of ["/feed/", "/rss/", "/rss.xml", "/feed.xml", "/atom.xml", "/index.xml"]) {
    const guess = new URL(path, url).href;
    try {
      const f = parseFeed(await fetchText(guess, 8000), guess);
      if (f) return { url: guess, ...f };
    } catch (e) {}
  }
  throw new Error("no feed there");
};

// Saved stories (2026-12-13, from Calm Smart Window for Firefox): every story the reader gets is kept for 30 days (at
// most 3,000) in the extension's storage, so This week covers a real week and Unread's backlog outlasts the two or
// three days a busy feed carries. Only what the feeds published while a new tab was open (main.js fetches every
// 30 minutes then): a feed has no history. Text only, about half a kilobyte a story.
export const ARCHIVE_DAYS = 30;
const ARCHIVE_MAX = 3000;
const archiveWith = out => {
  const now = Date.now(), cut = now - ARCHIVE_DAYS * 864e5;
  const map = new Map((Array.isArray(S.archive) ? S.archive : []).filter(i => i?.link && i.feed).map(i => [i.link, i]));
  for (const f of out.feeds || []) for (const i of f.items) if (i.link && !map.has(i.link)) map.set(i.link, { ...i, feed: f.url, seen: now });
  return [...map.values()].filter(i => (i.at || i.seen) >= cut).sort((a, b) => (b.at || b.seen) - (a.at || a.seen)).slice(0, ARCHIVE_MAX);
};
// the feeds as the reader shows them: what each feed has now, plus its saved stories from the last 30 days
export const withArchive = data => {
  if (!data?.feeds) return data;
  const cut = Date.now() - ARCHIVE_DAYS * 864e5;
  const saved = Array.isArray(S.archive) ? S.archive : [];
  return { ...data, feeds: data.feeds.map(f => {
    const have = new Set(f.items.map(i => i.link));
    const old = saved.filter(i => i.feed === f.url && !have.has(i.link) && (i.at || i.seen) >= cut);
    return old.length ? { ...f, items: [...f.items, ...old].sort((a, b) => (b.at || 0) - (a.at || 0)) } : f;
  }) };
};

// Every feed, kept 30 minutes in storage (shared by every new tab); force = past the cache and the HTTP cache.
let pending = null;
export const getNews = force => {
  const feeds = newsFeeds();
  const key = feeds.map(f => f.url).join(" ");
  const c = S.newsCache;
  if (!force && c?.key === key && c.feeds && Date.now() - c.at < 30 * 60 * 1000) return Promise.resolve(c);
  if (pending?.key === key) return pending.p;
  const p = (async () => {
    const got = await Promise.allSettled(feeds.map(f => loadFeed(f.url, !!force)));
    const out = { key, feeds: [], failed: [], at: 0 };
    got.forEach((r, i) => {
      if (r.status === "fulfilled") out.feeds.push({ ...feeds[i], items: r.value.items });
      else {
        out.failed.push(feeds[i].url);
        console.warn(`news: ${feeds[i].url}: ${r.reason}`);
      }
    });
    if (!out.feeds.length) out.feeds = null;
    else {
      out.at = Date.now();
      set({ newsCache: out, archive: archiveWith(out) });
    }
    return out;
  })().finally(() => {
    if (pending?.p === p) pending = null;
  });
  pending = { key, p };
  return p;
};

// Newest first, but a feed waits while it filled one of the last 3 places (The Guardian posts every few minutes).
export const readerMix = (feeds, per, cap) => {
  const queues = feeds.map(f => f.items.slice(0, per).map(i => ({ ...i, src: f.name, srcUrl: f.url })));
  const out = [];
  const seen = new Set();
  const recent = [];
  const hold = Math.min(3, queues.length - 1);
  while (queues.some(q => q.length) && out.length < cap) {
    const live = queues.filter(q => q.length);
    const free = live.filter(q => !recent.slice(-hold).includes(q));
    const q = (free.length ? free : live).reduce((a, b) => (b[0].at > a[0].at ? b : a));
    const item = q.shift();
    if (seen.has(item.link)) continue;
    seen.add(item.link);
    out.push(item);
    recent.push(q);
  }
  return out;
};

// Topics: the feeds' own tags on 3+ stories, top 8. Skipped: generic tags, numbers, source names, tags you hid, and a
// tag a source puts on 60%+ of its own items (that feed's blanket label, not a topic).
const TOPIC_SKIP = /^(uncategori[sz]ed|news|featured|top stories|home|homepage|article|articles|blog|latest|general|world news|us news|uk news)$/i;
export const topicsHidden = () => new Set((Array.isArray(S.topicsHidden) ? S.topicsHidden : []).map(t => String(t).toLowerCase()));
export const readerTopics = (items, feeds) => {
  const count = new Map();
  const hidden = topicsHidden();
  const blanket = new Set();
  for (const f of feeds) {
    const n = new Map();
    for (const it of f.items) for (const c of it.cats || []) n.set(c.toLowerCase(), (n.get(c.toLowerCase()) || 0) + 1);
    for (const [k, v] of n) if (f.items.length >= 5 && v >= 0.6 * f.items.length) blanket.add(f.url + " " + k);
    blanket.add("name " + f.name.toLowerCase());
  }
  for (const it of items) {
    for (const c of it.cats || []) {
      const k = c.toLowerCase();
      if (TOPIC_SKIP.test(c) || /^\d+$/.test(c) || hidden.has(k) || blanket.has(it.srcUrl + " " + k) || blanket.has("name " + k)) continue;
      const v = count.get(k) || { name: c, n: 0 };
      v.n++;
      count.set(k, v);
    }
  }
  return [...count.values()].filter(t => t.n >= 3).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, 8);
};

// A story without a photo in its feed: the article's og:image (only for tiles near the screen), remembered.
const ogCache = new Map();
export const ogImage = link => {
  if (ogCache.has(link)) return Promise.resolve(ogCache.get(link));
  const p = fetchText(link, 10000).then(t => {
    const tag = t.slice(0, 400000).match(/<meta\b[^>]*\b(?:property|name)\s*=\s*["'](?:og:image|twitter:image)(?::src)?["'][^>]*>/i);
    const c = tag && tag[0].match(/\bcontent\s*=\s*["']([^"']+)["']/i);
    return (c && absUrl(c[1], link)) || "";
  }).catch(() => "").then(u => {
    ogCache.set(link, u);
    return u;
  });
  ogCache.set(link, p);
  if (ogCache.size > 300) ogCache.delete(ogCache.keys().next().value);
  return p;
};

export const ago = at => {
  if (!at) return "";
  const m = Math.max(0, Math.round((Date.now() - at) / 60000));
  if (m < 1) return "now";
  if (m < 60) return m + "m";
  if (m < 24 * 60) return Math.round(m / 60) + "h";
  if (m < 7 * 24 * 60) return Math.round(m / 1440) + "d";
  return new Date(at).toLocaleDateString("en-US", { month: "short", day: "numeric" });
};
