# Changelog

Each version starts with `## <version> · <Patch|Minor|Major> · <title>`, then one
plain sentence, then New / Changed / Removed / Fixed items. Every item is
`- **What.** Why it matters. Example: what you'll see.` The update email is
built from this file (`scripts/release_email.py`), so write it for a reader,
not for a developer.

## 0.1.6 · Patch · Light and dark that work, and a way back to today
The light and dark switch is now an icon at the top and it works, and one tap takes you back to the newest brief.

### New
- **Back to the newest brief.** When you're on an earlier day, a double-arrow icon appears beside the date; tap it, or double-click the date. Example: you're reading Tuesday, tap the double arrow and you're back on Thursday.

### Removed
- **"What shapes Explore" in Settings.** Explore still learns from what you follow, hide and vote; it just doesn't explain itself. Example: Settings goes from Your nebulas straight to Connection.

### Fixed
- **Light and dark didn't change anything.** The colors it switches were missing from the app. Example: tap the moon and Nebula turns dark right away, even if your Mac is light.

### Changed
- **One icon instead of three buttons.** A moon beside Settings switches to dark; in dark it shows a sun to switch back. Settings → Appearance has Match my Mac to follow your Mac again. Example: your Mac is dark at night; tap the sun to read in light.
- **Works on older macOS.** The colors no longer rely on a newer Safari feature. Example: Nebula looks the same on macOS 12 as on macOS 15.

## 0.1.3 · Patch · Encrypted backups, a quieter header
Your journal and progress are now encrypted on your Mac before they reach the sheet, and the header is quieter.

### New
- **Encrypted App Sync.** Your backup is locked on this Mac with a key kept in your Keychain, so the sheet, anyone you share it with, and anyone who gets the script's address and key see only scrambled text. Example: open the hidden App Sync tab and you'll see a long jumble, not your journal.
- **Sync key for another Mac.** Settings → Connection → Copy this Mac's key, then on the other Mac paste it and choose Use this key. Example: set up a second Mac and your journal opens there too.
- **Backups from outside are refused.** Anything in the sheet that wasn't locked by a Nebula app is ignored and replaced. Example: junk written to the App Sync tab never reaches your app.

### Removed
- **"Synced" time under the date.** The date already tells you the brief is current. Example: Markets shows "Friday, December 18" and the sync icon, nothing else.

### Changed
- **A line appears only when something's wrong.** It says what to fix, and your saved copy stays on screen. Example: "The sheet refused the key. Check it in Settings → Connection." Being offline shows no line; the date tells you which day you're reading.

## 0.1.2 · Patch · Your YouTube channels, a week of briefs, light or dark
Your approved channels join Explore, a week of briefs is one tap away, and you choose light or dark.

### New
- **Your YouTube channels.** The 14 you approved appear next to the stories they match: AI Explained, Andrej Karpathy, Yannic Kilcher, Two Minute Papers (Models); Starter Story, Y Combinator (Builders); Fireship, Latent Space (Tools and repos); Dwarkesh Patel, a16z, Bloomberg Technology (Where AI is landing); The Plain Bagel, Ben Felix, Patrick Boyle (Markets). Example: open the Markets topic to see a new Ben Felix video under the stories.
- **Look back 7 days.** Tap the date at the top of Markets or AI to pick any of the last 7 days. Example: tap "Thursday, December 17", choose Tuesday, and see that day's stories and that day's ETF prices.
- **Sync icon by the date.** The circular arrows beside the date sync right away and spin while they work. Example: tap it after the 5:45pm Markets brief lands.
- **Light and dark switch.** Settings → Appearance: System, Light or Dark. Example: choose Dark to keep Nebula dark even when your Mac is light.
- **Missing-channel check.** Settings → Connection says how many channels were found. Example: "13 of 14 channels found; not found: Latent Space."

### Changed
- **Videos kept in check.** For you shows one video, labelled "Worth watching", and a topic shows at most two, one per channel, from the last 7 days. Example: the Models topic shows the newest AI Explained and Karpathy videos, not eight in a row.
- **Settings stay on each Mac.** Theme and notification choices aren't copied to your other devices by App Sync. Example: dark on your laptop, light on another Mac.

### Removed
- **"What stood out to you?"** The prompt under each brief is gone. Example: a brief now ends with its last story. Your journal is still one tap away.

## 0.1.1 · Patch · Sync from the Brief Log
Briefs now come straight from the Brief Log your brief runs already write. No GitHub key.

### New
- **Sync button.** On every brief, in Explore, in Settings and in the menu bar. Example: tap Sync after the 5:45pm Markets brief lands.
- **App Sync.** Your journal, progress, follows and votes are backed up to your sheet. Example: on another Mac, press Sync and your journal is there.
- **Clear and re-download.** Throws away the saved copy and fetches fresh. Example: use it if a brief ever looks out of date.

### Removed
- **GitHub feed key.** Replaced by the sheet connection. Example: Settings shows Connection instead of Feed key.

## 0.1.0 · Minor · First Mac version
The Nebula daily page as a Mac app.

### New
- **Nebula for Mac.** Romans 8, Markets, AI, Explore and your journal in one window, with notifications, a menu bar icon and ⌘⇧N. Example: close the window and Nebula stays in the menu bar.
