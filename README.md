# Nebula for Mac

The Nebula daily page as a Mac app: Spiritual (Romans 8), the live Markets and
AI briefs from `nebula-engine`, an Explore page built from real briefs, and your
journal. It updates itself.

## Install (once)

1. Open the newest release on this repo's **Releases** page and download
   `Nebula_<version>_universal.dmg`.
2. Open it and drag **Nebula** to **Applications**.
3. The first time only: open Nebula, click **Done** on the warning, then
   System Settings → Privacy & Security → **Open Anyway**. (The app isn't
   notarized with a paid Apple developer account.)
4. Connect your sheet: see "Connecting the Brief Log" below.

After that, updates arrive inside the app: "Nebula x.y.z is ready · Restart".

## Connecting the Brief Log (once)

Every brief run already saves its record to the **Brief Log** tab of the Nebula
Engine sheet. A small script in that sheet lets the app read it.

1. Open the Nebula Engine sheet → **Extensions → Apps Script**.
2. Replace everything in `Code.gs` with [`sheet-script/Code.gs`](sheet-script/Code.gs). Save.
3. Choose **setup** in the function menu, click **Run**, and allow access
   (Google warns that the app isn't verified: Advanced → Go to … → Allow).
   The execution log shows your **key**.
4. **Deploy → New deployment →** gear → **Web app**. Execute as: **Me**.
   Who has access: **Anyone**. Deploy and copy the **Web app URL**.
5. In Nebula: Settings → **Connection** → paste the URL and the key → **Connect**.

What the script can reach: only this spreadsheet (`@OnlyCurrentDoc`). What it
returns: the newest AI and Markets records from the Brief Log, the app's own
backup in a hidden **App Sync** tab, and new videos from approved YouTube
channels. Every call needs the key; without it the answer is "denied". If the
key ever leaks, run `newKey` in the script and paste the new key into the app.

## What it does

| Part | How |
| --- | --- |
| Sync | Reads the newest AI and Markets records from the Brief Log. Runs on open, every 30 minutes, at each refresh time, and when you press **Sync** (on each brief, in Explore, in Settings, or from the menu bar). Keeps the last good copy, so it works offline. **Clear and re-download** drops the saved copy and fetches fresh. |
| Explore | One topic per brief section over the 7 days up to the newest brief. Follow (adds a tab), Hide, vote stories up or down. Videos from approved channels appear in their topic and mixed into For you. |
| App Sync | Your nebulas, journal, progress, follows and votes are encrypted on the Mac (AES-256-GCM, key in the Keychain) and backed up to the sheet's hidden App Sync tab a few seconds after each change. The sheet only ever holds scrambled text; unsealed data in that tab is ignored. Another Mac needs the same sync key (Settings → Connection). A newer copy from another device is used on Sync if nothing changed here; if both changed, Nebula asks. |
| YouTube | Only channels listed in `src/data/channels.json` (each approved by Duwan, with the Explore topic it belongs to). |
| Connection | The script's address and key live in the macOS Keychain. The page never sees them. |
| Notifications, menu bar, ⌘⇧N | As before. |
| Time zone | Refresh times follow your Mac's time zone. |

## Making a new version

```
npm run bump 0.1.1          # sets the version in all three files
git commit -am "v0.1.1" && git push
```

Pushing a new version number to `main` starts the **Release** workflow: it
builds a universal `.dmg` on GitHub's Macs (about 10–15 minutes), signs the
update, tags `v0.1.1` and publishes the release. A version that's already
released is skipped. Installed apps pick it up
the next time they open.

## Checks

- **CI** on every pull request: the click-through QA (`tests/qa_app.py`, every
  main flow in a real browser against made-up Brief Log records) and a
  compile check of the native side with warnings treated as errors.
- Run the QA locally with `pip install playwright && playwright install chromium && npm run qa`.

## Secrets this repo needs (Settings → Secrets and variables → Actions)

| Name | What |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | The updater's private key. Installed apps only accept updates signed with it. Keep a copy somewhere safe: if it's lost, every installed app has to be reinstalled by hand once. |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password. |

The matching public key is in `src-tauri/tauri.conf.json`. No other secret is
used: the sheet connection lives only in your Keychain.
