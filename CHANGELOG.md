# Changelog

## 0.1.2 · Approved YouTube channels
- 14 channels approved by Duwan on Dec 18 (`src/data/channels.json`): AI Explained, Andrej Karpathy, Yannic Kilcher, Two Minute Papers (Models); Starter Story, Y Combinator (Builders); Fireship, Latent Space (Tools and repos); Dwarkesh Patel, a16z, Bloomberg Technology (Where AI is landing); The Plain Bagel, Ben Felix, Patrick Boyle (Markets).
- Settings → Connection says how many channels were found and names any that weren't.
- The sheet script accepts channel ids as well as handles, and caches each channel's videos for an hour.

## 0.1.1 · Sync from the Brief Log
- Briefs now come from the Brief Log tab your brief runs already write, through a small script in the Nebula Engine sheet (`sheet-script/Code.gs`). The GitHub feed key is gone.
- **Sync** on every brief, in Explore, in Settings and in the menu bar, plus **Clear and re-download**.
- **App Sync**: your journal, progress, follows and votes are backed up to the sheet and brought in from another device on Sync; when both changed, Nebula asks.
- Explore can mix in YouTube videos from approved channels (none approved yet).
- Test data is now made up; no real brief content in this public repo.

## 0.1.0 · First Mac version
- The Nebula daily page as a Mac app, with the same look, Romans 8 plan, journal and nebula settings.
- Live Markets and AI briefs from the engine's feed, cached for offline.
- Explore built from real brief topics: follow, hide, vote stories up or down.
- Removed: the sample friends, "Pass on", seeded journal entries, the sample Explore shelf and the "New nebula" chat (new nebulas start from a simple 3-part plan).
- Fonts and the QR library are inside the app. Times follow the Mac's time zone.
- Mac extras: notifications at refresh times, menu bar icon, ⌘⇧N, export and import, in-app updates.
