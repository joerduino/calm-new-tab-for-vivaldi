// The news reader: the round button bottom right opens every feed full screen; minimize keeps it as it was.
// Ported from the Firefox cfg section 17 (v3 calm edition, v5 bento) on 2026-12-11:
// - Today: a finite edition. Six picks from six sources (photos first, the first one big), then each source's next
//   three of the last 24 hours as "From your sources" cards, then an end ("You're all caught up"); older stories
//   only on request.
// - This week (a section per day), Saved (the bookmark on each story), one view per source, and topics from the
//   feeds' own tags (× hides one).
// - No unread counts or badges. Opened stories dim, in every open tab at once. The switch in the header (2026-12-13,
//   from the Firefox cfg): Latest shows everything new, read stories dimmed; Unread leaves out what you've opened, in
//   every view and every tab, with "Mark all as read" at the end of Today and This week. Refresh forces a fetch;
//   while open, an update every 10 minutes.
// Stories open in a new tab (Cmd-click: in the background), so the reader stays.
import { S, set, onChange } from "./store.js";
import { el, showMenu } from "./ui.js";
import { notesPanel } from "./notes.js";
import { LOGO_HOSTS, LOGO_TILE, logoUrl } from "./logos.js";
import { MAX_FEEDS, ARCHIVE_DAYS, hostOf, newsFeeds, newsWrite, loadFeed, getNews, withArchive, readerMix, readerTopics, topicsHidden, ogImage, ago } from "./feeds.js";

const brandMark = (url, name, cls) => {
  const brand = LOGO_HOSTS.find(([re]) => re.test(hostOf(url)))?.[1];
  const i = el("span");
  i.setAttribute("aria-hidden", "true");
  if (brand && LOGO_TILE.has(brand)) { // a wordmark on a square, as the site's own icon
    i.className = "lw-mono lw-tile " + cls;
    const w = i.appendChild(el("span", "lw-logo"));
    w.style.setProperty("--lw-logo", logoUrl(brand));
  } else if (brand && logoUrl(brand)) {
    i.className = "lw-logo " + cls;
    i.style.setProperty("--lw-logo", logoUrl(brand));
  } else { // no mark known: the first letter of the name, past "The"/"La"
    const w = String(name || hostOf(url)).split(/\s+/).filter(x => !/^(the|el|la|los|las|le)$/i.test(x));
    i.className = "lw-mono " + cls;
    i.textContent = (w[0] || name || "?").charAt(0).toUpperCase();
  }
  return i;
};

const unreadMode = () => S.newsMode === "unread";

export function buildReader(root) {
  // The corner button: News (this reader) or Checklist (notes.js, a panel above it); right-click it to switch
  // (2026-12-13, from the Firefox cfg's `.cornerButton`). Its icon and tooltip follow.
  const btn = root.appendChild(el("button", "lw-rbtn"));
  btn.type = "button";
  btn.setAttribute("aria-expanded", "false");
  btn.setAttribute("aria-haspopup", "dialog");
  const notes = notesPanel(() => btn);
  const paintBtn = () => {
    const m = S.corner === "notes" ? "notes" : "news";
    btn.dataset.mode = m;
    btn.title = m === "notes" ? "Checklist (right-click: News or Checklist)" : "News: today's edition from your feeds (right-click: News or Checklist)";
    btn.setAttribute("aria-label", m === "notes" ? "Checklist" : "News");
  };
  paintBtn();
  const setCorner = v => {
    if (v === (S.corner === "notes" ? "notes" : "news")) return;
    notes.close(false);
    close();
    set({ corner: v });
    paintBtn();
  };
  btn.addEventListener("contextmenu", e => showMenu(e, [{ label: "Corner button" },
    { label: "News", checked: S.corner !== "notes", run: () => setCorner("news") },
    { label: "Checklist", checked: S.corner === "notes", run: () => setCorner("notes") }]));
  onChange(keys => {
    if (!keys.includes("corner")) return;
    notes.close(false);
    close(); // switched in another tab: nothing of the old mode stays open here
    paintBtn();
  });
  let rd = null;
  let built = null;
  let filter = "";
  let data = null;
  let painted = "";
  const close = () => {
    if (!rd?.classList.contains("open")) return;
    built?.live(false);
    rd.classList.remove("open");
    btn.setAttribute("aria-expanded", "false");
    document.documentElement.classList.remove("reading");
    setTimeout(() => {
      if (rd && !rd.classList.contains("open")) rd.hidden = true;
    }, 160 + 100);
    btn.focus();
  };
  const build = () => {
    rd = root.appendChild(el("section", "lw-reader"));
    rd.hidden = true;
    rd.setAttribute("role", "dialog");
    rd.setAttribute("aria-modal", "true");
    rd.setAttribute("aria-label", "News");
    const head = rd.appendChild(el("header", "lw-rd-head"));
    head.append(el("h2", "lw-rd-title", "News"));
    // Latest / Unread: one marker that glides; the labels change colour only, so nothing shifts
    const modeEl = head.appendChild(el("div", "lw-rd-mode"));
    modeEl.setAttribute("role", "radiogroup");
    modeEl.setAttribute("aria-label", "Show");
    const mpill = modeEl.appendChild(el("span", "lw-rd-mpill"));
    const modes = [["latest", "Latest", "Everything new; stories you opened are dimmed"],
      ["unread", "Unread", "Only stories you haven\u2019t opened, the same in every tab"]].map(([m, label, tip]) => {
      const b = modeEl.appendChild(el("button", "lw-rd-mbtn", label));
      b.type = "button";
      b.dataset.m = m;
      b.title = tip;
      b.setAttribute("role", "radio");
      b.addEventListener("click", () => setMode(m));
      return b;
    });
    modeEl.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) return;
      e.preventDefault();
      const next = modes.find(b => b.getAttribute("aria-checked") !== "true");
      setMode(next.dataset.m);
      next.focus();
    });
    // the marker lands in place when the reader opens and glides when you switch
    const paintMode = glide => {
      const on = modes.find(b => b.dataset.m === (unreadMode() ? "unread" : "latest"));
      for (const b of modes) {
        b.setAttribute("aria-checked", String(b === on));
        b.tabIndex = b === on ? 0 : -1;
      }
      if (!on.offsetWidth) return;
      if (!glide) mpill.style.transition = "none";
      mpill.style.width = on.offsetWidth + "px";
      mpill.style.transform = `translateX(${on.offsetLeft}px)`;
      if (!glide) {
        mpill.getBoundingClientRect();
        mpill.style.transition = "";
      }
    };
    const modeChanged = () => {
      paintMode(true);
      painted = "";
      paint();
    };
    const setMode = m => {
      if (S.newsMode === m) return;
      set({ newsMode: m });
      modeChanged();
    };
    const upd = head.appendChild(el("span", "lw-rd-upd"));
    const reload = head.appendChild(el("button", "lw-rd-ibtn lw-rd-reload"));
    reload.type = "button";
    reload.title = "Refresh";
    reload.setAttribute("aria-label", "Refresh");
    const min = head.appendChild(el("button", "lw-rd-ibtn lw-rd-min"));
    min.type = "button";
    min.title = "Minimize (Esc)";
    min.setAttribute("aria-label", "Minimize");
    min.addEventListener("click", close);
    const body = rd.appendChild(el("div", "lw-rd-body"));
    const side = body.appendChild(el("nav", "lw-rd-side"));
    side.setAttribute("aria-label", "Sections");
    const pill = side.appendChild(el("div", "lw-rd-pill"));
    const list = side.appendChild(el("div", "lw-rd-list"));
    const form = side.appendChild(el("form", "lw-rd-add"));
    const input = form.appendChild(el("input", "lw-rd-input"));
    input.type = "text";
    input.spellcheck = false;
    input.placeholder = "Add a feed or a site";
    input.setAttribute("aria-label", "Add a feed or a site");
    const addB = form.appendChild(el("button", "lw-rd-addb", "Add"));
    addB.type = "submit";
    const msg = side.appendChild(el("div", "lw-rd-msg"));
    msg.setAttribute("role", "status");
    const main = body.appendChild(el("main", "lw-rd-main"));
    main.tabIndex = -1;
    const col = main.appendChild(el("div", "lw-rd-col"));
    const newBar = col.appendChild(el("button", "lw-rd-newbar", "New stories · Show"));
    newBar.type = "button";
    newBar.hidden = true;
    newBar.addEventListener("click", () => {
      painted = "";
      paint();
    });
    const mh = col.appendChild(el("div", "lw-rd-mh"));
    const feedEl = col.appendChild(el("div", "lw-rd-feed"));
    const endEl = col.appendChild(el("div", "lw-rd-endwrap"));
    const setImg = (c, u) => {
      const img = c.querySelector(".lw-rd-photo");
      if (!img) return;
      img.onload = () => img.classList.add("in");
      img.onerror = () => img.removeAttribute("src");
      img.referrerPolicy = "no-referrer";
      img.decoding = "async";
      img.src = u;
    };
    const saved = () => (Array.isArray(S.saved) ? S.saved : []).filter(x => x && typeof x.link === "string" && /^https?:/.test(x.link));
    const readSet = new Set(Array.isArray(S.read) ? S.read : []);
    // keeps the newest 800 (enough for every feed's stories); past that, stories no longer in your feeds go first
    const markRead = (...links) => {
      const add = links.filter(l => !readSet.has(l));
      if (!add.length) return;
      add.forEach(l => readSet.add(l));
      let l = [...readSet];
      if (l.length > 800) {
        const live = new Set((withArchive(data)?.feeds || []).flatMap(f => f.items.map(i => i.link)));
        const kept = l.filter(x => live.has(x));
        l = [...l.filter(x => !live.has(x)).slice(-Math.max(0, 800 - kept.length)), ...kept].slice(-800);
      }
      set({ read: l });
    };
    // read: opened, or published before the last "Mark all as read"
    const isRead = it => readSet.has(it.link) || (!!it.at && it.at <= (S.readBefore || 0));
    // Unread mode: what you've opened is left out (Saved keeps everything)
    const keep = its => (unreadMode() ? its.filter(i => !isRead(i)) : its);
    // "Mark all as read", at the end of Today and All unread in Unread mode: everything published up to now
    const markAll = (holder, feeds) => {
      if (!unreadMode() || !readerMix(feeds, 1000, 3000).some(i => !isRead(i))) return;
      const b = holder.appendChild(el("button", "lw-rd-more lw-rd-allread", "Mark all as read"));
      b.type = "button";
      b.title = "Every story up to now";
      b.addEventListener("click", () => {
        set({ readBefore: Date.now() });
        paintMain();
      });
    };
    const saveBtn = (it, holder) => {
      const b = el("button", "lw-rd-save");
      b.type = "button";
      const paintB = on => {
        b.setAttribute("aria-pressed", String(on));
        b.title = on ? "Saved (click to remove)" : "Save for later";
        b.setAttribute("aria-label", (on ? "Remove from saved: " : "Save for later: ") + it.title);
      };
      paintB(saved().some(x => x.link === it.link));
      b.append(el("span", "lw-rd-bm lw-rd-bm-off"), el("span", "lw-rd-bm lw-rd-bm-on"));
      b.addEventListener("click", e => {
        e.preventDefault();
        let l = saved();
        const on = l.some(x => x.link === it.link);
        l = on ? l.filter(x => x.link !== it.link)
          : [{ title: it.title, link: it.link, src: it.src, srcUrl: it.srcUrl, at: it.at, sum: it.sum, img: it.img, savedAt: Date.now() }, ...l].slice(0, 100);
        set({ saved: l });
        paintB(!on);
        if (filter === "saved" && on) {
          holder.remove();
          if (!feedEl.querySelector(".lw-rd-row, .lw-rd-tile")) paintMain();
        }
      });
      return b;
    };
    const linkOf = (it, holder) => {
      const a = el("a", "lw-rd-link");
      holder.__link = it.link;
      holder.__at = it.at;
      a.href = it.link;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      const mark = e => {
        if (e.type === "auxclick" && e.button !== 1) return;
        markRead(it.link);
        holder.classList.add("read");
      };
      a.addEventListener("click", mark);
      a.addEventListener("auxclick", mark);
      return a;
    };
    const meta = it => {
      const m = el("div", "lw-rd-meta");
      m.append(brandMark(it.srcUrl || it.link, it.src, "lw-rd-mark"), el("span", "lw-rd-src", it.src || ""));
      if (it.at) m.append(el("span", "lw-rd-bits", "· " + ago(it.at)));
      return m;
    };
    // one story as a headline row: title, one line of its text, the age (or source and age), the bookmark
    const story = (it, withSrc) => {
      const r = el("div", "lw-rd-row" + (isRead(it) ? " read" : ""));
      const a = r.appendChild(linkOf(it, r));
      if (withSrc) a.append(meta(it));
      a.append(el("div", "lw-rd-ctitle", it.title));
      if (it.sum) a.append(el("div", "lw-rd-sum", it.sum));
      if (!withSrc && it.at) a.append(el("div", "lw-rd-age", ago(it.at)));
      r.append(saveBtn(it, r));
      return r;
    };
    // tiles: lead (big photo, the day's opener), side, pic. Without a photo in the feed, the article's og:image when
    // the tile scrolls near; failing that, the source's mark on a soft field.
    const io = new IntersectionObserver(entries => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        io.unobserve(en.target);
        const t = en.target;
        ogImage(t.__item.link).then(u => u && setImg(t, u));
      }
    }, { root: main, rootMargin: "300px" });
    const tile = (it, kind = "pic") => {
      const r = el("div", "lw-rd-tile " + kind + (isRead(it) ? " read" : ""));
      r.__item = it;
      const a = r.appendChild(linkOf(it, r));
      const pic = a.appendChild(el("div", "lw-rd-img"));
      pic.append(brandMark(it.srcUrl || it.link, it.src, "lw-rd-pmark"));
      pic.appendChild(el("img", "lw-rd-photo")).alt = "";
      const tx = a.appendChild(el("div", "lw-rd-tx"));
      tx.append(meta(it), el("div", "lw-rd-ctitle", it.title));
      if (it.sum && kind !== "side") tx.append(el("div", "lw-rd-sum", it.sum));
      r.append(saveBtn(it, r));
      if (it.img) setImg(r, it.img);
      else io.observe(r);
      return r;
    };
    const tiles = its => {
      const g = el("div", "lw-rd-tiles");
      g.append(...its.map(i => tile(i)));
      return g;
    };
    let pool = [];
    let shown = 0;
    let pageEl = null;
    const more = el("button", "lw-rd-more");
    more.type = "button";
    const pageIn = n => {
      const next = pool.slice(shown, shown + n);
      shown += next.length;
      pageEl.append(...next.map(i => tile(i)));
      more.hidden = shown >= pool.length;
      more.textContent = "Show more";
    };
    more.addEventListener("click", () => pageIn(10));
    const go = f => {
      filter = f;
      select([...list.querySelectorAll(".lw-rd-item")].find(b => b.dataset.f === f));
      paintMain();
    };
    const heading = (title, sub, mark) => {
      mh.replaceChildren();
      const h = mh.appendChild(el("h3", "lw-rd-h"));
      if (mark) h.append(mark);
      h.append(title);
      if (sub) mh.append(el("div", "lw-rd-n", sub));
    };
    const fmtDay = d => new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" }).format(d);
    const paintMain = () => {
      const feeds = (withArchive(data)?.feeds || []).map(f => ({ ...f, items: f.items.map(i => ({ ...i, src: f.name, srcUrl: f.url })) }));
      feedEl.replaceChildren();
      endEl.replaceChildren();
      more.hidden = true;
      newBar.hidden = true;
      const day = 24 * 60 * 60 * 1000;
      if (filter === "week") {
        // the last seven days, a section per day (newest first), 6 stories each, the rest on request
        // in Unread mode, All unread: every saved story not opened yet, back 30 days, the same way
        const all = unreadMode();
        heading(all ? "All unread" : "This week", all ? `Everything you haven\u2019t opened from the last ${ARCHIVE_DAYS} days, day by day` : "The last seven days, day by day");
        const byDay = new Map();
        for (const i of keep(readerMix(feeds, 1000, 3000))) {
          if (!i.at || Date.now() - i.at >= (all ? ARCHIVE_DAYS : 7) * day) continue;
          const k = new Date(i.at).toDateString();
          if (!byDay.has(k)) byDay.set(k, []);
          byDay.get(k).push(i);
        }
        const today = new Date().toDateString();
        const yesterday = new Date(Date.now() - day).toDateString();
        for (const k of [...byDay.keys()].sort((a, b) => new Date(b) - new Date(a))) {
          // the day's first six picked fairly across sources (the mix order), then shown by time; the rest by time
          const mix = byDay.get(k);
          const top = mix.slice(0, 6).sort((a, b) => b.at - a.at);
          const its = [...top, ...mix.slice(6).sort((a, b) => b.at - a.at)];
          const name = k === today ? "Today" : k === yesterday ? "Yesterday" : fmtDay(new Date(k));
          const sec = feedEl.appendChild(el("section", "lw-rd-sec"));
          sec.append(el("h4", "lw-rd-dayh", name));
          const g = sec.appendChild(tiles(its.slice(0, 6)));
          if (its.length > 6) {
            const b = sec.appendChild(el("button", "lw-rd-more lw-rd-dmore", `More from ${name === "Today" || name === "Yesterday" ? name.toLowerCase() : name.split(",")[0]}`));
            b.type = "button";
            b.addEventListener("click", () => {
              g.append(...its.slice(6).map(i => tile(i)));
              b.remove();
            });
          }
        }
        if (!data) feedEl.append(el("div", "lw-rd-empty", "Loading news…"));
        else if (!byDay.size) feedEl.append(el("div", "lw-rd-empty", all ? `Nothing unread from the last ${ARCHIVE_DAYS} days.` : "Nothing from the last seven days."));
        else {
          const end = endEl.appendChild(el("div", "lw-rd-end"));
          end.append(el("div", "lw-rd-done"), el("div", "lw-rd-endt", all ? "That’s everything" : "That’s the week"));
          markAll(end, feeds);
        }
      } else if (filter === "saved") {
        const l = saved();
        heading("Saved", l.length ? "Stories you kept to read later" : "");
        if (!l.length) feedEl.append(el("div", "lw-rd-empty", "Nothing saved yet. The bookmark on a story keeps it here."));
        else feedEl.append(tiles(l));
      } else if (filter.startsWith("src:") || filter.startsWith("cat:")) {
        // a source or a topic shows all it has (a feed keeps up to 60), no paging
        const src = filter.startsWith("src:");
        const f = src && feeds.find(x => x.url === filter.slice(4));
        const k = filter.slice(4);
        pool = src ? keep(f ? f.items : [])
          : keep(readerMix(feeds, 30, 400)).filter(i => (i.cats || []).some(c => c.toLowerCase() === k)).sort((a, b) => b.at - a.at);
        const title = src ? f?.name || newsFeeds().find(x => x.url === k)?.name || "Source"
          : (pool[0]?.cats || []).find(c => c.toLowerCase() === k) || k;
        heading(title, "", src ? brandMark(k, title, "lw-rd-hmark") : null);
        pageEl = feedEl.appendChild(el("div", "lw-rd-tiles"));
        shown = 0;
        pageIn(pool.length);
        if (!pool.length) feedEl.append(el("div", "lw-rd-empty", data ? (src && !f ? "Couldn’t load this feed." : "Nothing here right now.") : "Loading news…"));
      } else {
        const fresh = i => i.at && Date.now() - i.at < day;
        heading("Today", fmtDay(new Date()));
        const mixed = keep(readerMix(feeds, 30, 400));
        const used = new Set();
        // the top: six picks from six different sources, photos first; the first one opens big
        const picks = [];
        const took = new Set();
        for (const pass of [i => i.img, () => true]) {
          for (const i of mixed) {
            if (picks.length >= 6) break;
            if (!fresh(i) || took.has(i.srcUrl) || !pass(i)) continue;
            picks.push(i);
            took.add(i.srcUrl);
          }
        }
        if (picks.length) {
          const bento = feedEl.appendChild(el("div", "lw-rd-bento n" + picks.length));
          picks.forEach((i, n) => {
            used.add(i.link);
            bento.append(tile(i, n === 0 ? "lead" : n < 3 ? "side" : "pic"));
          });
        }
        // then each source as a card: its next three of the day, as headlines
        const cards = el("div", "lw-rd-srcs");
        for (const f of feeds) {
          const its = keep(f.items).filter(i => fresh(i) && !used.has(i.link)).slice(0, 3);
          if (!its.length) continue;
          its.forEach(i => used.add(i.link));
          const sec = cards.appendChild(el("section", "lw-rd-scard"));
          const h = sec.appendChild(el("button", "lw-rd-sech"));
          h.type = "button";
          h.append(brandMark(f.url, f.name, "lw-rd-mark"), el("span", "", f.name));
          h.title = `Everything from ${f.name}`;
          h.addEventListener("click", () => go("src:" + f.url));
          sec.append(...its.map(i => story(i, false)));
        }
        if (cards.children.length) feedEl.append(el("h4", "lw-rd-label2 lw-rd-gap", "From your sources"), cards);
        if (!data) feedEl.append(el("div", "lw-rd-empty", "Loading news…"));
        else if (!used.size) feedEl.append(el("div", "lw-rd-empty", unreadMode() ? "Nothing unread from the last 24 hours." : "Nothing new in the last 24 hours."));
        if (data) { // the end of the edition; older stories only if asked
          const end = endEl.appendChild(el("div", "lw-rd-end"));
          end.append(el("div", "lw-rd-done"), el("div", "lw-rd-endt", "You’re all caught up"),
            el("div", "lw-rd-ends", "That’s today’s edition from your sources."));
          pool = mixed.filter(i => !used.has(i.link));
          if (pool.length) {
            const earlier = end.appendChild(el("button", "lw-rd-more", "Show earlier stories"));
            earlier.type = "button";
            earlier.addEventListener("click", () => {
              earlier.remove();
              const box = endEl.appendChild(el("section", "lw-rd-earlier"));
              box.append(el("h4", "lw-rd-label2", "Earlier"));
              pageEl = box.appendChild(el("div", "lw-rd-tiles"));
              shown = 0;
              pageIn(10);
              endEl.append(more);
            });
          }
          markAll(end, feeds);
        }
      }
      main.scrollTop = 0;
    };
    // one selected pill that moves from item to item
    const select = b => {
      for (const x of list.querySelectorAll(".lw-rd-item")) x.setAttribute("aria-current", String(x === b));
      if (!b) return;
      pill.style.height = b.offsetHeight + "px";
      pill.style.transform = `translateY(${Math.round(b.getBoundingClientRect().top - list.getBoundingClientRect().top)}px)`;
      pill.style.opacity = "1";
    };
    const paintSide = () => {
      const feeds = data?.feeds || [];
      list.replaceChildren();
      const item = (f, label, mark) => {
        const b = list.appendChild(el("button", "lw-rd-item"));
        b.type = "button";
        b.dataset.f = f;
        if (mark) b.append(mark);
        b.append(el("span", "lw-ell", label));
        b.addEventListener("click", () => go(f));
        return b;
      };
      item("", "Today");
      item("week", unreadMode() ? "All unread" : "This week");
      item("saved", "Saved");
      list.append(el("div", "lw-rd-label", "Sources"));
      for (const f of newsFeeds()) {
        const got = feeds.find(x => x.url === f.url);
        const wrap = list.appendChild(el("div", "lw-rd-srow"));
        const b = item("src:" + f.url, f.name, brandMark(f.url, f.name, "lw-rd-mark"));
        wrap.append(b);
        if (!got && data) b.title = "Couldn’t load this feed";
        const x = wrap.appendChild(el("button", "lw-rd-x", "×"));
        x.type = "button";
        x.title = `Remove ${f.name}`;
        x.setAttribute("aria-label", x.title);
        x.addEventListener("click", () => {
          if (filter === "src:" + f.url) filter = "";
          newsWrite(newsFeeds().filter(y => y.url !== f.url));
          refresh(false);
        });
      }
      const topics = readerTopics(readerMix(feeds.map(f => ({ ...f, items: f.items.map(i => ({ ...i, srcUrl: f.url })) })), 30, 400), feeds);
      if (topics.length) {
        list.append(el("div", "lw-rd-label", "Topics"));
        for (const t of topics) {
          const k = t.name.toLowerCase();
          const wrap = list.appendChild(el("div", "lw-rd-srow"));
          wrap.append(item("cat:" + k, t.name));
          const x = wrap.appendChild(el("button", "lw-rd-x", "×"));
          x.type = "button";
          x.title = `Hide ${t.name}`;
          x.setAttribute("aria-label", x.title);
          x.addEventListener("click", () => {
            if (filter === "cat:" + k) filter = "";
            set({ topicsHidden: [...topicsHidden(), k] });
            painted = "";
            paint();
          });
        }
      }
      let cur = [...list.querySelectorAll(".lw-rd-item")].find(b => b.dataset.f === filter);
      if (!cur) {
        filter = "";
        cur = list.querySelector(".lw-rd-item");
      }
      pill.style.transition = "none"; // a repaint lands in place; only a pick glides
      select(cur);
      pill.getBoundingClientRect();
      pill.style.transition = "";
    };
    const updText = () => (data?.at ? "Updated " + ago(data.at) + (ago(data.at) === "now" ? "" : " ago") : "");
    const paint = () => {
      paintMode(false);
      upd.textContent = updText();
      const key = (data?.at || 0) + " " + newsFeeds().map(f => f.url).join(" ") + " " + [...topicsHidden()].join(",");
      if (key === painted) return;
      painted = key;
      paintSide();
      paintMain();
    };
    const refresh = force => {
      reload.classList.add("lw-busy");
      reload.disabled = true;
      getNews(force).then(d => {
        if (d?.feeds) data = d;
        else if (!data) data = { feeds: [], at: 0 };
      }).catch(() => {}).finally(() => {
        reload.classList.remove("lw-busy");
        reload.disabled = false;
        paint();
      });
    };
    reload.addEventListener("click", () => refresh(true));
    form.addEventListener("submit", async e => {
      e.preventDefault();
      let u = input.value.trim();
      if (!u) return;
      if (!/^https?:\/\//i.test(u)) u = "https://" + u;
      let origin = "";
      try {
        origin = new URL(u).origin + "/*";
      } catch (x) {
        msg.textContent = "That doesn’t look like a web address.";
        return;
      }
      // a site outside the extension's list needs the browser's OK once (asked here, while the click still counts)
      if (globalThis.chrome?.permissions) {
        const ok = await chrome.permissions.request({ origins: [origin] }).catch(() => false);
        if (!ok) {
          msg.textContent = "Allow access to that site to read its feed.";
          return;
        }
      }
      msg.textContent = "Looking for a feed…";
      addB.disabled = true;
      try {
        const f = await loadFeed(u);
        const feeds = newsFeeds();
        if (feeds.some(x => x.url === f.url)) msg.textContent = "Already in the list.";
        else if (feeds.length >= MAX_FEEDS) msg.textContent = `Up to ${MAX_FEEDS} feeds.`;
        else {
          newsWrite([...feeds, { name: f.title || hostOf(f.url), url: f.url }]);
          filter = "src:" + f.url;
          input.value = "";
          msg.textContent = "";
          refresh(false);
        }
      } catch (x) {
        msg.textContent = "No feed found at that address.";
      } finally {
        addB.disabled = false;
      }
    });
    // While the reader is open, the edition keeps up with the day: a fresh fetch every 10 minutes. New stories go in
    // at once when you're at the top; further down, a quiet "New stories" button waits instead of moving the page.
    const update = () => {
      getNews(true).then(d => {
        if (!d?.feeds || !rd.classList.contains("open")) return;
        const had = new Set((data?.feeds || []).flatMap(f => f.items.map(i => i.link)));
        data = d;
        upd.textContent = "Updated now";
        const fresh = d.feeds.some(f => f.items.some(i => !had.has(i.link)));
        if (!fresh) return;
        if (main.scrollTop < 80 || filter === "saved") {
          painted = "";
          paint();
        } else newBar.hidden = false;
      }).catch(() => {});
    };
    let timer = 0;
    const live = on => {
      clearInterval(timer);
      timer = on ? setInterval(update, 10 * 60 * 1000) : 0;
    };
    setInterval(() => {
      if (data?.at && rd.classList.contains("open")) upd.textContent = updText();
    }, 60 * 1000);
    // another tab changed the feed list or the hidden topics: repaint next time it's looked at
    onChange(keys => {
      if (keys.includes("news") || keys.includes("topicsHidden")) {
        painted = "";
        if (rd.classList.contains("open")) refresh(false);
      }
      if (keys.includes("saved") && filter === "saved" && rd.classList.contains("open")) paintMain();
      // a story opened in another tab dims here too (the list stays put until the next repaint: nothing jumps)
      if (keys.includes("read") || keys.includes("readBefore")) {
        readSet.clear();
        (Array.isArray(S.read) ? S.read : []).forEach(l => readSet.add(l));
        for (const r of rd.querySelectorAll(".lw-rd-row, .lw-rd-tile, .lw-rd-lead")) r.classList.toggle("read", isRead({ link: r.__link, at: r.__at }));
      }
      if (keys.includes("newsMode")) modeChanged();
    });
    // the cached edition paints at once; a fetch follows when it's older than 10 minutes
    if (S.newsCache?.feeds && S.newsCache.key === newsFeeds().map(f => f.url).join(" ")) data = S.newsCache;
    return { refresh, paint, main, live, stale: () => !data?.at || Date.now() - data.at > 10 * 60 * 1000,
      again: () => (filter === "saved" || unreadMode() ? paintMain() : null), go }; // Unread: what you read since leaves
  };
  const open = () => {
    built ??= build();
    rd.hidden = false;
    rd.getBoundingClientRect();
    rd.classList.add("open");
    btn.setAttribute("aria-expanded", "true");
    document.documentElement.classList.add("reading");
    built.paint();
    built.again();
    if (built.stale()) built.refresh(true); // older than 10 minutes: past the HTTP cache too
    built.live(true);
    built.main.focus({ preventScroll: true });
  };
  btn.addEventListener("click", () => (S.corner === "notes" ? notes.toggle() : rd?.classList.contains("open") ? close() : open()));
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && rd?.classList.contains("open") && !document.querySelector(".lw-panel:not(.leaving)")) {
      e.stopPropagation();
      close();
    }
  }, true);
  return { open, close, go: f => built?.go(f), notes };
}
