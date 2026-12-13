// Clocks (top left), weather (top right), the two shortcut docks and the photo's story (bottom left). Ported from
// the Firefox cfg sections 7, 7f, 7g and 16 on 2026-12-11. Weather is Open-Meteo only (Firefox used Mozilla's
// Merino, which only Firefox can call).
import { S, set, onChange } from "./store.js";
import { el, say, tappable, openPanel, closePanel, panelOf, citySearch, segmented, sortable, arrowMove, grip } from "./ui.js";
import { LOGO_HOSTS, LOGO_TILE, logoUrl } from "./logos.js";
import { hostOf, normUrl } from "./feeds.js";

const MAX_CLOCKS = 6;
const MAX_LINKS = 8;
const ICON = n => `icons/weather/${n}.svg`;
const tzCity = tz => tz.split("/").pop().replace(/_/g, " ");

// --- clocks: the first city of the list large with its date under it, the others in list order with their offset
// from it (a U+2212 minus when behind). The time column fits "12:17 PM".
const clockZones = () => {
  let zones = (Array.isArray(S.clocks) ? S.clocks : []).filter(z => z?.tz).slice(0, MAX_CLOCKS);
  if (!zones.length) {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    zones = [{ tz, name: tzCity(tz) }];
  }
  return zones;
};
// minutes ahead of UTC in a zone, from its wall clock (no offset-string parsing)
const offMin = (tz, now) => {
  const p = {};
  for (const x of new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" }).formatToParts(now)) p[x.type] = +x.value;
  return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(now / 60000) * 60000) / 60000);
};
const offText = d => {
  if (!d) return "";
  const a = Math.abs(d);
  return (d > 0 ? "+" : "−") + Math.floor(a / 60) + (a % 60 ? ":" + String(a % 60).padStart(2, "0") : "") + " h";
};

export function buildClocks(root) {
  const card = root.appendChild(el("div", "lw-card lw-clocks"));
  card.dataset.align = "start";
  const body = card.appendChild(el("div"));
  let rows = [];
  let here = "";
  let homeT = null;
  let homeS = null;
  let homeName = "";
  const timeIn = (tz, now) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: S.hour12 ? "numeric" : "2-digit", minute: "2-digit", hourCycle: S.hour12 ? "h12" : "h23" }).format(now);
  const paintTimes = () => {
    const now = new Date();
    let hereOff = 0;
    try {
      hereOff = offMin(here, now);
      const ht = timeIn(here, now);
      if (homeT.textContent !== ht) homeT.textContent = ht;
      const hs = homeName + " · " + new Intl.DateTimeFormat("en-US", { timeZone: here, weekday: "short", month: "short", day: "numeric" }).format(now);
      if (homeS.textContent !== hs) homeS.textContent = hs;
    } catch (e) {}
    for (const { z, r, t, o } of rows) {
      let time = "--:--";
      let hour = 12;
      let off = "";
      try {
        time = timeIn(z.tz, now);
        hour = +new Intl.DateTimeFormat("en-US", { timeZone: z.tz, hour: "numeric", hourCycle: "h23" }).format(now);
        off = offText(offMin(z.tz, now) - hereOff);
      } catch (e) {}
      r.classList.toggle("night", hour < 7 || hour >= 19); // sun 7:00-18:59, moon otherwise
      if (t.textContent !== time) t.textContent = time; // in place: only the text changes
      if (o.textContent !== off) o.textContent = off;
    }
  };
  const repaint = () => {
    body.replaceChildren();
    const zones = clockZones();
    here = zones[0].tz;
    homeName = zones[0].name;
    const home = body.appendChild(el("div", "lw-home"));
    homeT = home.appendChild(el("div", "lw-htime", "--:--"));
    homeS = home.appendChild(el("div", "lw-hsub", homeName));
    rows = zones.slice(1).map(z => {
      const r = body.appendChild(el("div", "lw-clock"));
      r.append(el("span", "lw-dn"), el("span", "lw-ell lw-cname", z.name));
      const t = r.appendChild(el("span", "lw-time", "--:--"));
      return { z, r, t, o: r.appendChild(el("span", "lw-off")) };
    });
    paintTimes();
    card.__panelRepaint?.();
  };
  const tick = () => {
    paintTimes();
    setTimeout(tick, 60000 - (Date.now() % 60000) + 50);
  };
  repaint();
  tick();
  addEventListener("focus", paintTimes); // a tab left open for hours catches up at once
  onChange(keys => {
    if (keys.includes("clocks") || keys.includes("hour12")) repaint();
  });

  tappable(card, "Clocks, click to edit", p => {
    p.append(el("div", "lw-ptitle", "Clocks"));
    const list = p.appendChild(el("div", "lw-zones"));
    const save = zones => {
      set({ clocks: zones });
      repaint();
    };
    const zinfo = z => {
      const now = new Date();
      try {
        const off = new Intl.DateTimeFormat("en-US", { timeZone: z.tz, timeZoneName: "shortOffset" }).formatToParts(now).find(x => x.type === "timeZoneName")?.value || "";
        return `${off.replace("-", "−")} · ${timeIn(z.tz, now)}`;
      } catch (e) {
        return z.tz;
      }
    };
    let search = null;
    const limit = () => {
      const full = clockZones().length >= MAX_CLOCKS;
      search.input.disabled = full;
      search.input.placeholder = full ? `Up to ${MAX_CLOCKS} cities` : "Add a city";
    };
    const zoneRows = () => [...list.querySelectorAll(":scope > .lw-zone")];
    const paintList = () => {
      list.replaceChildren();
      const zones = clockZones();
      for (const z of zones) {
        const r = list.appendChild(el("div", "lw-zone"));
        r.__z = z;
        const g = r.appendChild(grip(`Reorder ${z.name}`));
        r.append(el("span", "lw-ell lw-name", z.name), el("span", "lw-muted lw-zinfo", zinfo(z)));
        r.title = z.tz.replace(/_/g, " ");
        const x = r.appendChild(el("button", "lw-x", "×"));
        x.type = "button";
        x.setAttribute("aria-label", `Remove ${z.name}`);
        x.disabled = zones.length < 2;
        x.addEventListener("click", () => {
          save(clockZones().filter(y => !(y.tz === z.tz && y.name === z.name)));
          say(`${z.name} removed`);
        });
        const commit = (order, at) => {
          list.__quiet = true; // the list already shows the new order
          save(order.map(n => n.__z));
          list.__quiet = false;
          say(`${z.name}, position ${at + 1} of ${order.length}`);
        };
        sortable({ item: r, grab: g, siblings: zoneRows, commit });
        arrowMove(g, r, zoneRows, commit);
      }
    };
    card.__panelRepaint = () => {
      if (!list.isConnected) {
        card.__panelRepaint = null;
        return;
      }
      if (!list.__quiet) paintList();
      limit();
    };
    paintList();
    p.append(el("div", "lw-sep"));
    const box = p.appendChild(el("div"));
    search = citySearch(box, "Add a city", place => {
      const zones = clockZones();
      if (!place.tz || zones.length >= MAX_CLOCKS) return;
      search.clear();
      if (zones.some(z => z.tz === place.tz && z.name === place.name)) return;
      save([...zones, { tz: place.tz, name: place.name }]);
      say(`${place.name} added`);
    });
    limit();
    p.append(el("div", "lw-sep"));
    const opt = p.appendChild(el("div", "lw-opt"));
    opt.append(el("span", "", "Time format"));
    opt.append(segmented([[false, "24h"], [true, "12h"]], !!S.hour12, v => {
      set({ hour12: v });
      repaint();
    }));
  }, 320);
  return card;
}

// --- weather: Open-Meteo for the chosen city, every 30 min (cached in storage for every tab); after a failure,
// again in 1 min, then 2, 4… up to 30.
const WMO = c =>
  c === 0 ? ["Clear", "sunny", "night-clear"] : c === 1 ? ["Mostly clear", "mostly-sunny", "night-mostly-clear"]
  : c === 2 ? ["Partly cloudy", "partly-sunny", "night-mostly-clear"] : c === 3 ? ["Cloudy", "cloudy", "cloudy"]
  : c <= 48 ? ["Fog", "fog", "fog"] : c <= 57 ? ["Drizzle", "showers", "night-partly-cloudy-with-showers"]
  : c <= 65 ? ["Rain", "rain", "rain"] : c <= 67 ? ["Freezing rain", "freezing-rain", "freezing-rain"]
  : c <= 77 ? ["Snow", "snow", "snow"] : c <= 82 ? ["Showers", "showers", "night-partly-cloudy-with-showers"]
  : c <= 86 ? ["Snow showers", "flurries", "night-mostly-cloudy-with-flurries"]
  : ["Thunderstorms", "thunderstorms", "night-partly-cloudy-with-thunderstorms"];
const deg = c => (typeof c !== "number" ? "–" : Math.round(S.units === "f" ? c * 9 / 5 + 32 : c) + "°");
let wPending = null;
// no city yet: the city of your time zone, looked up once on Open-Meteo and kept (change it from the panel)
let autoTried = false;
const autoPlace = async () => {
  if (autoTried) return null;
  autoTried = true;
  try {
    const city = tzCity(Intl.DateTimeFormat().resolvedOptions().timeZone);
    const r = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`, { credentials: "omit" });
    const g = (await r.json())?.results?.[0];
    if (!g || typeof g.latitude !== "number") return null;
    const place = { name: g.name, country: g.country || "", lat: g.latitude, lon: g.longitude };
    if (!S.weatherPlace) set({ weatherPlace: place });
    return S.weatherPlace;
  } catch (e) {
    return null;
  }
};
const getWeather = async () => {
  const place = S.weatherPlace || await autoPlace();
  if (!place || typeof place.lat !== "number") return null;
  const key = `${place.lat},${place.lon}`;
  const c = S.weatherCache;
  if (c?.key === key && c.data && Date.now() - c.at < 30 * 60 * 1000) return Promise.resolve(c.data);
  if (wPending?.key === key) return wPending.p;
  const p = (async () => {
    try {
      const u = `https://api.open-meteo.com/v1/forecast?latitude=${place.lat}&longitude=${place.lon}&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&forecast_days=1&timezone=auto`;
      const j = await (await fetch(u, { credentials: "omit" })).json();
      const [summary, day, night] = WMO(j.current.weather_code);
      const byDay = { "Clear": "Sunny", "Mostly clear": "Mostly sunny" }; // the daytime words
      const data = { c: j.current.temperature_2m, hi: j.daily.temperature_2m_max[0], lo: j.daily.temperature_2m_min[0],
        summary: (j.current.is_day && byDay[summary]) || summary, icon: j.current.is_day ? day : night, city: place.name,
        url: `https://www.accuweather.com/en/search-locations?query=${encodeURIComponent(place.name)}` };
      set({ weatherCache: { key, at: Date.now(), data } });
      return data;
    } catch (e) {
      console.warn(`weather error: ${e}`);
      return null;
    }
  })().finally(() => {
    if (wPending?.p === p) wPending = null;
  });
  wPending = { key, p };
  return p;
};

export function buildWeather(root) {
  const card = root.appendChild(el("div", "lw-card lw-weather"));
  card.dataset.align = "end";
  const body = card.appendChild(el("div", "lw-wbody"));
  const icon = body.appendChild(el("img", "lw-wicon"));
  icon.alt = "";
  icon.src = ICON("partly-sunny");
  icon.style.opacity = "0.4";
  const temp = body.appendChild(el("div", "lw-temp", "–°"));
  const summary = body.appendChild(el("div", "lw-wtext lw-ell", "Loading weather…"));
  let last = null;
  let retry = 60 * 1000;
  let timer = 0;
  const paint = d => {
    last = d;
    if (!d) {
      icon.style.visibility = "hidden";
      temp.textContent = "–°";
      summary.textContent = "Weather unavailable";
      return;
    }
    icon.src = ICON(d.icon);
    icon.style.opacity = icon.style.visibility = "";
    temp.textContent = deg(d.c);
    summary.textContent = d.summary || "";
    card.setAttribute("aria-label", `Weather in ${d.city}: ${deg(d.c)}, ${d.summary}. Click to change the city`);
  };
  const refresh = () => {
    clearTimeout(timer);
    getWeather().then(d => {
      paint(d);
      retry = d ? 60 * 1000 : Math.min(retry * 2, 30 * 60 * 1000);
      timer = setTimeout(refresh, d ? 30 * 60 * 1000 + 1000 : retry / 2);
    });
  };
  refresh();
  onChange(keys => {
    if (keys.includes("units")) paint(last);
    if (keys.includes("weatherPlace")) refresh();
    else if (keys.includes("weatherCache") && S.weatherCache?.data) paint(S.weatherCache.data);
  });
  tappable(card, "Weather, click to change the city", p => {
    const place = S.weatherPlace;
    p.append(el("div", "lw-ptitle", "Weather"));
    const now = p.appendChild(el("div", "lw-opt"));
    now.append(el("span", "lw-ell", place ? `${place.name}${place.country ? ", " + place.country : ""}` : "No city yet"));
    if (!last && place) {
      const again = now.appendChild(el("button", "lw-btn", "Try again"));
      again.type = "button";
      again.addEventListener("click", () => {
        closePanel();
        summary.textContent = "Loading weather…";
        refresh();
      });
    }
    const box = p.appendChild(el("div"));
    box.style.marginBlockStart = "6px";
    citySearch(box, "Search for a city", pl => {
      set({ weatherPlace: { name: pl.name, country: pl.country, lat: pl.lat, lon: pl.lon } });
      closePanel();
      summary.textContent = "Loading weather…";
      icon.style.opacity = "0.4";
      refresh();
    });
    p.append(el("div", "lw-sep"));
    const opt = p.appendChild(el("div", "lw-opt"));
    opt.append(el("span", "", "Units"));
    opt.append(segmented([["c", "°C"], ["f", "°F"]], S.units === "f" ? "f" : "c", v => {
      set({ units: v });
      paint(last);
    }));
    if (last?.url) {
      const more = p.appendChild(el("div", "lw-opt"));
      const a = more.appendChild(el("a", "lw-link", "Full forecast"));
      a.href = last.url;
    }
  }, 300);
  return card;
}

// --- shortcut docks: logos in one colour; click opens the site (Cmd or middle click: new tab, Shift: new window,
// the browser's own link handling). Right-click a logo, or the gear beside the pill on hover, to change, add,
// remove or reorder them.
const DOCKS = [{ key: "links", label: "Shortcuts", cls: "lw-dock-personal" },
  { key: "linksWork", label: "More shortcuts", cls: "lw-dock-work" }];
const linksRead = D => (Array.isArray(S[D.key]) ? S[D.key] : []).filter(l => l && normUrl(l.url)).slice(0, MAX_LINKS)
  .map(l => ({ name: String(l.name || hostOf(l.url)), url: normUrl(l.url) }));
let otherDocks = () => {}; // a change in one bar can show or hide the other (the second appears once the first is full)
const linksWrite = (list, D) => {
  set({ [D.key]: list.map(l => ({ name: l.name, url: l.url })) });
  otherDocks(D.key);
};
const faviconUrl = url => (globalThis.chrome?.runtime?.id
  ? `/_favicon/?pageUrl=${encodeURIComponent(url)}&size=32` // the browser's saved favicon for the site
  : `https://www.google.com/s2/favicons?sz=32&domain=${encodeURIComponent(hostOf(url))}`);
export const siteIcon = l => {
  const brand = LOGO_HOSTS.find(([re]) => re.test(hostOf(l.url)))?.[1];
  if (brand && logoUrl(brand) && !LOGO_TILE.has(brand)) {
    const i = el("span", "lw-logo");
    i.style.setProperty("--lw-logo", logoUrl(brand));
    return i;
  }
  const img = el("img", "lw-fav");
  img.alt = "";
  img.src = faviconUrl(l.url);
  return img;
};

export function buildDocks(root) {
  const docks = root.appendChild(el("div", "lw-docks"));
  const paints = [];
  for (const D of DOCKS) {
    const dock = docks.appendChild(el("nav", "lw-dock " + D.cls));
    dock.setAttribute("aria-label", D.label);
    const editBtn = el("button", "lw-dock-edit");
    editBtn.type = "button";
    editBtn.setAttribute("aria-label", `Edit ${D.label.toLowerCase()}`);
    editBtn.title = `Edit ${D.label.toLowerCase()}`;
    editBtn.setAttribute("aria-haspopup", "dialog");
    let editAt = -1; // which shortcut the panel's form edits; -1 = add a new one
    const fillDock = p => {
      p.append(el("div", "lw-ptitle", D.label));
      const list = p.appendChild(el("div", "lw-zones"));
      p.append(el("div", "lw-sep"));
      const form = p.appendChild(el("form", "lw-form"));
      const ftitle = form.appendChild(el("div", "lw-ptitle"));
      const addr = form.appendChild(el("input", "lw-input lw-plain"));
      addr.setAttribute("aria-label", "Site address");
      addr.spellcheck = false;
      const name = form.appendChild(el("input", "lw-input lw-plain"));
      name.placeholder = "Name (optional)";
      name.setAttribute("aria-label", "Name");
      const err = form.appendChild(el("div", "lw-err"));
      err.setAttribute("role", "alert");
      const actions = form.appendChild(el("div", "lw-actions"));
      const cancel = actions.appendChild(el("button", "lw-btn lw-quiet", "Cancel"));
      cancel.type = "button";
      const ok = actions.appendChild(el("button", "lw-btn"));
      ok.type = "submit";
      const rows = () => [...list.querySelectorAll(":scope > .lw-zone")];
      const setForm = at => {
        const links = linksRead(D);
        editAt = at >= 0 && at < links.length ? at : -1;
        const full = editAt < 0 && links.length >= MAX_LINKS;
        ftitle.textContent = editAt >= 0 ? `Edit ${links[editAt].name}` : "Add a site";
        addr.value = editAt >= 0 ? links[editAt].url : "";
        name.value = editAt >= 0 ? links[editAt].name : "";
        addr.disabled = name.disabled = ok.disabled = full;
        addr.placeholder = full ? `Up to ${MAX_LINKS} shortcuts` : "Site address, like nytimes.com";
        ok.textContent = editAt >= 0 ? "Save" : "Add";
        cancel.hidden = editAt < 0;
        err.textContent = "";
        rows().forEach((r, i) => r.classList.toggle("lw-editing", i === editAt));
        for (const [i, a] of [...dock.querySelectorAll(".lw-site")].entries()) a.classList.toggle("lw-picked", i === editAt);
      };
      const paintList = () => {
        list.replaceChildren();
        const links = linksRead(D);
        links.forEach((l, i) => {
          const r = list.appendChild(el("div", "lw-zone lw-click"));
          r.__l = l;
          r.tabIndex = 0;
          r.setAttribute("role", "button");
          r.setAttribute("aria-label", `Edit ${l.name}`);
          const g = r.appendChild(grip(`Reorder ${l.name}`));
          r.append(siteIcon(l), el("span", "lw-ell lw-name", l.name), el("span", "lw-muted lw-ell lw-host", hostOf(l.url)));
          r.title = l.url;
          const x = r.appendChild(el("button", "lw-x", "×"));
          x.type = "button";
          x.setAttribute("aria-label", `Remove ${l.name}`);
          x.disabled = links.length < 2;
          x.addEventListener("click", e => {
            e.stopPropagation();
            editAt = -1;
            linksWrite(linksRead(D).filter((_, j) => j !== i), D);
            paint();
            say(`${l.name} removed`);
          });
          const pick = () => {
            setForm(i);
            addr.focus();
            addr.select();
          };
          r.addEventListener("click", e => {
            if (!e.composedPath().some(n => n.classList?.contains("lw-grip") || n.classList?.contains("lw-x"))) pick();
          });
          r.addEventListener("keydown", e => {
            if ((e.key === "Enter" || e.key === " ") && e.target === r) {
              e.preventDefault();
              pick();
            }
          });
          const commit = (order, at) => {
            list.__quiet = true;
            editAt = -1;
            linksWrite(order.map(n => n.__l), D);
            paint();
            list.__quiet = false;
            say(`${l.name}, position ${at + 1} of ${order.length}`);
          };
          sortable({ item: r, grab: g, siblings: rows, commit });
          arrowMove(g, r, rows, commit);
        });
      };
      dock.__panelRepaint = () => {
        if (!list.isConnected) {
          dock.__panelRepaint = null;
          return;
        }
        if (!list.__quiet) paintList();
        setForm(editAt);
      };
      form.addEventListener("submit", e => {
        e.preventDefault();
        const url = normUrl(addr.value);
        if (!url) {
          err.textContent = "That doesn't look like a web address.";
          addr.focus();
          return;
        }
        const links = linksRead(D);
        const entry = { name: name.value.trim() || hostOf(url), url };
        const at = editAt;
        editAt = -1;
        if (at >= 0) links[at] = entry;
        else links.push(entry);
        linksWrite(links, D);
        paint();
        say(at >= 0 ? `${entry.name} saved` : `${entry.name} added`);
        addr.focus();
      });
      cancel.addEventListener("click", () => {
        setForm(-1);
        addr.focus();
      });
      paintList();
      setForm(editAt);
    };
    const openDockPanel = at => {
      editAt = at;
      if (panelOf().owner === dock) { // already open: just point the form at that shortcut
        dock.__panelRepaint?.();
        return;
      }
      openPanel(dock, fillDock, 340);
      const input = panelOf().panel?.querySelector(".lw-form input");
      if (input && at >= 0) input.select();
    };
    const paint = () => {
      const links = linksRead(D);
      // empty: the first bar offers a "+" for its first shortcut; the second appears once the first is full
      const offer = !links.length && (D.key === "links" || linksRead(DOCKS[0]).length >= MAX_LINKS);
      dock.hidden = !links.length && !offer;
      dock.replaceChildren();
      if (offer) {
        const add = dock.appendChild(el("button", "lw-site lw-site-add"));
        add.type = "button";
        add.title = add.ariaLabel = "Add a shortcut";
        add.appendChild(el("span", "lw-logo")).style.setProperty("--lw-logo", 'url("icons/ui/plus.svg")');
        add.addEventListener("click", () => openDockPanel(-1));
      }
      links.forEach((l, i) => {
        const a = dock.appendChild(el("a", "lw-site"));
        a.href = l.url;
        a.title = l.name;
        a.setAttribute("aria-label", l.name);
        a.append(siteIcon(l));
        a.addEventListener("contextmenu", e => {
          e.preventDefault();
          openDockPanel(i);
        });
      });
      dock.append(editBtn);
      dock.__panelRepaint?.();
    };
    editBtn.addEventListener("click", () => {
      if (panelOf().owner === dock) closePanel();
      else openDockPanel(-1);
    });
    paint();
    paints.push([D.key, paint]);
  }
  otherDocks = key => paints.forEach(([k, paint]) => k !== key && paint());
  onChange(keys => {
    for (const [k, paint] of paints) if (keys.includes(k) || (k === "linksWork" && keys.includes("links"))) paint();
  });
  return docks;
}

// --- the photo's story, bottom left: headline and credit; the ⓘ button opens Bing's text with the quiz and map
// (bing.com links only).
export function buildStory(root) {
  const story = root.appendChild(el("div", "lw-story"));
  const sPanel = story.appendChild(el("div", "lw-spanel"));
  sPanel.id = "lw-story-panel";
  sPanel.setAttribute("role", "dialog");
  const sBtn = story.appendChild(el("button", "lw-sbtn"));
  sBtn.type = "button";
  sBtn.setAttribute("aria-controls", sPanel.id);
  sBtn.appendChild(el("span", "lw-sinfo", "i")).setAttribute("aria-hidden", "true");
  const sHead = sBtn.appendChild(el("span", "lw-shead lw-ell"));
  const sCredit = story.appendChild(el("div", "lw-scredit"));
  const setOpen = open => {
    story.classList.toggle("open", open);
    sBtn.setAttribute("aria-expanded", String(open));
    sPanel.setAttribute("aria-hidden", String(!open));
    sPanel.inert = !open;
  };
  sBtn.addEventListener("click", () => setOpen(!story.classList.contains("open")));
  document.addEventListener("pointerdown", e => {
    if (story.classList.contains("open") && !e.composedPath().includes(story)) setOpen(false);
  }, true);
  document.addEventListener("keydown", e => {
    if (e.key === "Escape" && story.classList.contains("open")) {
      e.stopPropagation();
      setOpen(false);
      sBtn.focus();
    }
  }, true);
  const paint = ph => {
    story.hidden = !ph;
    if (!ph) return setOpen(false);
    sHead.textContent = ph.head || ph.title || "Photo of the day";
    sBtn.setAttribute("aria-label", `About this photo: ${sHead.textContent}`);
    sCredit.textContent = [ph.title, ph.copy].filter(Boolean).join(" · ");
    sPanel.replaceChildren();
    sPanel.append(el("div", "lw-sptitle", ph.head || ph.title || ""));
    if (ph.desc) sPanel.append(el("p", "lw-spdesc", ph.desc));
    const links = sPanel.appendChild(el("div", "lw-splinks"));
    for (const [label, url] of [["Take today’s quiz", ph.quiz], ["See on map", ph.map], ["Learn more", ph.learn]]) {
      if (!/^https:\/\/www\.bing\.com\//.test(url || "")) continue;
      const a = links.appendChild(el("a", "lw-splink", label));
      a.href = url;
    }
    setOpen(story.classList.contains("open"));
  };
  paint(null);
  return paint;
}
