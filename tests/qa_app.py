"""Click-through QA of the Nebula app page in a real browser (Chromium).

Serves src/ with made-up Brief Log records and videos standing in for the
sheet script, and checks every main flow: Sync, briefs, votes, Explore with
videos, follow and hide, App Sync between two devices, offline, import,
clear and re-download. Saves screenshots to tests/shots.

    pip install playwright && playwright install chromium
    python tests/qa_app.py
"""
import functools, http.server, json, shutil, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
FIX = ROOT / "tests" / "fixtures"
SHOTS = ROOT / "tests" / "shots"; SHOTS.mkdir(parents=True, exist_ok=True)
DEV = SRC / "dev-feed"
CHANNELS = SRC / "data" / "channels.json"
real_channels = CHANNELS.read_text()
shutil.rmtree(DEV, ignore_errors=True); shutil.copytree(FIX / "dev-feed", DEV)
CHANNELS.write_text((FIX / "channels.json").read_text())

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), functools.partial(Quiet, directory=str(SRC)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:8765/index.html"

fails = []
def check(cond, what):
    print(("PASS " if cond else "FAIL ") + what)
    if not cond: fails.append(what)

try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width": 460, "height": 860}, timezone_id="America/Los_Angeles",
                            permissions=["clipboard-read", "clipboard-write"])
        # thumbnails are not fetched in tests
        ctx.route("**/i.ytimg.com/**", lambda r: r.fulfill(status=200, content_type="image/gif", body=b"GIF89a\x01\x00\x01\x00\x00\x00\x00;"))
        # video dates are made relative to today, except the one meant to be too old
        def vids(route):
            import datetime as dt
            d = json.loads((FIX / "dev-feed" / "videos.json").read_text()); now = dt.datetime.now(dt.timezone.utc)
            for ch in d["channels"]:
                for i, v in enumerate(ch["videos"]):
                    if v["id"] != "ddddddddddd": v["published"] = (now - dt.timedelta(days=1 + i)).isoformat()
            route.fulfill(status=200, content_type="application/json", body=json.dumps(d))
        ctx.route("**/dev-feed/videos.json", vids)
        pg = ctx.new_page()
        errors = []
        pg.on("pageerror", lambda e: errors.append(str(e)))
        # aborted requests in the offline tests are expected; anything else is a bug
        pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
        pg.goto(URL); pg.wait_for_timeout(1500)

        tabs = pg.locator("#tabs button").all_inner_texts()
        check(tabs == ["Spiritual", "Markets", "AI"], f"tabs in refresh-time order: {tabs}")
        m = pg.locator('.neb[data-id="markets"]')
        rows = m.locator("table tr").all_inner_texts()
        check(len(rows) == 6 and "$660.95" in rows[1] and "+1.2%" in rows[1] and "−0.4%" in rows[2], f"Markets ETF table from the logged prices: {rows[:2]}")
        check(m.locator(".story").count() == 3, "Markets: 2 stories + 1 small shift, calendar left out")
        check("Jobs report" not in m.inner_text(), "calendar lines stay out")
        check("December 17" in m.locator("h1").inner_text(), "Markets shows the newest logged day")
        check("Not financial advice" in m.inner_text(), "Markets keeps the disclaimer")
        check(m.locator(".fline").is_hidden(), "no synced-time line when all is well")
        a = pg.locator('.neb[data-id="ai"]')
        labels = [x.strip().lower() for x in a.locator(".label").all_inner_texts()]
        check(labels == ["early signals", "models", "builders", "where ai is landing", "also today", "keep learning"], f"AI sections in email order: {labels}")
        s = pg.locator('.neb[data-id="spirit"]')
        check("Meditation" in s.inner_text() and "Romans" in s.inner_text(), "Romans 8 plan loads from the bundled file")
        for bad in ("Maya", "Theo", "Ines", "Pass on", "github", "Feed key", "What stood out"):
            check(bad.lower() not in pg.content().lower(), f"nothing left of: {bad}")

        pg.locator("#tabs button", has_text="Markets").click(); pg.wait_for_timeout(500)
        m.locator("[data-sync]").click(); pg.wait_for_timeout(600)
        check("Synced" in pg.locator("#toast").inner_text(), "Sync button on a brief syncs")
        pg.screenshot(path=str(SHOTS / "1-markets.png"))
        up = m.locator('.vote button[data-vote="1"]').first
        up.click()
        check(up.get_attribute("aria-pressed") == "true", "vote up marks the button")
        votes = pg.evaluate("JSON.parse(localStorage.getItem('neb.votes'))")
        check(len(votes) == 1 and list(votes.values())[0]["topic"] == "markets:stories", "vote saved with its topic")
        look = m.locator("select[data-look]")
        check(look.locator("option").count() == 2, "Markets day picker lists the logged days")
        look.select_option("2026-12-16"); pg.wait_for_timeout(300)
        check("December 16" in m.locator("h1").inner_text() and "An earlier day" in m.inner_text(), "picking an earlier day shows that brief")
        check(m.locator(".dhead [data-sync]").count() == 1 and m.locator(".dpick select[data-look]").count() == 1, "date is the picker, sync icon sits beside it")
        check("Newest" not in m.inner_text(), "no 'Newest' label")
        check("$639.83" in m.locator("table").inner_text(), "the earlier day's own ETF prices")
        check(m.locator("[data-newest]").count() == 1, "an earlier day shows the back-to-newest icon")
        m.locator("[data-newest]").click(); pg.wait_for_timeout(300)
        check("December 17" in m.locator("h1").inner_text() and m.locator("[data-newest]").count() == 0, "the icon goes back to the newest day")
        m.locator("select[data-look]").select_option("2026-12-16"); pg.wait_for_timeout(300)
        m.locator(".dpick").dispatch_event("dblclick"); pg.wait_for_timeout(300)
        check("December 17" in m.locator("h1").inner_text(), "double-clicking the date goes back to the newest day")
        pg.locator("#tabs button", has_text="AI").click(); pg.wait_for_timeout(500)
        pg.screenshot(path=str(SHOTS / "2-ai.png"))

        # Explore
        pg.locator('nav button[data-v="explore"]').click(); pg.wait_for_timeout(600)
        xt = pg.locator("#xtabs button").all_inner_texts()
        check(xt == ["For you", "Work", "Money"], f"Explore sections from real topics: {xt}")
        keys = pg.evaluate("JSON.parse(localStorage.getItem('neb.feed.explore')).topics.map(t=>t.key)")
        check(set(keys) == {"ai:early", "ai:models", "ai:builders", "ai:where_ai_lands", "markets:stories"}, f"topics leave out one-off lists: {sorted(keys)}")
        dates = pg.evaluate("JSON.parse(localStorage.getItem('neb.feed.explore')).topics.flatMap(t=>t.items.map(i=>i.date))")
        check("2026-12-01" not in dates and "2026-12-16" in dates, "Explore keeps the 7 days up to the newest brief")
        first = pg.locator("#shelf .page").first
        check(first.locator("button[data-t]").first.get_attribute("data-t") == "markets:stories", "voted-up topic ranks first")
        check(first.locator(".vid").count() == 1 and "i.ytimg.com" in first.locator(".vid img").first.get_attribute("src"), "For you mixes in exactly one video")
        pg.screenshot(path=str(SHOTS / "3-explore.png"))
        first.locator('button[data-t="ai:models"]').click(); pg.wait_for_timeout(300)
        check(pg.locator("#read h1").inner_text() == "Models", "topic page opens")
        check(pg.locator("#read .vid").count() == 2, "topic page: at most 2 videos, one per channel")
        check("Old talk" not in pg.locator("#read").inner_text(), "videos older than 7 days stay out")
        check("youtube.com/watch?v=aaaaaaaaaaa" in pg.locator("#read .vid").first.get_attribute("href"), "video links to YouTube")
        pg.screenshot(path=str(SHOTS / "4-topic.png"))
        pg.locator('#read [data-a="follow"]').click(); pg.wait_for_timeout(300)
        check(pg.locator('#read [data-a="unfollow"]').count() == 1, "Follow turns into Following")
        pg.locator('#read [data-a="back"]').click()
        pg.locator('nav button[data-v="today"]').click(); pg.wait_for_timeout(500)
        tp = pg.locator(".neb", has=pg.locator("h1", has_text="Models"))
        check(tp.locator(".story").count() == 2 and tp.locator(".vid").count() == 2, "followed topic tab shows stories and videos")

        pg.locator('nav button[data-v="explore"]').click(); pg.wait_for_timeout(400)
        pg.locator('#shelf button[data-t="ai:builders"]').first.click(); pg.wait_for_timeout(200)
        pg.locator('#read [data-a="hide"]').click(); pg.locator('#read [data-why="topic"]').click(); pg.wait_for_timeout(300)
        check(pg.locator('#shelf button[data-t="ai:builders"]').count() == 0, "hidden topic leaves Explore")
        pg.locator('#xbar [data-sync]').click(); pg.wait_for_timeout(500)
        check("Synced" in pg.locator("#toast").inner_text(), "Sync button in Explore syncs")
        pg.locator("#find").fill("sales basics"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
        pg.locator("#cAdd").click(); pg.wait_for_timeout(500)
        check("sales basics" in pg.locator("#tabs button").all_inner_texts(), "new nebula from the template")

        # journal, then App Sync backup after the quiet period
        pg.locator('nav button[data-v="journal"]').click()
        pg.locator("#free").fill("Written on this Mac."); pg.locator("#saveFree").click()
        pg.wait_for_timeout(9500)
        snap = pg.evaluate("JSON.parse(sessionStorage.getItem('dev.sync')||'null')")
        check(bool(snap) and json.loads(snap["data"]).get("enc") == "v1", "App Sync backup is sealed before it reaches the sheet")
        check("Written on this Mac." not in snap["data"], "the sheet never sees your journal text")
        plain = pg.evaluate("async d=>{const o=JSON.parse(d),k=await crypto.subtle.importKey('raw',Uint8Array.from(atob(sessionStorage.getItem('dev.key')),c=>c.charCodeAt(0)),'AES-GCM',false,['decrypt']);return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:Uint8Array.from(atob(o.iv),c=>c.charCodeAt(0))},k,Uint8Array.from(atob(o.ct),c=>c.charCodeAt(0))))}", snap["data"])
        check("Written on this Mac." in plain and "neb.feed.today" not in plain, "with the key it opens to your data, not the briefs")

        pg.locator("#gear").click(); pg.wait_for_timeout(200)
        cnt = pg.locator("#count").inner_text()
        check(cnt.endswith("Los Angeles time"), f"times follow this Mac's zone: {cnt}")
        pg.locator('[data-pane="feedPane"]').click()
        bg = lambda: pg.evaluate("getComputedStyle(document.querySelector('.app')).backgroundColor")
        light_bg = bg()
        pg.locator('nav button[data-v="today"]').click()
        pg.locator("#themeBtn").click(); pg.wait_for_timeout(200)
        check(bg() == "rgb(27, 26, 23)" and light_bg == "rgb(250, 249, 246)", f"the icon really turns the page dark: {light_bg} -> {bg()}")
        check(pg.locator("#themeBtn .sun").is_visible() and pg.locator("#themeBtn .moon").is_hidden(), "in dark, the icon shows a sun")
        pg.locator("#themeBtn").click(); pg.wait_for_timeout(200)
        check(bg() == "rgb(250, 249, 246)", "tap again: light")
        pg.locator("#gear").click()
        pg.locator("#themeAuto").click()
        check(pg.evaluate("!document.documentElement.dataset.theme") and "Matches your Mac" in pg.locator("#themeNow").inner_text(), "Match my Mac follows the Mac again")
        if pg.locator("#syncNow").is_hidden(): pg.locator('[data-pane="feedPane"]').click()
        info = pg.locator("#feedInfo").inner_text()
        check("backed up" in info, "Connection shows the last backup")
        check("3 of 4 channels found; not found: Broken" in info, f"Connection names a YouTube channel it couldn't find: {info[-80:]}")
        pg.screenshot(path=str(SHOTS / "5-settings.png"), full_page=True)

        # another device saves newer data; nothing changed here since: Sync takes it
        other = json.loads(plain); other["data"]["neb.log"] = [{"id": 9, "at": 1797500000000, "text": "Written on the other device."}]
        SEAL = "async t=>{const k=await crypto.subtle.importKey('raw',Uint8Array.from(atob(sessionStorage.getItem('dev.key')),c=>c.charCodeAt(0)),'AES-GCM',false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode(t)));const b=u=>btoa(String.fromCharCode(...u));return JSON.stringify({enc:'v1',iv:b(iv),ct:b(ct)})}"
        sealed_other = pg.evaluate(SEAL, json.dumps(other))
        # an unsealed copy (what someone holding only the script key could write) is ignored
        pg.evaluate("d=>sessionStorage.setItem('dev.sync',JSON.stringify(d))", {"at": snap["at"] + 30000, "device": "intruder", "data": json.dumps(other)})
        pg.locator("#syncNow").click(); pg.wait_for_timeout(1500)
        pg.locator('nav button[data-v="journal"]').click(); pg.locator("#entries .past button").first.click()
        check("Written on the other device." not in pg.locator("#entries").inner_text(), "an unsealed copy can't push data into the app")
        check(json.loads(pg.evaluate("sessionStorage.getItem('dev.sync')"))["data"].startswith('{"enc":"v1"'), "it is replaced by this Mac's sealed copy")
        pg.locator("#gear").click()
        if pg.locator("#syncNow").is_hidden(): pg.locator('[data-pane="feedPane"]').click()
        pg.evaluate("d=>sessionStorage.setItem('dev.sync',JSON.stringify(d))", {"at": snap["at"] + 60000, "device": "web-other", "data": sealed_other})
        pg.locator("#syncNow").click(); pg.wait_for_timeout(2500)
        pg.locator('nav button[data-v="journal"]').click(); pg.locator("#entries .past button").first.click()
        check("Written on the other device." in pg.locator("#entries").inner_text(), "Sync brings in newer data from another device")

        # both changed: ask, don't overwrite
        pg.locator("#free").fill("Second note here."); pg.locator("#saveFree").click(); pg.wait_for_timeout(300)
        pg.evaluate("d=>sessionStorage.setItem('dev.sync',JSON.stringify(d))", {"at": snap["at"] + 9e9, "device": "web-other", "data": sealed_other})
        pg.locator("#gear").click(); pg.locator('[data-pane="feedPane"]').click(); pg.locator("#syncNow").click(); pg.wait_for_timeout(1200)
        check("Another device saved changes" in pg.locator("#toast").inner_text(), "both changed: Nebula asks instead of overwriting")
        pg.wait_for_timeout(500)
        pg.locator('nav button[data-v="journal"]').click(); pg.locator("#entries .past button").first.click()
        check("Second note here." in pg.locator("#entries").inner_text(), "this Mac's new note is still there while it asks")

        # a copy locked with another Mac's key: say so, never overwrite it
        foreign = pg.evaluate("async()=>{const k=await crypto.subtle.importKey('raw',crypto.getRandomValues(new Uint8Array(32)),'AES-GCM',false,['encrypt']),iv=crypto.getRandomValues(new Uint8Array(12)),ct=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv},k,new TextEncoder().encode('{}')));const b=u=>btoa(String.fromCharCode(...u));return JSON.stringify({enc:'v1',iv:b(iv),ct:b(ct)})}")
        pg.evaluate("d=>sessionStorage.setItem('dev.sync',JSON.stringify(d))", {"at": snap["at"] + 9e10, "device": "mac-other", "data": foreign})
        pg.locator("#free").fill("Third note."); pg.locator("#saveFree").click(); pg.wait_for_timeout(9500)
        check(json.loads(pg.evaluate("sessionStorage.getItem('dev.sync')"))["data"] == foreign, "another Mac's locked copy is never overwritten")
        pg.locator("#gear").click()
        if pg.locator("#syncNow").is_hidden(): pg.locator('[data-pane="feedPane"]').click()
        pg.locator("#syncNow").click(); pg.wait_for_timeout(1200)
        check("locked by another Mac" in pg.locator("#toast").inner_text() + pg.locator("#feedInfo").inner_text(), "a locked copy says to paste that Mac's sync key")
        pg.evaluate("sessionStorage.removeItem('dev.sync')")

        # offline: the saved copy stays
        pg.route("**/dev-feed/**", lambda r: r.abort())
        pg.reload(); pg.wait_for_timeout(1500)
        check(pg.locator('.neb[data-id="markets"] .story').count() == 3, "offline: Markets still shows the saved copy")
        check(pg.locator('.neb[data-id="markets"] .fline').is_hidden(), "offline: no alarm, the date shows how fresh it is")
        pg.unroute("**/dev-feed/**")

        # a refused key: message, saved copy kept
        pg.route("**/dev-feed/briefs.json", lambda r: r.fulfill(status=200, body='{"ok":false,"error":"denied"}', content_type="application/json"))
        pg.locator("#gear").click()
        if pg.locator("#syncNow").is_hidden(): pg.locator('[data-pane="feedPane"]').click()
        pg.locator("#syncNow").click(); pg.wait_for_timeout(800)
        check("refused the key" in pg.locator("#toast").inner_text(), "a refused key says so")
        pg.locator('nav button[data-v="today"]').click(); pg.wait_for_timeout(300)
        check(pg.locator('.neb[data-id="markets"] .story').count() == 3, "a refused key keeps the saved copy")
        check("refused the key" in pg.locator('.neb[data-id="markets"] .fline').inner_text(), "a refused key shows a line under the date")
        pg.unroute("**/dev-feed/briefs.json")

        # clear and re-download
        pg.locator("#gear").click()
        if pg.locator("#fresh").is_hidden(): pg.locator('[data-pane="feedPane"]').click()
        pg.locator("#fresh").click(); pg.wait_for_timeout(1500)
        check(pg.evaluate("!!localStorage.getItem('neb.feed.today')") and "Synced" in pg.locator("#toast").inner_text(), "Clear and re-download fetches fresh")

        # import a web-version export
        pg.locator('[data-pane="dataPane"]').click()
        web = {"app": "nebula", "v": 1, "at": "2026-12-18T00:00:00Z", "data": {
            "neb.list": [{"id": "spirit", "plan": "spirit", "name": "Spiritual", "type": "Spiritual", "center": "Romans 8", "days": 30, "day": 9, "time": "05:00"},
                         {"id": "markets", "plan": "markets", "name": "Markets", "type": "Topic", "center": "", "days": 0, "time": "09:45"},
                         {"id": "ai", "plan": "ai", "name": "AI", "type": "Topic", "center": "", "days": 0, "time": "22:45"}],
            "neb.log": [{"id": 5, "at": 1765000000000, "text": "From the web version."}, {"id": -1, "at": 1765000000000, "text": "seed", "sample": 1}]}}
        pg.locator("#impText").fill(json.dumps(web)); pg.locator("#impPaste").click(); pg.wait_for_timeout(2500)
        check(pg.locator('.neb[data-id="markets"] table').count() == 1, "imported web Markets becomes the live brief")
        check("Day 9 of 30" in pg.locator('.neb[data-id="spirit"] select').inner_text(), "imported Romans progress kept")
        check(pg.evaluate("!!localStorage.getItem('neb.backup.beforeImport')"), "a backup is kept before import")

        # a Mac in dark mode: dark by default, the icon flips it to light
        ctx3 = b.new_context(viewport={"width": 460, "height": 860}, color_scheme="dark"); pg3 = ctx3.new_page()
        pg3.goto(URL); pg3.wait_for_timeout(1000)
        bg3 = lambda: pg3.evaluate("getComputedStyle(document.querySelector('.app')).backgroundColor")
        check(bg3() == "rgb(27, 26, 23)", "dark Mac: dark by default")
        pg3.locator("#themeBtn").click(); pg3.wait_for_timeout(200)
        check(bg3() == "rgb(250, 249, 246)", "dark Mac: the icon switches to light")
        pg3.screenshot(path=str(SHOTS / "7-theme.png"), clip={"x": 0, "y": 0, "width": 460, "height": 140})
        ctx3.close()

        # never connected
        ctx2 = b.new_context(viewport={"width": 460, "height": 860}); pg2 = ctx2.new_page()
        pg2.route("**/dev-feed/**", lambda r: r.fulfill(status=404, body=""))
        pg2.goto(URL); pg2.wait_for_timeout(1200)
        check("Connect the sheet" in pg2.locator('.neb[data-id="markets"]').inner_text(), "not connected: says where to connect")
        pg2.locator('nav button[data-v="explore"]').click(); pg2.wait_for_timeout(300)
        check("fills in from your briefs" in pg2.locator("#shelf").inner_text(), "not connected: Explore explains itself")
        pg2.screenshot(path=str(SHOTS / "6-empty.png"))

        check(not errors, f"no page errors: {errors[:3]}")
        b.close()
finally:
    srv.shutdown()
    shutil.rmtree(DEV, ignore_errors=True)
    CHANNELS.write_text(real_channels)
print(f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
