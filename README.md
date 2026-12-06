# Global Case Law Tracker

A Chrome extension that shows the latest judgments from the courts you choose on one page: US federal and state courts, UK courts, EU and international courts, and Commonwealth courts. Each judgment opens at its source.

It is built with HTML5, CSS and plain JavaScript as an unpacked Chrome extension. There is no server, no account and no login. Everything runs inside your browser.

![List view, one column per group of courts (sample data)](docs/screenshot-list-view.png)

> Screenshots use sample case names, not real judgments.

---

## Contents

- [Who it is for](#who-it-is-for)
- [Courts covered](#courts-covered)
- [Where the judgments come from](#where-the-judgments-come-from)
- [Features](#features)
- [Adding more jurisdictions](#adding-more-jurisdictions)
- [Installation](#installation)
- [Using it](#using-it)
- [Updating to a new version](#updating-to-a-new-version)
- [How it treats court websites](#how-it-treats-court-websites)
- [Permissions it asks for](#permissions-it-asks-for)
- [Files in this repository](#files-in-this-repository)
- [Known limitations](#known-limitations)
- [Disclaimer, privacy and licence](#disclaimer-privacy-and-licence)

---

## Who it is for

Lawyers, law students, researchers, journalists and communications professionals who follow decisions from several courts and would rather see them on one screen than check each court's website.

## Courts covered

| Group | Courts | Switched on at first |
|---|---|---|
| US federal courts | Supreme Court, the 13 Courts of Appeals, Southern District of New York (SDNY) | All, except the SDNY docket feed |
| US state courts | The highest court of each state and DC, the two Texas and Oklahoma criminal appeals courts, Delaware Court of Chancery | New York Court of Appeals, Delaware Supreme Court, Delaware Court of Chancery |
| UK courts | UK Supreme Court, Privy Council, Court of Appeal (Civil and Criminal), Commercial Court, Chancery Division, King's Bench Division, Administrative Court, Court of Session | UK Supreme Court, Court of Appeal (Civil), Commercial Court |
| EU and international courts | Court of Justice of the EU, European Court of Human Rights, International Court of Justice, International Criminal Court | Court of Justice of the EU, European Court of Human Rights |
| Commonwealth courts | Hong Kong Court of Final Appeal and Court of Appeal, High Court of Australia, Federal Court of Australia, Supreme Court of Canada, Court of Appeal for Ontario, Singapore courts, New Zealand courts | Hong Kong Court of Final Appeal, High Court of Australia, Supreme Court of Canada, Singapore courts |

Any court can be switched on or off under **Sources**.

## Where the judgments come from

| Source | Used for |
|---|---|
| [CourtListener](https://www.courtlistener.com), run by the non-profit Free Law Project | US Supreme Court, US Courts of Appeals, SDNY, US state courts |
| [GovInfo](https://www.govinfo.gov), the US Government Publishing Office | US Courts of Appeals, SDNY |
| [Justia](https://law.justia.com) | Backup for the US Supreme Court |
| [Find Case Law](https://caselaw.nationalarchives.gov.uk), The National Archives | Courts of England and Wales, UK Supreme Court, Privy Council |
| The courts' own feeds | Court of Session, Hong Kong, Australia, Ontario, European Court of Human Rights, SDNY docket |
| Google News | Courts with no feed of their own, marked "(news)". These show news coverage of rulings, not the judgments |

**Court source switch.** For the US Courts of Appeals you can choose CourtListener or GovInfo in the controls row. If the chosen source fails, is empty, or has had nothing new for 10 days, the page uses the other source on its own. The feeds button at the top shows which source each court came from, and why.

**SDNY.** GovInfo is tried first, then CourtListener. An optional docket feed from the court's own filing system can be switched on under Sources. It is filtered to opinions, judgments and decisions. Opening those documents needs a PACER account.

## Features

![Front page view in the Dark theme (sample data)](docs/screenshot-front-page-dark.png)

**Reading**
- Three views: **Front page** (one band per group of courts), **Latest** (all judgments in time order) and **List** (a dense index, one column per group)
- Filters by court group and by level (Supreme courts, Appeal courts, Trial courts, International), and a case-name search
- Themes: Auto, Classic, Sepia, Dark and Terminal
- Rearrange groups by dragging their headings

**Export**
- Saves judgments as a clean, printable HTML file: for any of the last 7 days, for all groups in one file, each group in its own file, or one group, with optional level and keyword filters
- The page keeps a 7-day archive in your browser for this, so judgments can be exported after they have dropped out of a feed

**Refresh**
- Auto-refresh every 1, 2 or 5 minutes, or off. Court feeds themselves are checked at most every 30 minutes
- A "New" label on judgments that arrived since the page was last open
- Pauses while the tab is hidden, and all open tabs share one refresh cycle

**New tab**
- Can open on every new tab, with a Yes/No switch (No by default). The toolbar icon always opens it

## Adding more jurisdictions

**From the page, no coding needed.** Open **⊕ Sources → Add new**. There are three ways in:

1. *Website or RSS feed*: paste the address of a court's website or its RSS or Atom feed. The page looks for the feeds and you choose which to add, and at what level (Supreme, Appeal, Trial or International)
2. *Google News: a website*: for a court or law-report site with no feed. Shows headlines of news items from that site
3. *Google News: topic or keyword*: for example `"Supreme Court of India" judgment` or `"DIFC Courts" ruling`. Shows news coverage of rulings, not the judgments

A court added this way is treated like the built-in ones: its name appears on each judgment, it is checked at most every 30 minutes, and no pictures are looked up on its website. Use **Export** under My sources to keep a copy of your additions.

**In the catalogue, for everyone.** Each built-in court is one line in `courts.js`, giving its name, level, feed address and whether it is on at first. A court with two sources (like the US Courts of Appeals) lists both, and the fallback rules apply to it automatically. Suggestions for new courts are welcome as issues in this repository.

## Installation

Works in Google Chrome and other Chromium-based browsers (Microsoft Edge, Brave, Arc).

1. On this page, click the green **Code** button, then **Download ZIP**.
2. Unzip the file into a folder you will keep, for example `Documents/global-case-law-tracker`. The browser loads the extension from that folder, so do not delete or move it afterwards.
3. In Chrome, type `chrome://extensions` in the address bar and press Enter. (In Edge: `edge://extensions`.)
4. Turn on **Developer mode** (switch at the top right).
5. Click **Load unpacked** and choose the unzipped folder (the one that contains `manifest.json`).
6. Click the puzzle-piece icon in Chrome's toolbar and pin **Global Case Law Tracker**, then click it to open the page.

If **Developer mode** cannot be switched on, your computer's administrator has disabled it, and the extension cannot be installed this way on that computer.

If you also use the [Front Page](https://github.com/rohitjain-rohitjain/front-page) news extension, switch "Open on every new tab" to Yes in only one of the two.

## Using it

**Top bar**
- **⊕ Sources**: switch courts on or off, add other courts (see above), and arrange groups
- **⇩ Export**: save judgments as an HTML file
- **x/y feeds**: how many feeds loaded, with the source used for each court. Click it for details
- **Live**: auto-refresh status. Click it to change the interval, pause it, or refresh now

**Controls row**
- **Court source**: CourtListener or GovInfo, for the US Courts of Appeals
- **Theme**, **Columns** and **Per source** (List view)

## Updating to a new version

1. Download the new version (Code → Download ZIP) and unzip it.
2. Replace the files in your existing folder with the new ones.
3. Go to `chrome://extensions` and click the circular reload icon on **Global Case Law Tracker**.

Your courts and settings are kept, because they are stored in Chrome, not in the folder.

## How it treats court websites

- It reads only the feeds that courts and services publish for this purpose
- Requests are sent **without** your login cookies, and ask whether the feed has changed before downloading it again
- Feeds are fetched a few at a time, and each court feed at most every 30 minutes
- A fallback source is asked only when the chosen source fails or has gone quiet
- If a site replies "429 Too Many Requests" or "403 Forbidden", the page sends that site no requests for one hour
- It does not look up pictures or read pages on court websites. Judgments are always read at their source

## Permissions it asks for

| Permission | Why |
|---|---|
| Read and change data on all websites | To fetch the court feeds you choose, including any feed you add yourself |
| Tabs | To notice when you open a new tab (for the "Open on every new tab" switch) |
| Storage, unlimited storage | To remember your courts, settings, recent judgments and the 7-day export archive on your computer |

## Files in this repository

| File | What it is |
|---|---|
| `manifest.json` | The extension's description for Chrome: name, version, permissions |
| `newtab.html`, `newtab.css`, `newtab.js` | The page itself |
| `courts.js` | The courts, their feed addresses, and the source switch and fallback rules |
| `catalog.js` | How the courts are grouped and which are on at first |
| `archive.js` | The 7-day archive and HTML export |
| `theme.js` | Themes |
| `background.js` | New-tab handling and the toolbar icon |
| `docs/` | Screenshots used in this README |
| `README.md`, `LICENSE`, `DISCLAIMER.md`, `PRIVACY.md`, `CHANGELOG.md` | This guide, the MIT licence, disclaimer, privacy note and version history |

## Known limitations

- Feed addresses change from time to time. A feed that stops working shows as failed under **Sources**
- GovInfo often publishes Courts of Appeals opinions days or weeks after the court, and has no SDNY opinions at present. The automatic fallback covers this, but the court source switch matters less than it appears
- CourtListener's SDNY feed is updated irregularly
- The Court of Justice of the EU has retired its judgments feed, so it mostly shows news coverage
- Courts marked "(news)" show news reports of rulings, which may be incomplete
- India is not covered, because Indian courts publish no feeds
- This is a personal project, provided as is. It is not published on the Chrome Web Store

## Disclaimer, privacy and licence

- **Disclaimer:** this is an independent personal project, not affiliated with or endorsed by any court or service it displays. Nothing it shows is legal advice. See [DISCLAIMER.md](DISCLAIMER.md)
- **Privacy:** the extension collects no data and sends nothing to its author. See [PRIVACY.md](PRIVACY.md)
- **Licence:** released under the [MIT License](LICENSE). Copyright (c) 2026 Rohit Jain

---

Created by Rohit Jain. Contact: [acsrohit@outlook.com](mailto:acsrohit@outlook.com)
