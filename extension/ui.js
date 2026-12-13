// Shared UI pieces: element helper, the settings panel (one at a time, next to what opened it), drag-to-reorder
// rows, keyboard reorder, a city search and a segmented control. Ported from the Firefox cfg section 7 on
// 2026-12-11; motion tokens from Labs' UI guidelines (Fluid Functionalism).

export const SPRING = "200ms linear(0, 0.5729, 0.8966, 0.9789, 0.996, 1, 1)"; // moderate tier
export const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export const el = (tag, cls, text) => {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
};

// a polite live region for reorder and add/remove announcements
let live = null;
export const say = text => {
  live ??= document.body.appendChild(Object.assign(el("div", "lw-sr"), { ariaLive: "polite" }));
  live.setAttribute("aria-live", "polite");
  live.textContent = "";
  setTimeout(() => (live.textContent = text), 50);
};

// FLIP: nodes jump to their new place in change(), then slide there from where they were.
export const flip = (nodes, change) => {
  const before = new Map(nodes.map(n => [n, n.getBoundingClientRect()]));
  change();
  for (const n of nodes) {
    const a = before.get(n);
    const b = n.getBoundingClientRect();
    const dx = a.left - b.left;
    const dy = a.top - b.top;
    if (reduce() || (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5)) {
      n.style.transition = n.style.transform = "";
      continue;
    }
    n.style.transition = "none";
    n.style.transform = `translate(${dx}px, ${dy}px)`;
    n.getBoundingClientRect();
    n.style.transition = `transform ${SPRING}`;
    n.style.transform = "";
    setTimeout(() => {
      if (!n.style.transform) n.style.transition = "";
    }, 300);
  }
};

// Drag to reorder: the item follows the pointer, the others slide out of its way, drop saves once. 5px of travel
// first, so a plain click still clicks; Escape cancels.
export const sortable = ({ item, grab, siblings, commit, onStart }) => {
  grab.addEventListener("pointerdown", e => {
    if (e.button !== 0) return;
    e.preventDefault(); // no text selection
    const start = e.clientY;
    let list = null;
    let from = 0;
    let to = 0;
    let rects = null;
    let size = 0;
    const begin = () => {
      list = siblings();
      from = to = list.indexOf(item);
      rects = list.map(n => n.getBoundingClientRect());
      const gap = list.length > 1 ? rects[1].top - rects[0].top - rects[0].height : 0;
      size = rects[from].height + gap;
      item.classList.add("lw-lifted");
      for (const n of list) if (n !== item) n.style.transition = reduce() ? "none" : `transform ${SPRING}`;
      onStart?.();
    };
    const move = ev => {
      let d = ev.clientY - start;
      if (!list) {
        if (Math.abs(d) < 5) return;
        begin();
      }
      const r = rects[from];
      d = Math.min(rects.at(-1).bottom - r.bottom, Math.max(rects[0].top - r.top, d));
      item.style.transform = `translateY(${d}px)`;
      const c = r.top + r.height / 2 + d;
      to = from;
      list.forEach((n, i) => {
        const mid = rects[i].top + rects[i].height / 2;
        let shift = 0;
        if (i < from && c <= mid) {
          shift = size;
          to--;
        } else if (i > from && c >= mid) {
          shift = -size;
          to++;
        }
        if (n !== item) n.style.transform = shift ? `translateY(${shift}px)` : "";
      });
    };
    const stop = cancel => {
      document.removeEventListener("pointermove", move, true);
      document.removeEventListener("pointerup", up, true);
      document.removeEventListener("pointercancel", cancelled, true);
      removeEventListener("keydown", esc, true);
      if (!list) return;
      const swallow = ev => { // the click that ends a drag must not do anything
        ev.stopPropagation();
        ev.preventDefault();
      };
      addEventListener("click", swallow, true);
      setTimeout(() => removeEventListener("click", swallow, true), 0);
      const at = cancel ? from : to;
      const order = list.filter(n => n !== item);
      order.splice(at, 0, item);
      const anchor = list.at(-1).nextSibling;
      flip(list, () => {
        for (const n of list) n.style.transition = n.style.transform = "";
        item.classList.remove("lw-lifted");
        if (at !== from) order.forEach(n => n.parentNode.insertBefore(n, anchor));
      });
      if (at !== from) commit(order, at);
    };
    const up = () => stop(false);
    const cancelled = () => stop(true);
    const esc = ev => {
      if (ev.key === "Escape" && list) {
        ev.stopPropagation();
        stop(true);
      }
    };
    document.addEventListener("pointermove", move, true);
    document.addEventListener("pointerup", up, true);
    document.addEventListener("pointercancel", cancelled, true);
    addEventListener("keydown", esc, true);
  });
};
// Keyboard for the same: arrow keys on the grip move the item one place.
export const arrowMove = (grip, item, siblings, commit) => {
  grip.addEventListener("keydown", e => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    e.stopPropagation();
    const list = siblings();
    const from = list.indexOf(item);
    const at = from + (e.key === "ArrowDown" ? 1 : -1);
    if (at < 0 || at >= list.length) return;
    const order = list.filter(n => n !== item);
    order.splice(at, 0, item);
    const anchor = list.at(-1).nextSibling;
    flip(list, () => order.forEach(n => n.parentNode.insertBefore(n, anchor)));
    grip.focus();
    commit(order, at);
  });
};
export const grip = label => {
  const g = el("button", "lw-grip");
  g.type = "button";
  g.setAttribute("aria-label", label);
  g.title = "Drag to reorder";
  return g;
};

// --- settings panel: one at a time, fixed, under its owner (above it when the window is too short)
let panel = null;
let panelOwner = null;
export const panelOf = () => ({ panel, owner: panelOwner });
export const closePanel = () => {
  if (!panel) return;
  const p = panel;
  panelOwner?.classList.remove("open");
  panelOwner?.setAttribute("aria-expanded", "false");
  panel = panelOwner = null;
  for (const n of document.querySelectorAll(".lw-picked")) n.classList.remove("lw-picked");
  p.classList.add("leaving");
  const done = () => p.remove();
  setTimeout(done, 120 + 100);
  p.addEventListener("animationend", done, { once: true });
};
let seq = 0;
export const openPanel = (owner, fill, width = 300) => {
  const reopen = panelOwner === owner;
  closePanel();
  if (reopen) return null;
  const p = (panel = document.body.appendChild(el("div", "lw-panel")));
  p.setAttribute("role", "dialog");
  panelOwner = owner;
  owner.classList.add("open");
  owner.setAttribute("aria-expanded", "true");
  const r = owner.getBoundingClientRect();
  const w = Math.min(width, innerWidth - 24);
  // a corner card keeps the panel on its side; a centred owner gets it centred under it
  const mid = r.left + r.width / 2;
  const left = owner.dataset.align === "start" ? Math.max(r.left, 12)
    : owner.dataset.align === "end" ? Math.min(r.right, innerWidth - 12) - w
    : Math.min(Math.max(mid - w / 2, 12), innerWidth - 12 - w);
  Object.assign(p.style, { width: w + "px", left: left + "px" });
  fill(p);
  const title = p.querySelector(".lw-ptitle");
  if (title) {
    title.id = "lw-pt-" + ++seq;
    p.setAttribute("aria-labelledby", title.id);
  }
  p.addEventListener("focusout", e => { // tabbing out of the panel closes it
    const t = e.relatedTarget;
    if (t && panel === p && !p.contains(t) && !owner.contains(t)) closePanel();
  });
  const below = innerHeight - r.bottom - 16;
  const above = r.top - 16;
  const h = p.offsetHeight;
  if (h <= below || below >= above) Object.assign(p.style, { top: r.bottom + 8 + "px", maxHeight: below + "px" });
  else {
    const ph = Math.min(h, above);
    Object.assign(p.style, { top: r.top - 8 - ph + "px", maxHeight: above + "px", transformOrigin: "bottom center" });
  }
  p.querySelector("input:not(:disabled)")?.focus();
  return p;
};
document.addEventListener("pointerdown", e => {
  if (!panel) return;
  const path = e.composedPath();
  if (!path.some(n => n === panel || n === panelOwner)) closePanel();
}, true);
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && panel) {
    e.stopPropagation();
    const owner = panelOwner;
    closePanel();
    (owner.querySelector?.(".lw-dock-edit") || owner).focus?.();
  }
}, true);

// A clickable card that opens a panel.
export const tappable = (card, label, fill, width) => {
  card.classList.add("lw-tap");
  card.tabIndex = 0;
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", label);
  card.setAttribute("aria-expanded", "false");
  card.setAttribute("aria-haspopup", "dialog");
  card.addEventListener("click", () => openPanel(card, fill, width));
  card.addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target === card) {
      e.preventDefault();
      openPanel(card, fill, width);
    }
  });
};

// City search: Open-Meteo's free geocoder (no key), which also gives each city's time zone.
export const searchPlaces = async q => {
  const u = "https://geocoding-api.open-meteo.com/v1/search?count=6&language=en&format=json&name=" + encodeURIComponent(q);
  const j = await (await fetch(u, { credentials: "omit" })).json();
  return (j.results || []).map(p => ({ name: p.name, region: p.admin1 || "", country: p.country || p.country_code || "",
    lat: p.latitude, lon: p.longitude, tz: p.timezone }));
};
// A city search box with results; onPick(place) runs when one is chosen. Arrows move, Enter picks.
export const citySearch = (box, placeholder, onPick) => {
  const input = box.appendChild(el("input", "lw-input"));
  input.placeholder = placeholder;
  input.setAttribute("aria-label", placeholder);
  input.spellcheck = false;
  const results = box.appendChild(el("div", "lw-results"));
  let timer = 0;
  let n = 0;
  let found = [];
  let active = 0;
  const hint = text => results.replaceChildren(el("div", "lw-hint lw-muted", text));
  const mark = () => [...results.querySelectorAll(".lw-res")].forEach((b, i) => b.classList.toggle("active", i === active));
  const show = list => {
    found = list;
    active = 0;
    results.replaceChildren();
    if (!list.length && input.value.trim().length > 1) hint("No cities found");
    for (const p of list) {
      const b = results.appendChild(el("button", "lw-res"));
      b.type = "button";
      b.append(el("span", "", p.name), el("span", "lw-muted lw-ell", [p.region, p.country].filter(Boolean).join(", ")));
      b.addEventListener("click", () => onPick(p));
    }
    mark();
  };
  input.addEventListener("input", () => {
    clearTimeout(timer);
    const q = input.value.trim();
    n++;
    if (q.length < 2) return show([]);
    timer = setTimeout(async () => {
      const my = ++n;
      hint("Searching…");
      try {
        const list = await searchPlaces(q);
        if (my === n) show(list);
      } catch (e) {
        if (my === n) {
          found = [];
          hint("Couldn't reach city search. Check your connection.");
        }
      }
    }, 250);
  });
  input.addEventListener("keydown", e => {
    if (e.key === "Enter" && found[active]) onPick(found[active]);
    else if ((e.key === "ArrowDown" || e.key === "ArrowUp") && found.length) {
      e.preventDefault();
      active = (active + (e.key === "ArrowDown" ? 1 : -1) + found.length) % found.length;
      mark();
      results.querySelector(".lw-res.active")?.scrollIntoView({ block: "nearest" });
    }
  });
  return { input, clear: () => { input.value = ""; show([]); } };
};

export const segmented = (options, current, onChange) => {
  const seg = el("div", "lw-seg");
  seg.setAttribute("role", "group");
  for (const [value, label] of options) {
    const b = seg.appendChild(el("button", "", label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(value === current));
    b.addEventListener("click", () => {
      for (const x of seg.children) x.setAttribute("aria-pressed", String(x === b));
      onChange(value);
    });
  }
  return seg;
};

// --- a small menu at the pointer (right-click): a grey heading, radio items with a check; arrows, Home/End, Enter,
// Esc. Chromium pages have no native menu of their own; this stands in for the Firefox cfg's context menus (2026-12-13).
let menuEl = null;
let menuOpener = null;
export const closeMenu = (refocus = null) => {
  if (!menuEl) return;
  const m = menuEl;
  menuEl = null;
  m.classList.add("leaving");
  const done = () => m.remove();
  setTimeout(done, 60 + 100);
  m.addEventListener("animationend", done, { once: true });
  refocus?.focus?.({ preventScroll: true });
};
export const showMenu = (e, items) => {
  e.preventDefault();
  closeMenu();
  closePanel();
  const opener = (menuOpener = e.target.closest?.("button, a, input") || null);
  const m = (menuEl = document.body.appendChild(el("div", "lw-menu")));
  m.setAttribute("role", "menu");
  for (const it of items) {
    if (it === "-") {
      m.appendChild(el("div", "lw-msep")).setAttribute("role", "separator");
      continue;
    }
    if (!it.run) { // the heading names the menu for screen readers
      m.appendChild(el("div", "lw-mhead", it.label)).setAttribute("aria-hidden", "true");
      m.setAttribute("aria-label", it.label);
      continue;
    }
    const b = m.appendChild(el("button", "lw-mitem", it.label));
    b.type = "button";
    b.tabIndex = -1;
    if ("checked" in it) {
      b.setAttribute("role", "menuitemradio");
      b.setAttribute("aria-checked", String(!!it.checked));
    } else b.setAttribute("role", "menuitem");
    b.addEventListener("click", () => {
      closeMenu(opener);
      it.run();
    });
  }
  const w = m.offsetWidth;
  const h = m.offsetHeight;
  const x = e.clientX || opener?.getBoundingClientRect().left || 0;
  const y = e.clientY || opener?.getBoundingClientRect().top || 0;
  const up = y + h > innerHeight - 8;
  Object.assign(m.style, { left: Math.max(8, Math.min(x, innerWidth - w - 8)) + "px", top: (up ? Math.max(8, y - h) : y) + "px" });
  if (up) m.style.transformOrigin = "bottom left";
  const btns = [...m.querySelectorAll(".lw-mitem")];
  // from the keyboard (the menu key, Shift-F10: no pointer position) the checked item takes focus; from the mouse the
  // menu itself does, so no item looks picked until you point at it or press an arrow (as in macOS menus)
  m.tabIndex = -1;
  const fromKeys = e.pointerType === "" || e.pointerId === -1 || (!e.clientX && !e.clientY); // menu key, Shift-F10
  if (fromKeys) (btns.find(b => b.getAttribute("aria-checked") === "true") || btns[0])?.focus({ preventScroll: true });
  else m.focus({ preventScroll: true });
  m.addEventListener("keydown", ev => {
    const i = btns.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i < 0 ? btns.length - 1 : i - 1, Home: 0, End: btns.length - 1 }[ev.key];
    if (to != null) {
      ev.preventDefault();
      btns[(to + btns.length) % btns.length].focus();
    } else if (ev.key === "Tab") {
      ev.preventDefault();
      closeMenu(opener);
    }
  });
};
document.addEventListener("pointerdown", e => {
  if (menuEl && !e.composedPath().includes(menuEl)) closeMenu();
}, true);
// Esc closes the menu first, before the checklist, a panel or the reader under it: this listener is registered when
// ui.js loads, ahead of theirs, and stops the event there
document.addEventListener("keydown", e => {
  if (e.key !== "Escape" || !menuEl) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  closeMenu(menuOpener);
}, true);
addEventListener("blur", () => closeMenu());
addEventListener("resize", () => closeMenu());
