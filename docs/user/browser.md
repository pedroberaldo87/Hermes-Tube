# The bar on youtube.com, History and backup

This guide covers what the HermesTube extension shows on youtube.com and what you can change from there, and, in Hermes, the History of changes and the backup. Installing and pairing the extension are in [install.md](install.md). The names below are the ones on the screens, in English.

## Where the bar goes

The bar has three places. All three show the same folders, tabs and new-video counts.

- **In YouTube's menu.** A HermesTube section in YouTube's left menu, above Subscriptions. Click its title to collapse it to one line with the total, and click again to open it. This browser remembers it, and every open YouTube tab follows.
- **Dock on the right.** A thin tab on the right edge of the page, with the total. Click it (its name is Open HermesTube) to open the bar as a panel. Escape or a click outside closes it. On video pages (`/watch`, `/shorts/`, `/live/`) it starts closed; on other pages it opens as you left it. It moves out of the player's way and hides in full screen.
- **Hidden.** No bar at all. Hidden turns the bar off. You can turn it back on from the extension icon or in Hermes.

You can change the place in three spots. They share one setting, kept in Hermes:

1. In the bar: the gear in its header (Bar settings) opens Where the bar goes, with the three places and Only favorites. With the keyboard, pick a place with the arrow keys and press Enter.
2. In the extension's popup (click the extension icon): the On YouTube section has the same choices.
3. In Hermes: in Manage, press Browser connected (Connect a browser while no browser is online). Under Connected browsers, the In the browser section has Bar position and Show only favorites in the browser. It shows up once a browser is paired.

A change in the bar or in the popup moves the bar in every open YouTube tab. A change in Hermes reaches the browser within half a minute, or at once when you bring a YouTube tab to the front. If the choice cannot be saved, the bar and the popup keep the old choice and say why: Hermes is not answering ("Check that it's open"), HermesTube is not installed or is off in the Hermes the browser talks to, or this browser is not connected to Hermes (open the extension to connect).

### Keyboard shortcut

Alt+Shift+Y (on macOS, Control+Shift+Y) opens or collapses the bar in the YouTube tab you are on: in YouTube's menu it collapses or opens the section, as a dock it opens or closes the panel, and with Hidden it does nothing. On video pages YouTube keeps its left menu closed, so the dock suits those pages better.

The popup shows the current shortcut. Change shortcut opens the browser's own page for extension shortcuts. If another extension already uses those keys, the browser may not give them to HermesTube, and the popup says "No shortcut set for the bar."

## Favorites and Only favorites

Folders can be favorites too, not only channels. To mark one:

- in Hermes, right-click a folder or a channel in the folder pane and choose Add to favorites, or use the star next to a folder in Manage's folder list;
- in the bar, with Edit on (below), or with the star on the This channel card.

With Only favorites on, the bar shows only your favorite folders, with everything in them (their subfolders and channels), and the Favorites tab, which holds the videos of your favorite channels. The total at the top counts each new video once. With no favorite folder yet, the bar says "No favorite folders yet" and offers Show everything, which turns Only favorites off.

The Only favorites button at the top of the folder pane in Hermes is a separate filter for that pane. It shows your favorite folders with everything in them and your favorite channels, and Hermes Desktop remembers it on its own.

## Edit mode

Press Edit in the bar's header. The tree becomes a list of your folders, each with a button that opens its channels, plus a No folder group. Press Edit again to go back.

- Drag a folder onto another folder at the same level to reorder them.
- Drag a channel onto a folder, onto No folder, or onto another channel (it goes to that channel's folder).
- Without dragging: each folder has buttons to move it up and down, and Alt with the arrow keys (Option on macOS) moves it too. Each channel has Move to…, which opens a list of folders. Escape closes it.
- The star on each folder and channel row marks it as a favorite.

Edit mode does not rename or delete anything. That stays in Hermes.

## The This channel card

On a channel page (`/@handle` or `/channel/…`, any of its tabs), the bar shows a This channel card at the top. On a video page it shows the card of the video's channel; open the dock first if the bar is docked. Older `/c/` and `/user/` addresses, the search page and Shorts get no card.

- A channel that is not in HermesTube yet (or a former subscription): Follow in HermesTube. This does not subscribe you on YouTube. The channel shows up in your HermesTube tabs, and nothing changes in your YouTube account.
- A channel you have: the star marks it as a favorite, and the Folder list puts it in a folder or in No folder. New folder… asks for a name; Enter or Create makes the folder, with the channel in it, at the top level. Escape or Cancel leaves it.
- On a video page: Watch later puts the video in Hermes's Watch later tab, and Add to playlist lists your local playlists. Playlists are created in Hermes.

## Undo

**In the browser.** After a change, a short notice at the top of the bar says what changed. When the browser can undo it, the notice has Undo for 8 seconds; it stays while the pointer or the keyboard focus is on it. If Hermes refuses or is closed, the bar puts back what it showed and the notice says why (for example "Nothing changed because Hermes is closed or not answering.").

The browser can only undo its own changes, made from the same browser, and only while nothing changed the same channel or folder afterwards. Otherwise the notice says "This was changed again since. Undo it in Hermes." or "This change was made in another browser. Undo it in Hermes." Watch later and Add to playlist have Undo in the browser; undoing an add takes out only the videos that click added. The bar settings and following a former subscription have no Undo in the browser.

**In Hermes.** In Manage, open More actions, then History. It lists the changes to your channels and folders, newest first. Each line says what changed, who made it (You, Hermes, Browser or Routine) and when. Undo is there when the change can still be undone, including changes made in the browser; Show older changes loads more. Watch later and Add to playlist from the browser are listed as Browser, and both can be undone there too. The bar settings are not in History. An import cannot be undone from History. Undoing a Cleanup approval takes its channels out of the unsubscribe queue, as long as the extension has not run them yet; after that, use Resubscribe in Cleanup, under Ex-subscriptions. Undo never adds anything to that queue.

## Backup

Both are in Manage, under More actions.

- **Export backup** saves a JSON file named `hermestube-backup-<date>.json` with your folders (and which are favorites), tags, channels (folder, tags, favorite, mute, relation, note), tabs, topic tabs and video states (watched, later, archived, and your reactions). It does not carry playlists, the change history, paired browsers, the unsubscribe queue or the bar settings.
- **Import backup…** reads such a file (up to 50 MB) and shows what it holds before anything changes. Press Import to go on. It adds what is missing: channels, folders and tabs you already have stay as they are, and video states come in only for videos that have none here yet. Nothing here is deleted, and no channel is unsubscribed or queued for unsubscribing. Topic tabs in the file are not imported. A backup from a newer version of HermesTube is refused: update HermesTube first. After the import, a summary shows what came in.

## Updating the extension

When Hermes has a newer extension, the popup and the bar show **Update**. Nothing updates by itself.

1. Click **Update**. The first time, a tab of the extension opens and asks for the extension folder. The tab shows the path of the folder Hermes wrote. Click **Choose the folder**, click the `HermesTube Extension` folder you loaded in Chrome once, then **Select**. Or drag that folder onto the tab: no window at all. Either way the extension checks that it is its own folder before anything else.
2. Chrome asks "Save changes to HermesTube Extension?" Click **Save changes**. Chrome asks on every update: it forgets the permission each time the extension restarts.

Why Chrome asks: an extension loaded from a folder cannot change its own files. The File System Access permission lets this extension's own page write inside that one folder, only after you choose it and accept. Before writing, the extension checks that the folder is its own and that every file matches the fingerprint Hermes sent; then it writes the new files and restarts itself. Same folder, same extension: the connection and settings stay. Developer mode must stay on.

From the bar the click opens the update tab, which needs one more click. More in [Updating](install.md#updating). YouTube tabs that are already open switch to the new version by themselves. If Hermes says a browser has an older extension and the note stays, the browser loads the extension from another folder.
