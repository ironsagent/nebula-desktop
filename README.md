# Nebula for Mac

The Nebula daily page as a Mac app: Spiritual (Romans 8), the live Markets and
AI briefs from `nebula-engine`, an Explore page built from real briefs, and your
journal. It updates itself.

## Install (once)

1. Open the newest release on this repo's **Releases** page and download
   `Nebula_<version>_universal.dmg`.
2. Open it and drag **Nebula** to **Applications**.
3. The first time only: right-click Nebula in Applications → **Open** → **Open**.
   macOS asks because the app isn't signed with a paid Apple developer account.
4. In Nebula: Settings (top right) → **Live briefs** → paste the feed key → **Save key**.
5. Optional: Settings → **Your data** → paste what the web version's
   "Copy data for the Mac app" button copied, to bring your journal and progress across.

After that, updates arrive inside the app: when one is ready you'll see
"Nebula x.y.z is ready · Restart".

## What it does

| Part | How |
| --- | --- |
| Live briefs | Reads `feed/today.json` and `feed/explore.json` from the `feed` branch of `nebula-engine` (written by `python -m nebula feed`). Checks on open, every 30 minutes and at each refresh time. Keeps the last good copy, so it works offline. |
| Explore | One topic per brief section from the last 7 days. Follow (adds a tab), Hide (not my topic, or 30 days), vote stories up or down. Votes and follows rank Explore; they stay on this Mac. |
| Feed key | A read-only GitHub token, kept in the macOS Keychain. The page never sees it; the native side fetches the feed. |
| Notifications | At each nebula's refresh time ("Markets is ready"), if turned on in Settings. |
| Menu bar + hotkey | Closing the window keeps Nebula in the menu bar. ⌘⇧N shows or hides it from anywhere. |
| Your data | Export saves everything you made to Downloads; Import replaces it (a backup of what was there is kept first). |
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

- **CI** on every pull request: the click-through QA (`tests/qa_app.py`, 37
  checks in a real browser against a sample feed made by the engine) and a
  compile check of the native side with warnings treated as errors.
- Run the QA locally with `pip install playwright && playwright install chromium && npm run qa`.

## Secrets this repo needs (Settings → Secrets and variables → Actions)

| Name | What |
| --- | --- |
| `TAURI_SIGNING_PRIVATE_KEY` | The updater's private key. Installed apps only accept updates signed with it. Keep a copy somewhere safe: if it's lost, every installed app has to be reinstalled by hand once. |
| `TAURI_SIGNING_PRIVATE_KEY_PASSWORD` | Its password. |

The matching public key is in `src-tauri/tauri.conf.json`. No other secret is
used: the feed key lives only in your Keychain.
