// Ink on the photo (2026-12-13, from Calm Smart Window for Firefox's section on ink): each piece on the photo (the big
// clock, the other cities, the weather, the wordmark, the story, the round button) is white or near-black, whichever
// reads better on the part of the photo right behind it; the search box and the shortcut bars take light glass on a
// light part and dark glass on a dark part. Firefox draws the page itself; a Chromium page can't, so the photo is drawn
// small here with the page's own shading (.scrim) on top, the way the CSS places it (cover, centred).
// Where even the better ink stays under 4.5:1 (3:1 for the large wordmark) on the harder fifth of the pixels behind a
// piece, a soft shade right behind it (dark under white ink, light under dark ink) brings it there.
// Result: html.ink-<zone>-dark for each zone with dark ink (light background), and the shades in .ink-shades.
const ZONES = {
  clocks: { sel: ".lw-clocks .lw-home" },
  cities: { sel: ".lw-clocks .lw-clock" },
  weather: { sel: ".lw-weather" },
  mid: { sel: ".wordmark .wm", large: true, noShade: true },
  story: { sel: ".lw-story:not([hidden])" },
  btn: { sel: ".lw-rbtn" },
  box: { sel: ".search", noShade: true },
  docks: { sel: ".lw-dock:not([hidden])", noShade: true },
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
const measure = (pic, vw, vh) => {
  const out = {};
  for (const [zone, z] of Object.entries(ZONES)) {
    let r = null;
    for (const e of document.querySelectorAll(z.sel)) {
      const b = e.getBoundingClientRect();
      if (!b.width || !b.height) continue;
      r = r ? [Math.min(r[0], b.left), Math.min(r[1], b.top), Math.max(r[2], b.right), Math.max(r[3], b.bottom)] : [b.left, b.top, b.right, b.bottom];
    }
    if (!r) continue;
    const rect = [r[0] / vw, r[1] / vh, r[2] / vw, r[3] / vh];
    const { data, W, H } = pic;
    const px = [];
    for (let y = Math.max(0, Math.floor(rect[1] * H)); y < Math.min(H, Math.ceil(rect[3] * H)); y++) {
      for (let x = Math.max(0, Math.floor(rect[0] * W)); x < Math.min(W, Math.ceil(rect[2] * W)); x++) {
        const i = (y * W + x) * 4;
        px.push([lumOf(data[i], data[i + 1], data[i + 2]), data[i], data[i + 1], data[i + 2]]);
      }
    }
    if (!px.length) continue;
    const avg = [1, 2, 3].map(k => px.reduce((t, p) => t + p[k], 0) / px.length);
    const white = read(avg, true) >= read(avg, false);
    px.sort((p, q) => p[0] - q[0]);
    const hard = px[Math.floor(px.length * (white ? 0.8 : 0.2))].slice(1);
    const need = (z.large ? 3 : 4.5) + 0.4;
    const over = a => hard.map(c => (white ? c * (1 - a) : c + (255 - c) * a));
    let shade = 0;
    while (!z.noShade && shade < 0.6 && read(over(shade), white) < need) shade = Math.round((shade + 0.02) * 100) / 100;
    out[zone] = { ink: white ? "white" : "dark", shade, rect };
  }
  return out;
};

// a soft oval twice the size of each shaded piece, centred on it (at its edge the alpha is about half the peak)
const shadesCss = zones => Object.values(zones).filter(z => z.shade).map(z => {
  const a = Math.min(0.85, z.shade * 1.6).toFixed(2);
  const [x0, y0, x1, y1] = z.rect;
  const w = Math.min(1, (x1 - x0) * 2 + 0.04), h = Math.min(1, (y1 - y0) * 2 + 0.04);
  const at = (lo, hi, size) => (size >= 1 ? 50 : Math.round((((lo + hi) / 2 - size / 2) / (1 - size)) * 1000) / 10);
  const rgb = z.ink === "white" ? "0 0 0" : "255 255 255";
  return `radial-gradient(closest-side, rgb(${rgb} / ${a}), transparent) ${at(x0, x1, w)}% ${at(y0, y1, h)}% / ${Math.round(w * 1000) / 10}% ${Math.round(h * 1000) / 10}% no-repeat`;
}).join(", ");

let pic = null, picKey = "";
const shades = Object.assign(document.createElement("div"), { className: "ink-shades" });
shades.setAttribute("aria-hidden", "true");
document.querySelector(".scrim")?.after(shades);

// measure for this photo and window, then set the classes and shades; src null = no photo (system light or dark)
export async function inkFor(src) {
  const vw = innerWidth, vh = innerHeight;
  const root = document.documentElement;
  if (!src) {
    for (const zone of Object.keys(ZONES)) root.classList.remove(`ink-${zone}-dark`);
    shades.style.background = "";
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
  const zones = measure(pic, vw, vh);
  for (const zone of Object.keys(ZONES)) root.classList.toggle(`ink-${zone}-dark`, zones[zone]?.ink === "dark");
  shades.style.background = shadesCss(zones);
  return zones;
}
