// Ink on the photo (2026-12-13, from Calm Smart Window for Firefox's section on ink): each piece on the photo (the big
// clock, the other cities, the weather, the wordmark, the story, the round button) is white or near-black, whichever
// reads better on the part of the photo right behind it; the search box and the shortcut bars take light glass on a
// light part and dark glass on a dark part. Firefox draws the page itself; a Chromium page can't, so the photo is drawn
// small here with the page's own shading (.scrim) on top, the way the CSS places it (cover, centred).
// White comes first on the photo (2026-12-13: it's also about how the page looks, not only legibility): a piece stays
// white when white reaches 4.5:1 (3:1 for the large wordmark) on the harder fifth of the pixels behind it with the
// help of its halo (a shade of up to 0.6, drawn around the letters, never as a smudge); only on a nearly white photo,
// where even that isn't enough, does it take whichever ink reads better. The clock card is one piece: the big clock and
// the other cities share one ink, and its shade is the one the harder of the two needs. The glass simply takes the
// side that reads better.
// Result: html.ink-<zone>-dark for each zone with dark ink (light background), and --halo-<zone> (0 to 1): the help
// as a halo that hugs the letters (newtab.css), not an oval behind them, which read as a stain (2026-12-13).
const ZONES = {
  clocks: { sel: ".lw-clocks .lw-home, .lw-clocks .lw-clock", with: "cities", parts: [".lw-clocks .lw-home", ".lw-clocks .lw-clock"] },
  weather: { sel: ".lw-weather" },
  mid: { sel: ".wordmark .wm", large: true },
  story: { sel: ".lw-story:not([hidden])" },
  btn: { sel: ".lw-rbtn" },
  box: { sel: ".search", glass: true },
  docks: { sel: ".lw-dock:not([hidden])", glass: true },
};
const lumOf = (r, g, b) => {
  const f = c => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
// the softer ink of the smaller text (85% white, 84% near-black) over a background colour
const read = (bg, white) => contrast(lumOf(...bg.map((c, i) => (white ? 255 * 0.85 + c * 0.15 : [21, 20, 26][i] * 0.84 + c * 0.16))), lumOf(...bg));

// .scrim's two layers as an alpha of black at a point of the window (fractions): a vertical band, darker at the top
// and bottom edges, and a soft oval behind the box
const scrimAlpha = (fx, fy) => {
  const stops = [[0, 0.38], [0.24, 0.08], [0.66, 0.08], [1, 0.5]];
  let lin = 0.5;
  for (let i = 1; i < stops.length; i++) {
    if (fy <= stops[i][0]) {
      const [y0, a0] = stops[i - 1], [y1, a1] = stops[i];
      lin = a0 + (a1 - a0) * ((fy - y0) / (y1 - y0));
      break;
    }
  }
  const d = Math.hypot((fx - 0.5) / 0.55, (fy - 0.45) / 0.4); // radial-gradient(55% 40% at 50% 45%), clear at 75%
  const rad = d >= 0.75 ? 0 : 0.18 * (1 - d / 0.75);
  return 1 - (1 - lin) * (1 - rad);
};

// the photo as the page shows it, W pixels wide with the window's shape, shading included
const drawPhoto = async (src, vw, vh) => {
  const img = new Image();
  img.src = src;
  await img.decode();
  const W = 240, H = Math.max(20, Math.round(W * vh / vw));
  const c = new OffscreenCanvas(W, H);
  const g = c.getContext("2d", { willReadFrequently: true });
  const s = Math.max(W / img.naturalWidth, H / img.naturalHeight); // background-size: cover, centred
  const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
  g.drawImage(img, (W - dw) / 2, (H - dh) / 2, dw, dh);
  const data = g.getImageData(0, 0, W, H).data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const k = 1 - scrimAlpha((x + 0.5) / W, (y + 0.5) / H);
      const i = (y * W + x) * 4;
      data[i] *= k; data[i + 1] *= k; data[i + 2] *= k;
    }
  }
  return { data, W, H };
};

// {zone: {ink, shade, rect}} for the zones on the page now
// the box around what a selector matches, as fractions of the window; null when nothing is on the page
const boxOf = (sel, vw, vh) => {
  let r = null;
  for (const e of document.querySelectorAll(sel)) {
    const b = e.getBoundingClientRect();
    if (!b.width || !b.height) continue;
    r = r ? [Math.min(r[0], b.left), Math.min(r[1], b.top), Math.max(r[2], b.right), Math.max(r[3], b.bottom)] : [b.left, b.top, b.right, b.bottom];
  }
  return r && [r[0] / vw, r[1] / vh, r[2] / vw, r[3] / vh];
};
// the pixels inside a box, darkest first: [luminance, r, g, b]
const pxIn = ({ data, W, H }, rect) => {
  const px = [];
  for (let y = Math.max(0, Math.floor(rect[1] * H)); y < Math.min(H, Math.ceil(rect[3] * H)); y++) {
    for (let x = Math.max(0, Math.floor(rect[0] * W)); x < Math.min(W, Math.ceil(rect[2] * W)); x++) {
      const i = (y * W + x) * 4;
      px.push([lumOf(data[i], data[i + 1], data[i + 2]), data[i], data[i + 1], data[i + 2]]);
    }
  }
  return px.sort((p, q) => p[0] - q[0]);
};
const measure = (pic, vw, vh) => {
  const out = {};
  for (const [zone, z] of Object.entries(ZONES)) {
    const rect = boxOf(z.sel, vw, vh);
    if (!rect) continue;
    const px = pxIn(pic, rect);
    if (!px.length) continue;
    const avg = [1, 2, 3].map(k => px.reduce((t, p) => t + p[k], 0) / px.length);
    if (z.glass) {
      out[zone] = { ink: read(avg, true) >= read(avg, false) ? "white" : "dark", shade: 0, rect };
      continue;
    }
    const need = (z.large ? 3 : 4.5) + 0.4;
    const groups = (z.parts ? z.parts.map(sel => boxOf(sel, vw, vh)).filter(Boolean).map(rc => pxIn(pic, rc)) : [px]).filter(g => g.length);
    // the shade an ink needs on the harder fifth of each part's pixels (brightest under white, darkest under dark), the
    // most of them; null if even the most shade allowed doesn't get a part there
    const shadeFor = (white, max) => {
      let most = 0;
      for (const g of groups) {
        const hard = g[Math.floor(g.length * (white ? 0.8 : 0.2))].slice(1);
        const over = a => hard.map(c => (white ? c * (1 - a) : c + (255 - c) * a));
        let a = 0;
        while (a < max && read(over(a), white) < need) a = Math.round((a + 0.02) * 100) / 100;
        if (read(over(a), white) < need) return null;
        most = Math.max(most, a);
      }
      return most;
    };
    // white needs some contrast of its own before its halo helps (2:1, 1.5:1 for the large wordmark): on a nearly white
    // background with nothing over it (a light wallpaper, Firefox's plain look) a halo can't carry white text
    let white = true, shade = read(avg, true) >= (z.large ? 1.5 : 2) ? shadeFor(true, 0.6) : null;
    if (shade === null) { // white can't get there gently: the ink that reads better, with as much shade as it needs
      white = read(avg, true) >= read(avg, false);
      shade = shadeFor(white, 0.6) ?? 0.6;
    }
    out[zone] = { ink: white ? "white" : "dark", shade, rect, cw: +read(avg, true).toFixed(2), darkShade: white ? shadeFor(false, 0.6) ?? 0.6 : shade };
    if (z.with) out[z.with] = out[zone];
  }
  // the two top corners (the clock card and the weather) agree: both white, or both dark when either can't be white
  const corners = ["clocks", "weather"].map(k => out[k]).filter(Boolean);
  if (corners.length === 2 && corners.some(v => v.ink === "dark")) {
    for (const v of corners) if (v.ink === "white") Object.assign(v, { ink: "dark", shade: v.darkShade });
  }
  return out;
};

let pic = null, picKey = "", last = null; // last: the previous measure of this same photo and window

// measure for this photo and window, then set the classes and shades; src null = no photo (system light or dark)
export async function inkFor(src) {
  const vw = innerWidth, vh = innerHeight;
  const root = document.documentElement;
  if (!src) {
    for (const zone of [...Object.keys(ZONES), "cities"]) {
      root.classList.remove(`ink-${zone}-dark`);
      root.style.removeProperty(`--halo-${zone}`);
    }
    return null;
  }
  const key = `${src}|${vw}x${vh}`;
  try {
    if (key !== picKey) {
      pic = await drawPhoto(src, vw, vh);
      picKey = key;
    }
  } catch (e) {
    return null; // the photo couldn't be drawn: the page keeps its white ink
  }
  // a zone not on the page right now (a bar or the box still being drawn) keeps its earlier measure of this same photo
  // and window instead of falling back to the default (2026-12-14: the box turned dark on a new tab in Firefox)
  const zones = { ...(last?.key === key ? last.zones : {}), ...measure(pic, vw, vh) };
  last = { key, zones };
  for (const zone of [...Object.keys(ZONES), ...Object.values(ZONES).map(z => z.with).filter(Boolean)]) {
    root.classList.toggle(`ink-${zone}-dark`, zones[zone]?.ink === "dark");
    root.style.setProperty(`--halo-${zone}`, String(Math.min(1, Math.round(((zones[zone]?.shade || 0) / 0.6) * 100) / 100)));
  }
  return zones;
}
