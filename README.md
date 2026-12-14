# Calm New Tab for Vivaldi

[![Checks](https://github.com/joerduino/calm-new-tab-for-vivaldi/actions/workflows/checks.yml/badge.svg)](https://github.com/joerduino/calm-new-tab-for-vivaldi/actions/workflows/checks.yml)

A calmer new tab for Vivaldi: Bing's photo of the day, your clocks and weather, a search box, your shortcuts and a quiet news reader. A small extension, the sibling of [Calm Smart Window for Firefox](https://github.com/joerduino/calm-smart-window-for-firefox).

![The new tab with a photo of Icelandic horses at sunset, a big clock with other cities top left, the weather top right, the Vivaldi wordmark, a search box and a bar of shortcuts](docs/new-tab-dark.jpg)

| What | Details |
|---|---|
| **Photo of the day** | Bing's image of the day fills the page, with its story in the bottom left: click the ⓘ for Bing's description, the quiz, the map and "Learn more". The photo is saved, so every new tab shows it at once; a new one is checked for at most every 2 hours. **Right-click the empty page** to pick another background: the photo of the day, an image of your own (it stays on your computer, in the extension's storage) or a plain dark background. |
| **Clocks** | Your first city large in the top left with its date, the others below with their time difference. Click to add a city (up to 6), remove one, reorder them (drag, or the arrow keys) and switch between 12 and 24 hours. It starts with one clock in your own time zone. |
| **Weather** | Top right, from Open-Meteo. Click to pick a city or switch between °C and °F. It starts with the city of your time zone. |
| **Search box** | A web address opens directly (`wikipedia.org`, `localhost:3000`, `vivaldi://settings`); anything else goes to your own default search engine, the one set in Vivaldi's settings (the extension never picks or changes it). |
| **Shortcuts** | A glass bar under the box. The **+** adds the first one; the gear (on hover) or a right-click on a shortcut adds, edits, removes and reorders them, up to 8. A second bar appears when the first is full. Cmd-click or middle-click opens a shortcut in a new tab. |
| **News reader** | The round button in the bottom right opens your feeds full screen. **Today** is a short edition that ends: six stories from different sources, then a few headlines from each source, then "You're all caught up". **This week** goes day by day. The switch at the top picks how: **Latest** shows everything new, with the stories you opened dimmed; **Unread** leaves out what you've opened, in every view and every tab, so the same unread list follows you, and **This week** becomes **All unread**: everything you haven't opened from the last 30 days, with **Mark all as read** at the end. The extension saves every story it gets for 30 days, so the backlog outlasts the two or three days a busy feed carries (it can only save what arrives while a new tab is open: a feed has no history). Save a story with its bookmark to find it in **Saved**. Pick a source or one of the topics your feeds tag most; hide a topic with its **×**. Esc or the minimize button closes it. |
| **Checklist** | Right-click the round button and pick **Checklist**: the button then opens a checklist in a panel above it instead of the reader. Type an item and press Enter; click an item's text to edit it; tick it and it moves to **Completed** (folded); **×** deletes. The same list in every tab. Right-click again and pick **News** to get the reader back. |
| **Your sources** | It starts with TechCrunch, The Verge, Vivaldi's blog and Ars Technica. **Add a feed or a site** in the reader takes a feed's address or just a site's (the reader finds the feed the site links to); the **×** next to a source removes it. Up to 12. A new site asks Vivaldi's permission once. |
| **Readable on any photo** | The text on the photo (the clocks, the weather, the wordmark, the story, the round button) stays white, with a thin halo around its letters that grows only where the photo behind is light (no patch on the photo); only where white has almost no contrast of its own does it turn near-black. It's measured on the photo itself, and the clock card and the weather always share one tone. The search box and the shortcut bars take light glass on a light part of the photo and dark glass on a dark part. The panels and the reader follow your system's light or dark. |

The news reader:

![The news reader: Today with a large lead story and two more beside it, the Latest and Unread switch at the top, sources and topics in a sidebar](docs/news-reader-dark.png)

The corner button as a checklist:

![The checklist in a panel above the corner button: an add field, three open items, and a folded Completed section with one ticked item](docs/checklist-dark.jpg)

## Requirements

Vivaldi on macOS, Windows or Linux. It should work in any Chromium browser that lets an extension replace the new tab (Chrome, Edge, Brave), but it's made for Vivaldi and tested in Chromium.

## Install

1. Download this repository: **Code → Download ZIP**, and unzip it somewhere you'll keep it.
2. Open `vivaldi://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the **`extension`** folder inside it.
4. Open **Settings → Tabs → New Tab Page**, choose **Start Page**, then tick **Controlled by Extension**.
5. Open a new tab. The first one downloads the photo (a couple of seconds); later ones show it at once.

Vivaldi loads the extension from that folder, so don't move or delete it. If Vivaldi asks whether to keep the change the extension made to the new tab, keep it.

**The first tab after starting Vivaldi** can show Vivaldi's own Start Page instead (a known Vivaldi behavior with extension new tabs). To fix it: **Settings → General → Startup → Startup with → Specific Pages**, and add `chrome-extension://<id>/newtab.html`, with the extension's ID from its card in `vivaldi://extensions`.

## Update

Download the new version and replace the files in your folder (keep the folder where it is). Then, in `vivaldi://extensions`, click the extension's circular **Reload** arrow and open a new tab. Your settings, saved stories and the photo stay.

## Where your settings live

Everything is set from the page itself (click a clock, the weather, a bar's gear, the reader's sidebar) and kept in the extension's own storage in your Vivaldi profile: your clocks, city, shortcuts, checklist, background choice (and your own image, if you picked one), sources, hidden topics, saved stories, the stories you opened (the last 800) and the time of your last Mark all as read, the stories it got in the last 30 days (text only, about half a kilobyte each, at most 3,000), the reader's switch, the photo and a copy of your feeds from the last 30 minutes. Nothing is synced or sent anywhere. Removing the extension deletes it all.

## What goes online

These requests go out from your browser. The data requests (the photo's details, the weather, the feeds) are sent without cookies; pictures load like any image on a web page.

- **Bing** (`www.bing.com`), for the photo of the day: a small request for today's photo and its story, when a new tab opens and at most every 2 hours, and the photo itself (about 3 MB) once a day. It's the endpoint bing.com's own home page reads, which **Microsoft doesn't document**: if it changes, the last photo stays and the rest keeps working until the extension is updated.
- **Vivaldi** (`vivaldi.com`): the wordmark above the box, the logo Vivaldi publishes on its press page, loaded when the page opens and then cached by the browser. This repository has no copy of it. Without a connection the page simply shows no wordmark.
- **[Open-Meteo](https://open-meteo.com)**: the weather for your city every 30 minutes, the city search, and once, the first time, the city of your time zone.
- **Your news sources**, every 30 minutes while a new tab is open (one fetch shared by every tab), every 10 minutes while the reader is open, and when you click refresh. By default `techcrunch.com`, `www.theverge.com`, `vivaldi.com` and `arstechnica.com`. When you add a site rather than a feed, its page is read once to find its feed. For a story whose feed has no picture, the reader reads the article's page for its preview image, only for stories on screen. Pictures load from the news sites' own image servers.
- **Your shortcuts' icons** come from Vivaldi's own saved favicons (no request), or a mark included here.

The search box hands your search to Vivaldi, which opens your default search engine's results page; the "Full forecast" link opens AccuWeather's site.

## Uninstall

Remove it in `vivaldi://extensions`, then set **Settings → Tabs → New Tab Page** back to what you had. Delete the folder if you like.

## Credits and license

- The extension is released under the [MIT License](LICENSE), except the weather icons and the interface glyphs in `extension/icons/weather/` and `extension/icons/ui/`, which come from Firefox and are under the [Mozilla Public License 2.0](https://mozilla.org/MPL/2.0/) (see [`extension/icons/NOTICE.md`](extension/icons/NOTICE.md)).
- The photo of the day, its caption and its story come from Bing; each photo belongs to its photographer or agency, as the credit line on the page says. Nothing of it is part of this repository.
- News headlines, summaries and pictures belong to their publishers. The reader shows what their feeds publish and opens the full story on their site.
- Site and news source marks come from [Simple Icons](https://simpleicons.org) (CC0). The trademarks belong to their owners.
- Vivaldi and the Vivaldi logo are trademarks of Vivaldi Technologies AS. The wordmark is loaded from vivaldi.com, not included here. **Not affiliated with Vivaldi Technologies, Mozilla or Microsoft.**
- The look follows Calm Smart Window for Firefox's photo view, redrawn in Vivaldi's shapes.
- The screenshots show a Bing photo of the day (Icelandic horses at sunset, © Jude Limage/Getty Images) and that day's news pictures, which belong to their owners.
