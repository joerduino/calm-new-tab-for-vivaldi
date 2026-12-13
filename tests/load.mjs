// Loads the extension in headless Chrome (a throwaway profile, no window) and opens its new tab: it must draw the box,
// the clock, the weather card and the reader button without a script error. Used by the checks; run it yourself with
//   node tests/load.mjs            (CHROME=/path/to/chrome to pick the browser)
// Branded Chrome ignores --load-extension, so the extension goes in through the DevTools protocol (Extensions.loadUnpacked).
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const CHROME = process.env.CHROME || (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "google-chrome");
const EXT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../extension");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const prof = fs.mkdtempSync(path.join(os.tmpdir(), "calm-nt-"));
const proc = spawn(CHROME, ["--headless=new", `--user-data-dir=${prof}`, "--remote-debugging-pipe", "--enable-unsafe-extension-debugging",
  "--no-first-run", "--no-default-browser-check", "--window-size=1440,900", "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
let id = 0, buf = "";
const pend = new Map(), errors = [];
proc.stdio[4].on("data", d => {
  buf += d;
  for (let i; (i = buf.indexOf("\0")) >= 0; buf = buf.slice(i + 1)) {
    const m = JSON.parse(buf.slice(0, i));
    if (m.id && pend.has(m.id)) { const [ok, no] = pend.get(m.id); pend.delete(m.id); m.error ? no(new Error(JSON.stringify(m.error))) : ok(m.result); }
    else if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    else if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map(a => a.value ?? a.description).join(" "));
  }
});
const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
  pend.set(++id, [ok, no]);
  proc.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
});
let failed = 0;
try {
  const { id: ext } = await send("Extensions.loadUnpacked", { path: EXT });
  const { targetId } = await send("Target.createTarget", { url: "about:blank" });
  const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
  await send("Runtime.enable", {}, sessionId);
  await send("Page.navigate", { url: `chrome-extension://${ext}/newtab.html` }, sessionId);
  await sleep(10000);
  const r = await send("Runtime.evaluate", { returnByValue: true, expression: `({box: !!document.querySelector('.search input'),
    clock: document.querySelector('.lw-htime')?.textContent || '', weather: !!document.querySelector('.lw-weather'),
    reader: !!document.querySelector('.lw-rbtn'), photo: document.documentElement.classList.contains('has-photo')})` }, sessionId);
  const v = r.result.value;
  console.log(JSON.stringify(v));
  const ok = v.box && /\d:\d\d/.test(v.clock) && v.weather && v.reader && !errors.length;
  if (!ok) failed = 1;
  console.log(ok ? "The new tab loads and draws" : "FAIL: " + JSON.stringify({ v, errors }));
  if (!v.photo) console.log("(No photo of the day yet: Bing may be slow or unreachable from here; not a failure.)");
} catch (e) {
  failed = 1;
  console.log("FAIL: " + e.message);
} finally {
  try { await send("Browser.close"); } catch (e) {}
  await sleep(500);
  proc.kill();
  fs.rmSync(prof, { recursive: true, force: true });
}
process.exit(failed);
