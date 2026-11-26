# HermesTube on Telegram: `/tube` and routines

HermesTube adds one command, `/tube`, and five routines. They work on any Hermes messaging platform that shows buttons; this guide uses Telegram. Connecting Telegram to Hermes is a Hermes feature, covered in the [Hermes docs](https://hermes-agent.nousresearch.com/docs).

Answers come in English or Brazilian Portuguese. The plugin's Language setting (Capabilities → Plugins → gear on the HermesTube row) decides; on `auto`, typing an English subcommand (`triage`, `cleanup`, `topic`, `tabs`, `routines`, `help`) answers in English and a Portuguese one (`triar`, `faxina`, `assunto`, `abas`, `rotinas`, `ajuda`) in Portuguese, and otherwise `/tube` and the routines follow Hermes's display language (`display.language`), falling back to English.

## How the buttons work

- Each question shows numbered options. Press one, or type its number.
- Any other reply, a timeout (90 s by default, the profile's `agent.clarify_timeout`) or "Other" stops the command without changing anything.
- Every answer is saved when you give it. To end a loop early, pick "stop": the Hermes `/stop` command does not stop it.
- One command asks at most 10 questions.

In the Desktop chat and the CLI there are no buttons: `/tube` answers in text and points you to the HermesTube page in Hermes Desktop. The one exception is `/tube cleanup` in the local Hermes CLI, which asks its questions in the terminal (see Cleanup below).

Use `/tube` in a direct chat with your bot. In a group, channel or topic, where any member could read the answer or press its buttons, `/tube` shows nothing and approves nothing: it only replies that it works in a direct chat with the bot.

## Commands

| Command | What it does |
|---|---|
| `/tube` | summary: new videos, tabs with news, favorites that posted, extension status, the next video to triage |
| `/tube triage [n]` | up to `n` new videos (1 to 10), one question each: seen, later, archive, like, stop |
| `/tube cleanup` | the last cleanup scan, group by group; it approves nothing here |
| `/tube cleanup new` | scan again first (up to 1.5 minutes), then the same |
| `/tube topic <subject>` | builds a topic tab (up to 1.5 minutes), shows the preview and asks: save or not now |
| `/tube tabs` | your tabs with new-video counts |
| `/tube status` | refresh state, extension, queue |
| `/tube routines [keys]` | installs the routines, after one confirmation |
| `/tube routines remove [keys]` | removes them, after one confirmation |
| `/tube help` | the list above |

### Cleanup

On Telegram and other chat apps, `/tube cleanup` shows the last scan group by group (Inactive, Not watched, Off profile, Marked by you) and approves nothing. Anyone the gateway lets in can write to the bot, so approval stays with you on your own computer:

- in the Cleanup section of Hermes Desktop, with "Review cancellation (N)" and then "Cancel N subscriptions";
- or with `/tube cleanup` in the local Hermes CLI, in a terminal. There it asks, for each group, "skip", "Unsubscribe these N" or "stop", then again "no, skip", "stop" or "Confirm (N)". Only "Confirm (N)" approves; a repeated "2" stops.

Approved channels go to the queue. Nothing runs on its own: one Run now click in the HermesTube extension's popup releases the queue (up to 100 items, for 2 hours), and the extension then cancels them one at a time, in a visible tab on your computer. Until it runs, you can undo the approval in the Queue of the Cleanup section, in Hermes Desktop.

Channels can be resubscribed from Ex-subscriptions in the Cleanup section for 30 days.

### Asking in plain language

You can also just talk to Hermes in the chat: "what's new on YouTube?", "show me the new videos in my Science folder", "why don't I see channel X anymore?", "make a tab about home espresso". Hermes uses the plugin's tools for that. It does not cancel subscriptions; for that it points you to the Cleanup section of Hermes Desktop or to `/tube cleanup` in the local Hermes CLI.

## Routines

Install them from the Telegram chat where you want to receive them:

```text
/tube routines
```

Hermes asks once, with an Install and a Cancel button ("Instalar" and "Cancelar" in Portuguese). Pressing Install writes a small launcher script per routine into the profile's `scripts/` folder and creates one Hermes cron job per routine, delivering to this chat. Install only some with their keys, for example `/tube routines morning-digest favorites-alert`. The jobs are named `hermes-tube-<key>`. Jobs that 0.1.0 installed under Portuguese keys (`hermes-tube-bom-dia` and the others) keep working; the first `/tube routines` command of any kind (list, install or remove) renames them in place, with their schedule, delivery and history. The old keys are still accepted.

| Key | When | What you get | Uses the model? |
|---|---|---|---|
| `morning-digest` | 08:00 daily | new videos from Favorites and counts per tab | no |
| `favorites-alert` | every 30 minutes | a message only when a favorite channel posts | no |
| `folder-digest` | 19:00 daily | a short summary of new videos per folder | only when there is something new |
| `cleanup-monthly` | day 1 of the month, 10:00 | the cleanup list and a pointer to `/tube cleanup`; it cancels nothing | no |
| `new-without-folder` | 09:00 daily | channels added recently without a folder | no |

Routines without news send nothing. Times use the profile's time zone. Channel, video, tab and folder names in routine messages are shown as plain text: links, formatting and file attachments hidden in a title are neutralised, and a few symbols are swapped for look-alikes. Routines never mention or count demo channels. If the folder summary fails (for example, the model is unavailable), the next summary covers the same videos again. In a rare case (the send command times out after the message went out) a favorites card can arrive twice: the plugin prefers a duplicate to a lost notice. A Short's cover is sent upright when YouTube has a vertical thumbnail for it; some older Shorts still show black bars. A sixth job, `hermes-tube-maintenance` (daily at 04:00, no model), is installed with them. It moves ex-subscriptions older than the "Keep ex-subscriptions" setting out of the list, deletes finished AI jobs older than 30 days and expired searches, keeps the last 90 days and at most 10,000 rows of the change history, and deletes topic tab previews that were never saved after 7 days.

`folder-digest` is a Hermes agent job and runs on the profile's main model. To give it another model: `hermes cron list` to find its id, then `hermes cron edit <id> --model <model>`.

Hermes Desktop also offers three automation blueprints from the plugin (Cron page), under the same keys: a folder summary (`folder-digest`), the monthly cleanup list (`cleanup-monthly`) and folder suggestions for new channels (`new-without-folder`; the model suggests, nothing is applied). Their text follows the same language rule. Jobs made from a blueprint always wake the agent, so they use the model on every run, and that agent has the profile's usual cron tools, not only the `tube_*` tools, while it reads YouTube titles and descriptions (fenced and marked as untrusted data). The routines that `/tube routines` installs are the stricter path: the folder summary runs with no tools.

### Removing routines

```text
/tube routines remove
```

One confirmation, then the jobs and their scripts are removed. It also deletes the saved cover images and the routines' progress marks. After a reinstall, `favorites-alert` starts again with the last hour, and `folder-digest` and `new-without-folder` with the last 24 hours. Without buttons (Desktop, CLI), nothing is removed; use `hermes cron list`, `hermes cron remove <id>` for each `hermes-tube-…` job, and delete the `hermes-tube-*.py` files in the profile's `scripts/` folder. Uninstalling the plugin does not remove routines, so do this first.
