// The background: Bing's photo of the day (the default), an image of your own, or no image (a plain dark field).
// Right-click the empty page to choose; ported from the Firefox cfg's background menu on 2026-12-13. Firefox's own
// wallpapers have no counterpart here: Vivaldi keeps its backgrounds inside the browser, out of an extension's reach.
// Your image stays in this extension's Cache Storage (one at a time) and never leaves the computer.
import { S, set } from "./store.js";

const CACHE = "custom-background";
const KEY = "https://photo-of-the-day.invalid/custom"; // a key, not a server (Cache Storage takes http(s) keys only), in its own cache

// your image as an object URL, or null
export async function customNow() {
  try {
    const res = await (await caches.open(CACHE)).match(KEY);
    return res ? URL.createObjectURL(await res.blob()) : null;
  } catch (e) {
    return null;
  }
}

// the file picker; resolves true once a picked image is saved and in use
export function pickImage() {
  return new Promise(resolve => {
    const input = Object.assign(document.createElement("input"), { type: "file", accept: "image/*" });
    input.addEventListener("change", async () => {
      const f = input.files?.[0];
      if (!f || !/^image\//.test(f.type)) return resolve(false);
      try {
        (await createImageBitmap(f)).close(); // one this browser can't draw (HEIC, say) must not replace the saved image
        await (await caches.open(CACHE)).put(KEY, new Response(f, { headers: { "content-type": f.type } }));
        await set({ background: "custom", customAt: Date.now() });
        resolve(true);
      } catch (e) {
        console.warn(`custom image error: ${e}`);
        resolve(false);
      }
    }, { once: true });
    input.addEventListener("cancel", () => resolve(false), { once: true });
    input.click();
  });
}

// the menu's items; after() repaints this tab (other tabs hear the change through storage)
export const backgroundItems = after => [
  { label: "Background" },
  { label: "Photo of the day (Bing)", checked: S.background !== "custom" && S.background !== "plain", run: () => set({ background: "photo" }).then(after) },
  { label: "Custom image\u2026", checked: S.background === "custom", run: () => pickImage().then(ok => ok && after()) },
  { label: "Plain background", checked: S.background === "plain", run: () => set({ background: "plain" }).then(after) },
];
