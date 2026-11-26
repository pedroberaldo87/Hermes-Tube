# HermesTube

<div align="center">

# Take back your feed.

Remember that channel you liked that stopped showing up in your feed?<br>And all the stuff you never asked for that keeps coming anyway?

**HermesTube brings your subscriptions into Hermes, and you decide what shows up.**

**English** · [Português](README.pt-BR.md)

[![GitHub stars](https://img.shields.io/github/stars/pedroberaldo87/Hermes-Tube?style=for-the-badge&logo=github)](https://github.com/pedroberaldo87/Hermes-Tube/stargazers)
[![License: MIT](https://img.shields.io/badge/license-MIT-yellow.svg?style=for-the-badge)](LICENSE)
![Hermes Agent ≥ 0.23.1](https://img.shields.io/badge/Hermes%20Agent-%E2%89%A5%200.23.1-blueviolet?style=for-the-badge)
![Chrome 120+, Manifest V3](https://img.shields.io/badge/Chrome-120%2B%20%C2%B7%20Manifest%20V3-4285F4?style=for-the-badge&logo=googlechrome&logoColor=white)

[Features](#features) · [Installation](#installation) · [Usage](#usage) · [Privacy](#privacy-and-disclosure) · [How it works](#how-it-works)

**If HermesTube is useful to you, a star on this repository helps other people find it.**

</div>

![HermesTube cover image with the project name](assets/hermes-tube.jpg)

### What HermesTube does

<table>
<tr>
<td valign="top">
<ul>
<li><b>Fully featured folders, tabs and playlists</b></li>
<li><b>One-click, curated tab on any topic</b></li>
<li><b>Hermes organizes all your subs for you</b></li>
<li><b>Watch in Hermes or in your browser</b></li>
</ul>
</td>
<td valign="top">
<ul>
<li><b>Cleanup list for channels that went quiet</b></li>
<li><b>Full Hermes integration, incl. Telegram</b></li>
<li><b>Everything mirrored in your browser</b></li>
<li><b>All data is yours and local</b></li>
</ul>
</td>
</tr>
</table>

**And it all runs on your machine.**

![The Subscriptions section of HermesTube in Hermes Desktop with sample data: the tab bar across the top, the tab of all new videos selected, and a grid of new videos, each card with a line saying why it is there](docs/screenshots/home.png)

<p align="center"><sub>What's new from your channels, in your own tabs.</sub></p>

## About

| HermesTube does | HermesTube does not |
|:---|:---|
| Add a page to Hermes Desktop, tools for the agent, a `/tube` command and optional routines | Unsubscribe on its own: the AI, the tools and the routines only build lists |
| Touch your YouTube account only through a Chrome extension that you load | Use a cloud, an account, an API key of its own or telemetry |
| Work in English and Brazilian Portuguese | Download videos |
| Help most if you already use Hermes with a model set up | Come from the Chrome Web Store: the plugin ships the extension |

> [!WARNING]
> HermesTube does not use the official YouTube API. YouTube's Terms of Service may not allow this kind of automated access: use it at your own risk.

> [!NOTE]
> **Experimental:** Cleanup, Telegram, the routines, the chat video cards and the youtube.com bar ran end to end on one real account only. [What ran](#features)

## Features

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/organize-suggestions.png" alt="The Organize with Hermes dialog with sample data: folder suggestions grouped by folder, each with Reject group and Accept group buttons and an Accept all button; nothing changes until you accept" width="100%">
</p>
<h3>Hermes organizes your subs</h3>
<p>Hermes suggests folders. You approve.</p>
<ul><li>Accept or reject by group</li><li>Nested folders and favorite folders</li></ul>
<p><kbd>Desktop</kbd> <kbd>AI</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/topic-tab-building.png" alt="The new topic tab dialog while the tab is being built, with sample data: a step list (expanding the topic, searching YouTube, curating with AI, building the preview) and empty preview slots" width="100%">
</p>
<h3>One-click topic tabs</h3>
<p>Type a topic. Hermes builds the tab.</p>
<ul><li>Says why each video is in the tab</li><li>Filters: Shorts, unwatched, duration</li></ul>
<p><kbd>Desktop</kbd> <kbd>AI</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/manage.png" alt="The Manage table with several channels selected and the batch action bar" width="100%">
</p>
<h3>Manage, with undo</h3>
<p>Every channel in one table, with batch actions.</p>
<ul><li>Last video, pace, share of Shorts</li><li>Undo, a History and a backup</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/watching-tab.png" alt="A video playing in the Watch section of HermesTube with Hermes's own embedded player, the title and channel below it" width="100%">
</p>
<h3>Watch in Hermes or in your browser</h3>
<p>Videos play inside Hermes, in its own player.</p>
<ul><li>Watched, later, archive, not for me</li><li>⌘/Ctrl-click opens it on YouTube</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/cleanup.png" alt="The Cleanup section with sample data: channels grouped by reason (Not watched, Off your profile), two of them ticked, the Review cancellation (2) button and an empty Ex-subscriptions list" width="100%">
</p>
<h3>Drop the channels that went quiet</h3>
<p>Hermes lists them and says why. You decide.</p>
<ul><li>No unsubscribe before you click Run now</li><li>Resubscribe within 30 days</li></ul>
<p><kbd>Desktop</kbd> <kbd>AI</kbd> <kbd>Extension</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/playlists.png" alt="The Playlists tab of HermesTube with sample data: one playlist, Weekend watchlist, with its cover and a line saying it is kept in HermesTube on this computer, not on your YouTube account" width="100%">
</p>
<h3>Your own playlists</h3>
<p>Save videos to your own playlists.</p>
<ul><li>Play all, rename, delete</li><li>Kept on your computer, not on YouTube</li></ul>
<p><kbd>Desktop</kbd></p>
</td>
</tr>
</table>

<table>
<tr>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/folder-pane.png" alt="The folder pane at the side of Hermes Desktop with folders, channels and new-video counts" height="300">
<img src="docs/screenshots/youtube-sidebar.png" alt="The HermesTube section in YouTube's left menu, above Subscriptions, with folders and new-video counts" height="300">
</p>
<h3>Mirrored in your browser</h3>
<p>Your folders, in Hermes and on youtube.com.</p>
<ul><li>Edit your folders from the bar, with Undo</li><li>A card on channel pages to follow or file</li></ul>
<p><kbd>Desktop</kbd> <kbd>Extension</kbd> <kbd>Since 0.2.1</kbd></p>
</td>
<td width="50%" valign="top">
<p align="center">
<img src="docs/screenshots/telegram-favorite.png" alt="A favorites alert on Telegram with sample data: the video cover, the channel, the title and the link" width="100%">
</p>
<h3>Never miss what you like</h3>
<p>Full integration with Hermes, incl. Telegram delivery.</p>
<ul><li>Five routines; four use no model</li><li>New videos from favorites, with cover</li></ul>
<p><kbd>Telegram</kbd></p>
</td>
</tr>
</table>

<details>
<summary><b>Full feature list, more screens and what has been tested</b></summary>

**More screens**


![The new topic tab dialog showing the preview: the videos kept, why each one fits, and the channels behind them](docs/screenshots/theme-tab-preview.png)


**Every feature**

- A Subscriptions section with built-in tabs (All new, Favorites, Watch later) and tabs you make: Category (folders and tags), Channels, Topic or Mixed.
- Per-tab filters: hide Shorts, unwatched only, videos per channel, duration.
- A line on every video saying why it is in the tab (folder, tag, channel or topic).
- Mark as watched, save for later, archive, "not for me".
- Folder pane with nested folders and new-video counts, a status bar counter and command palette entries.
- Favorite folders as well as favorite channels, and an Only favorites view in the folder pane and in the bar on youtube.com.
- Manage table (folder, tags, last video, pace, share of Shorts, recent watching, relation) with batch actions. Each change shows an Undo button for a few seconds.
- History of the changes to channels and folders, with Undo, and a backup you export and import (More actions in Manage).
- Follow a channel without subscribing: paste a channel link, a video link or an @handle.
- Organize with Hermes: folder and tag suggestions from your Hermes model, accepted or rejected by group.
- Cleanup with approval (inactive, not watched, off your profile, marked by you) and Ex-subscriptions with Resubscribe for 30 days.
- Topic tabs built from YouTube search results by your Hermes model.
- Videos play in the Watch section with Hermes's own embedded player, under the app's embed consent.
- Playlists: Add to playlist on any video card or in the player, and a Playlists tab with Play all, rename and delete. They are kept in the plugin's database; nothing is written to your YouTube account.
- Nine agent tools, video cards in the Desktop chat, and `/tube` with buttons on Telegram.
- Five scheduled routines on Hermes's own scheduler; four of them use no model.
- Demo data: 40 public channels in 6 folders, without touching your account.
- Companion Chrome extension: subscription sync, watch history, a bar on youtube.com and the approved unsubscribes.
- The bar on youtube.com goes in YouTube's menu, docks on the right or stays hidden, collapses, and opens with a keyboard shortcut. You choose its place in the bar, in the extension's popup or in Hermes, under In the browser.
- Edit mode in the bar: reorder folders, move channels and mark favorites, with Undo.
- A card on channel pages to follow the channel in HermesTube, mark it as a favorite or put it in a folder; on video pages, also Watch later and Add to playlist.
- Hermes tells you when the browser is using extension files that differ from those included with the plugin, even if the version number matches.
- English and Brazilian Portuguese for `/tube`, the routines, the extension and the names the AI writes. The Desktop pages follow the app and are in English today.

**In 0.2.2**

- A browser on another computer of the same local network: turn on **Another computer** in the pairing screen, download the extension as a zip, and pair it with the address and the code Hermes shows. Hermes lists first the address this computer uses on its network, and the others below it. Off by default.
- Every request of the extension is signed and its body and answer encrypted (a sealed channel); the token reaches the browser encrypted at pairing. Your pairing from an earlier version keeps working.
- No automation blueprints any more: jobs you made from them stay in Hermes's cron until you remove them, and `tube_status` lists them.
- The cache cleanup (finished AI jobs, expired searches, unsaved previews) runs for everyone, once a day.

**Hardening in 0.2.1**

- Cleanup is approved only in Hermes Desktop or at the `/tube cleanup` prompt of the local Hermes CLI. On Telegram and other chat apps, `/tube cleanup` only lists.
- The extension records nothing before pairing and keeps its token where youtube.com cannot read it.
- A daily maintenance job trims old jobs, searches, previews and history.
- Routine names are English (`hermes-tube-morning-digest` and the others). Jobs from 0.1.0 are renamed the first time `/tube routines` runs.

**What has been run end to end**

- **0.2.2, in Google Chrome 158 on macOS, on one real signed-in YouTube account, with the plugin installed from scratch through Hermes Desktop's Install from Git:**
  - On the same Mac: the folder dragged onto the Extensions page; the extension connected by itself with the invitation, read 882 channels and showed the bar in YouTube's menu.
  - On a second Mac of the same local network: **Another computer** turned on, the zip saved with **Download the extension (.zip)**, the folder loaded, and pairing with the first address Hermes listed and the code; then the same 882 channels read in that browser and the bar on youtube.com.
  - On both: after Hermes restarted, the extension reconnected by itself once the HermesTube page was open in Desktop; removing the extension disconnected its device in Hermes.
  - The extension's own client also sent 70 sealed requests with a body and 8 in parallel.
  - Not run in 0.2.2: a second computer on Windows or Linux.
- **0.2.1, in Google Chrome 158 on macOS, on one real signed-in YouTube account with the interface in Brazilian Portuguese:** installing the plugin from its repository with Hermes open; Set up the extension, after which the extension connected by itself with the invitation in its folder, in under 10 seconds, with no code to type; nothing recorded before that, then the subscriptions read without a click (879 channels, not yet compared with the count YouTube shows); a cleanup list, then unsubscribing from one channel and resubscribing to it through the extension, each released with Run now; the bar in YouTube's menu, showing a channel as subscribed; and an update with the same version number but other files: Hermes saw that the folder held older files, offered **Update the files**, and after **Reload** on the HermesTube card the browser reported the new files.
- **Earlier versions, in real Chrome on macOS, on one signed-in YouTube account with the interface in Brazilian Portuguese:** reading subscriptions (one to three in 0.1.0, 877 in 0.2.0); unsubscribing and resubscribing through the extension with one to three subscriptions (0.1.0 and 0.2.0); and, for 0.2.0, the bar in its three places, collapsing it, its keyboard shortcut, Edit mode with reordering and Undo, favorites and Only favorites, the channel card (follow, favorite, move, new folder), History with the undo of a change made in the browser, and Export backup.
- **On one real Telegram chat, for 0.1.0:** `/tube` status and tabs, triage with its buttons, cleanup with an empty list, installing the routines, and the morning digest message.
- **Not yet run on a real computer in 0.2.1, covered by automated tests:** the bar's other parts (its shortcut, Edit mode, favorites, the channel card), a setting changed in Hermes showing in the bar, and `/tube` on Telegram.
- **Not yet run in a real app:** Import backup, drag and drop in the bar, typing a folder name with an input method editor (IME), the update page's folder button in Chrome, updating in Edge, Brave, Vivaldi, Opera and Arc, Linux with a screen, and Windows.
- **Built and covered by automated tests but not yet run end to end either:** the other four routines' messages, `/tube topic` on Telegram, the video cards in the Desktop chat, adding a channel by link and other YouTube interface languages.
- Treat all of them as experimental.

</details>

## Installation

| You need | Notes |
|:---|:---|
| **Hermes Agent 0.23.1** or newer | with Hermes Desktop |
| **A model** set up in Hermes | only for the AI features |
| **A Chromium browser** signed in to YouTube | Chrome 120 or newer, Edge, Brave, Vivaldi, Opera, Arc |
| **macOS or Linux** | Windows: looking for testers |
| **One computer, or two on the same local network** | the browser with the extension on the computer where Hermes runs, or on another one of the same local network (**Another computer** in the pairing screen) |
| **git** | the install clones the repository |

1. **Install the plugin.**

   ```bash
   hermes plugins install pedroberaldo87/Hermes-Tube/plugin --enable
   ```

   Hermes warns that this is a "custom (unreviewed) source": expected for a plugin installed from a repository. In Hermes Desktop, Plugins > Install from Git does the same, with no restart.

2. **Open HermesTube** in the sidebar: load the demo, paste a channel or choose Connect the browser extension.

3. **Install the extension.** It does not come from the Chrome Web Store: the plugin ships it. Press **Set up the extension**. Hermes puts a `HermesTube Extension` folder in your home folder and opens the browser's Extensions page. Turn on Developer mode and drag the folder onto the page.

4. **It connects by itself** with a one-time invitation inside the folder, then reads your subscriptions. If it asks for a code, open **Connect another way** in Hermes.

5. **A browser on another computer?** In the pairing screen, turn on **Another computer** and press **Download the extension (.zip)**. On that computer, unzip it and load the folder the same way, then in the extension open **Connect another way** and type the address and port and the code Hermes shows. Hermes lists first the address this computer uses on its network; if that one doesn't connect, try the others listed below it.

<p align="center">
<img src="docs/screenshots/connect-pairing.png" alt="HermesTube's connect screen with sample data: the Set up the extension steps, the wait for the extension to connect by itself, and the three steps (load the extension in Chrome, reading your subscriptions, ready)" width="620">
</p>

**Updates.** When a new version ships, Hermes shows a notice at the top of Subscriptions. Coming from 0.1, press **Update the extension** in the notice, then **Reload** on the HermesTube card in the browser. From 0.2.1 on, the extension's popup and its bar on YouTube also show **Update**: click it, drop the `HermesTube Extension` folder onto the page that opens (or choose it with the button), and click **Save changes** when Chrome asks. Chrome asks on every update; keep Developer mode on.

- The full guide, with troubleshooting and how to remove everything, is in [docs/user/install.md](docs/user/install.md).
- To remove the plugin: `hermes plugins remove hermes-tube` (remove the routines first if you installed them).

<details>
<summary><b>Troubleshooting, requirements in detail and building the extension yourself</b></summary>

**The steps in full**

- In HermesTube choose "Connect the browser extension", pick your browser if Hermes found more than one and press **Set up the extension**.
  - The plugin ships the extension built; Hermes copies it, with a one-time invitation, to a `HermesTube Extension` folder in your home folder and opens that browser's Extensions page and the folder.
  - On the Extensions page, turn on Developer mode, and drag the folder onto the page (or choose Load unpacked and pick it).
  - The screen always shows these steps, the address and the folder path with copy buttons; if you get stuck, **Ask Hermes to help** opens a chat with a ready request that you read and send.
- The extension connects by itself with the invitation (single use, 30 minutes). If it asks for a code, open **Connect another way** in Hermes: a 6-digit code (5 minutes, single use) to type in the extension.
- To update from 0.2.1 on, click **Update** in the extension. Drop the `HermesTube Extension` folder onto the page that opens, or choose it with the button (for a folder Hermes wrote, the page shows where it is). Then click **Save changes**; Chrome asks on every update.
- The other way, and the one to use coming from 0.1: the button of the Hermes notice (**Update the extension** or **Update another way**) rewrites the folder; then press Reload on the HermesTube card in `chrome://extensions`.
- If you are updating from 0.1, restart Hermes once ([how to update](docs/user/install.md#updating)).

**If something does not show up**

- Once the catalog listing is live, `hermes plugins install hermes-tube` works too on macOS and Linux (until then it says the plugin is not in the catalog).
- Without `--enable`, answer yes to "Enable now?", or switch the plugin on in Hermes Desktop under Capabilities → Plugins.
- If HermesTube does not show up in the Desktop sidebar, open Capabilities → Plugins and turn on the Desktop switch of the HermesTube row.
- If the tools or `/tube` do not show up, restart the gateway: `hermes gateway restart`.
- If the extension says Hermes is closed after a restart, open the HermesTube page in Desktop: the plugin's server comes back and the extension reconnects by itself.
- "The plugin isn't on in …" (in the side panel or on the main screen) means the Desktop is on a profile without the plugin: go back to the profile where you installed it, or turn the plugin on in Capabilities → Plugins.
- "HermesTube is not installed on the Hermes this window is connected to" means that Hermes has no plugin: install it there, or switch the connection.
- If every YouTube request fails with "non-public address", your system answers YouTube's names with addresses in `198.18.0.0/15`, which the plugin refuses by default. Add `security.fake_ip_ranges: [198.18.0.0/15]` to the profile's `config.yaml`.
- After an update, an open HermesTube screen may say "HermesTube was updated. To use the new version, open the command palette and run “Reload desktop plugins”." Do that.

**Requirements in detail**

- Hermes Agent 0.23.1 or newer, with Hermes Desktop for the pages.
  - `hermes --version` shows yours; the [Hermes docs](https://hermes-agent.nousresearch.com/docs) say how to install or update it.
- An AI model set up in Hermes for the AI features (organize, cleanup reasons, topic tabs, the folder summary routine).
  - Everything else works without one.
- For the extension: a Chromium browser signed in to YouTube — Chrome 120 or newer, Edge, Brave, Chromium, Vivaldi, Opera or (on macOS) Arc.
  - Day-to-day testing is in Chrome on macOS; the install guide says what has been tried on each system. Updating from the extension has run only in Chrome on macOS.
- Systems: macOS (day to day) and Linux (run in a Debian container, also without a screen).
  - Windows, with Hermes inside WSL 2 (the usual way) or installed natively, is checked only by automated tests and a Linux container that imitates WSL: it has not yet run on a real Windows machine.
  - We are looking for Windows testers: if you run it on Windows, open an issue with what worked and what broke.
  - Pull requests are welcome.
  - The install guide has the details, including what to do when the browser on Windows cannot reach Hermes inside WSL.
- git (the install clones the repository).
  - On a minimal Linux, the Hermes installer also needs `libatomic1`.
  - Node.js 22 or newer only if you build the extension yourself.

**Build the extension yourself**

```bash
git clone https://github.com/pedroberaldo87/Hermes-Tube
cd Hermes-Tube
npm ci
EXT_DIST_DIR=extension/dist npm run build:ext
```

- In your browser, open its Extensions page (`chrome://extensions`, `edge://extensions`, …), turn on Developer mode, choose Load unpacked and pick the `extension/dist` folder.

</details>

## Configuration

- Settings live in Hermes, per profile: Capabilities → Plugins, gear on the HermesTube row.
- They are declared in `plugin/plugin.yaml`.

<details>
<summary><b>The five settings and their defaults</b></summary>

| Setting | Default | What it does |
|---|---|---|
| RSS refresh interval (minutes) | 30 | minimum time between automatic checks for new videos (5 or more) |
| Language | `auto` | `en`, `pt-BR` or `auto`; `auto` follows the app on the pages and Hermes's display language (`display.language`) in `/tube`, tools and routines, falling back to English |
| Keep ex-subscriptions (days) | 30 | how long cancelled channels stay in Ex-subscriptions |
| Topic tabs refresh (days) | 7 | saved with each new topic tab; this version does not refresh topic tabs on its own |
| Mascot announces favorites | on | the mascot shows a short note when a favorite channel posts a new video |

- The AI features run on the plugin's own task, listed in Settings → Models as "YouTube curator", so you can give them a different model from the chat.
- The plugin needs no API key and no environment variable.

</details>

## Usage

| Where | Try this |
|:---|:---|
| **Hermes Desktop** | Open HermesTube in the sidebar and click a video to watch it |
| **Chat** | "What's new on YouTube today?" · "Make a tab about home espresso" |
| **Telegram** | `/tube` · `/tube triage` · `/tube cleanup`<br>`/tube topic <subject>` · `/tube routines` |
| **youtube.com** | Your folders in a HermesTube bar, and a card on every channel page |

**Guides:** [install](docs/user/install.md) · [the bar, History and backup](docs/user/browser.md) · [Telegram](docs/user/telegram.md)

<details>
<summary><b>Usage, in full</b></summary>

**Desktop**

- HermesTube in the sidebar opens the HermesTube page at its Subscriptions section.
- Manage and Cleanup are sections of the same HermesTube page, and the Subscriptions pane shows your folder tree.
- Click a video to watch it in the Watch section, or ⌘/Ctrl-click to open it on YouTube.

**Chat**

- Ask "what's new on YouTube today?", "why don't I see channel X anymore?" or "make a tab about home espresso".
- Hermes uses the plugin's nine `tube_*` tools.
- They never approve a cancellation.

**`/tube`**

- A summary in any chat.
- On Telegram (or another Hermes messaging platform with buttons): `/tube triage`, `/tube cleanup`, `/tube topic <subject>`, `/tube routines`.
- On Telegram, `/tube cleanup` only lists the candidates. Approve them in Cleanup in Hermes Desktop, or with `/tube cleanup` in the local Hermes CLI.
- Use it in a direct chat with your bot, not in a group.
- See [docs/user/telegram.md](docs/user/telegram.md).

**Routines**

- Five scheduled routines (morning digest, favorites, folder summary, monthly cleanup list, new channels without a folder), installed from Telegram with one confirmation, plus a daily maintenance job that uses no model.
- In `hermes cron list` they are named `hermes-tube-morning-digest`, `-favorites-alert`, `-folder-digest`, `-cleanup-monthly`, `-new-without-folder` and `-maintenance`.
- On Telegram, each new favorite video arrives as one message with the video's cover, the channel, the title and the link (tested on Telegram; other platforms keep the plain cron delivery).
- Routines never mention demo channels.

**Extension**

- Syncs your subscriptions on pairing, every 6 hours and on Sync now; records the videos you watch, from pairing on; adds a HermesTube bar to YouTube, where you can also organize your folders and channels; runs the unsubscribes you approved after one Run now click in its popup (up to 100 items, for 2 hours), one at a time, in a visible tab, with a Stop button.
- How to use the bar, History and backup: [docs/user/browser.md](docs/user/browser.md).

</details>

## Privacy and disclosure

| What | In short |
|:---|:---|
| **Your library** | One SQLite database in your Hermes profile |
| **What the plugin reads** | Public `www.youtube.com` pages, without login |
| **What the AI sends** | Channel names, video titles and folder names, to your Hermes model |
| **The extension** | Talks only to your Hermes's plugin, in your signed-in browser |
| **Telemetry** | None: no analytics, no server of ours |

- Every action, with the file behind it: [Disclosure in plugin/README.md](plugin/README.md#disclosure).

<details>
<summary><b>The full list</b></summary>

- The plugin reads only public `www.youtube.com` pages (and, for the favorites cover, `i.ytimg.com` images), without login: channel RSS feeds, channel pages, the uploads and Shorts playlists of each channel, `/shorts/<id>` and `/watch` pages to learn each recent video's length and whether it is a Short, and the search page for topic tabs.
  - The Desktop pages load thumbnails from `i.ytimg.com` and channel avatars from the addresses YouTube gives.
- Your data is one SQLite database in the Hermes profile (`<HERMES_HOME>/plugin-data/hermes-tube/`).
  - The AI features send channel names, video titles and your folder names to the model you set up in Hermes.
- The extension talks only to the plugin's own server (ports 47615 to 47624): on `127.0.0.1` by default, and on this computer's local network only if you turn on **Another computer** in the pairing screen. Every authenticated request is signed and its body and answer sealed; the token reaches the browser encrypted, and a token in a header is accepted only on this computer, for older extensions. It acts only in your signed-in browser.
- No telemetry, no analytics, no server of ours.

</details>

## How it works

| **youtube.com** | ⇄ **Extension** | ⇄ **HermesTube plugin** | ⇄ **Hermes Desktop, chat, Telegram** |
|:-:|:-:|:-:|:-:|
| in your browser | connected, talks only to your Hermes | Python, inside Hermes | page, tools, /tube, routines |

- **Stores:** one SQLite database in your Hermes profile
- **Thinks with:** your Hermes model, only for the AI features
- **Reads:** public YouTube pages, without login

<details>
<summary><b>The parts, and the files behind each one</b></summary>

**Plugin** (`plugin/`, Python, runs inside Hermes)

- REST routes for the Desktop pages (`plugin/dashboard/plugin_api.py`, `plugin/api/`), RPC methods for long jobs and approvals (`plugin/rpc/`), agent tools (`plugin/tools/`), the `/tube` command (`plugin/commands.py`), routines (`plugin/routines/`) and a `pre_llm_call` hook for the chat video card.
- Data goes to SQLite through Hermes's plugin storage (`plugin/adapters/storage.py`)
- YouTube pages are read with the standard library (`plugin/core/youtube.py`, `plugin/core/http.py`)
- model calls go through Hermes (`plugin/adapters/hermes_llm.py`).

**Desktop pages** (`desktop-src/`, TypeScript and React on the Hermes Desktop plugin SDK)

- built with esbuild, not minified, into `plugin/desktop/plugin.js`, which Hermes Desktop loads.

**Extension** (`extension/`, Manifest V3, Preact, built with Vite)

- reads youtube.com in your browser and talks to a small HTTP server the plugin starts on demand (`plugin/ext/_server.py`): on `127.0.0.1`, or also on the local network when you turn on **Another computer**, with every authenticated route on a sealed channel. It connects with a one-time invitation or a code.

**Shared contract**

- the REST API (`contract/api.yaml`), the database schema (`contract/schema.sql`), the extension protocol (`contract/ext-protocol.md`) and the types generated from them (`shared/`).

- The Hermes plugin catalog installs only the `plugin/` folder.
- It carries a built copy of the extension (`plugin/extension/`, rebuilt with `npm run build:ext:plugin`), which the "Set up the extension" button copies out; the extension's source is `extension/`.

</details>

## Development

- You need a Hermes Agent checkout with `hermes` on your PATH, [uv](https://docs.astral.sh/uv/) and Node.js 22+.
- Details in [CONTRIBUTING.md](CONTRIBUTING.md).

```bash
make venv              # .venv with Hermes's Python plus pytest and ruff
npm ci
scripts/check          # every check: lint, tests, types, builds, catalog
scripts/check --fast   # the same without the builds
npm run typecheck      # tsc only
npm run test:js        # vitest only
```

<details>
<summary><b>Environment variables and test notes</b></summary>

- `HERMES_SRC` points to the Hermes Agent checkout (default `$HOME/.hermes/hermes-agent`); `TUBE_PY` overrides the Python that `scripts/check` uses.
- `HERMES_TUBE_DEV_PROFILE=<profile> make link-dev` links `plugin/` into a Hermes profile you use for development and enables it; `make status` lists that profile's plugins. Use a throwaway profile.
- Tests use saved or synthetic pages, not the network. Tests that hit the network are marked `live` and are left out by default.

</details>

## Security

- Please report vulnerabilities privately, as described in [SECURITY.md](SECURITY.md).
- It also lists what the plugin and the extension touch.

## Contributing

- Issues and pull requests are welcome.
- See [CONTRIBUTING.md](CONTRIBUTING.md) and the [Code of Conduct](CODE_OF_CONDUCT.md).

## License

MIT, see [LICENSE](LICENSE). Copyright (c) 2026 Pedro Beraldo.

*Author.* Pedro Beraldo: [GitHub](https://github.com/pedroberaldo87) · [X](https://x.com/PedroBeraldo)

Independent project: not affiliated with or endorsed by YouTube, Google or Nous Research.

<details>
<summary><b>Credits and notices</b></summary>

**Where it comes from**

- HermesTube continues MyTube (github.com/pedroberaldo87/MyTube), a Chrome extension by the same author that organized subscriptions inside youtube.com.
- MyTube was published under GPL-3.0; code carried over from it is relicensed under MIT by its sole author.

**How it was built**

- HermesTube was built with Hermes Agent itself.
- Pedro Beraldo defined the product, wrote down the decisions and decided what ships.
- An AI agent turned that into a plan and more than 80 written task briefs; each brief was run by a separate Hermes Agent session using a Claude model, in its own git worktree, writing tests first.
- Work was merged after review, and the project's full check (tests, type check, catalog validator) gates what ships.

**What belongs to Hermes**

- Hermes Agent and Hermes Desktop are made by Nous Research (MIT).
- HermesTube is built on their plugin interfaces.
- The video player is Hermes Desktop's own embedded player; the plugin only hands it the video link.
- This is an independent project, not affiliated with or endorsed by Nous Research.

**Third-party code**

- The Python plugin and the Desktop code bundle no third-party library: the Desktop code imports only what Hermes Desktop provides at runtime.
- The browser extension, which the plugin also ships built, bundles Preact (MIT).
- See THIRD_PARTY_NOTICES.md.

**YouTube**

- YouTube is a trademark of Google LLC.
- HermesTube is not affiliated with or endorsed by YouTube or Google.
- It reads public YouTube pages and acts only in your own browser.
- The demo lists 40 public YouTube channels by name; they have no connection with this project.

**Hackathon**

- Built for the Hermes Agent Plugin Hackathon (November 2026).

</details>

License texts of third-party code: [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
