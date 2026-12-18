"""Click-through QA of the Nebula app page in a real browser (Chromium).

Serves nebula-desktop/src with a sample feed and checks every main flow:
live briefs, votes, Explore follow/hide, offline fallback, maker, journal,
import from the web version. Saves screenshots to tests/shots.

    pip install playwright && playwright install chromium
    python tests/qa_app.py
"""
import functools, http.server, json, shutil, sys, threading
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
SHOTS = ROOT / "tests" / "shots"; SHOTS.mkdir(parents=True, exist_ok=True)
# the sample feed (made by nebula-engine from saved briefs) stands in for the live one
DEV = SRC / "dev-feed"
shutil.rmtree(DEV, ignore_errors=True); shutil.copytree(ROOT / "tests" / "fixtures" / "feed", DEV)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(SRC))
class Quiet(H.func):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8765), functools.partial(Quiet, directory=str(SRC)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://127.0.0.1:8765/index.html"

fails = []
def check(cond, what):
    print(("PASS " if cond else "FAIL ") + what)
    if not cond: fails.append(what)

with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 460, "height": 860}, timezone_id="America/Los_Angeles", permissions=["clipboard-read", "clipboard-write"])
    pg = ctx.new_page()
    errors = []
    pg.on("pageerror", lambda e: errors.append(str(e)))
    # aborted requests in the offline tests are expected; anything else is a bug
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    pg.goto(URL); pg.wait_for_timeout(1200)

    tabs = pg.locator("#tabs button").all_inner_texts()
    check(tabs == ["Spiritual", "Markets", "AI"], f"tabs in refresh-time order: {tabs}")
    m = pg.locator('.neb[data-id="markets"]')
    check("VOO" in m.locator("table").inner_text(), "Markets shows the fund table from the feed")
    check(m.locator(".story").count() == 3, "Markets shows 3 live stories")
    check("Not financial advice" in m.inner_text(), "Markets keeps the disclaimer")
    check("Updated" in m.locator(".fline").inner_text(), "feed line says Updated")
    a = pg.locator('.neb[data-id="ai"]')
    labels = a.locator(".label").all_inner_texts()
    check(labels[:1] == ["MODELS"] or labels[:1] == ["Models"], f"AI sections labelled: {labels}")
    s = pg.locator('.neb[data-id="spirit"]')
    check("Meditation" in s.inner_text() and "Romans" in s.inner_text(), "Spiritual Romans 8 plan loads from the bundled file")
    for bad in ("Maya", "Theo", "Ines", "Pass on", "Sample"):
        check(bad not in pg.content(), f"no demo content: {bad}")

    pg.locator("#tabs button", has_text="Markets").click(); pg.wait_for_timeout(500)
    pg.screenshot(path=str(SHOTS / "1-markets.png"))
    up = m.locator('.vote button[data-vote="1"]').first
    up.click()
    check(up.get_attribute("aria-pressed") == "true", "vote up marks the button")
    votes = pg.evaluate("JSON.parse(localStorage.getItem('neb.votes'))")
    check(len(votes) == 1 and list(votes.values())[0]["topic"] == "markets:stories", "vote saved with its topic")
    up.click()
    check(up.get_attribute("aria-pressed") == "false", "second click clears the vote")
    up.click()

    pg.locator("#tabs button", has_text="AI").click(); pg.wait_for_timeout(500)
    pg.screenshot(path=str(SHOTS / "2-ai.png"))

    # Explore
    pg.locator('nav button[data-v="explore"]').click(); pg.wait_for_timeout(600)
    xt = pg.locator("#xtabs button").all_inner_texts()
    check(xt == ["For you", "Work", "Money"], f"Explore sections from real topics: {xt}")
    lead = pg.locator("#shelf .page").first.locator("button[data-t]").first
    check(lead.get_attribute("data-t") == "markets:stories", "voted-up topic ranks first in For you")
    pg.screenshot(path=str(SHOTS / "3-explore.png"))
    pg.locator('#shelf .page').first.locator('button[data-t="ai:models"]').click(); pg.wait_for_timeout(300)
    check(pg.locator("#read h1").inner_text() == "Models", "topic page opens")
    pg.screenshot(path=str(SHOTS / "4-topic.png"))
    pg.locator('#read [data-a="follow"]').click(); pg.wait_for_timeout(300)
    check(pg.locator('#read [data-a="unfollow"]').count() == 1, "Follow turns into Following")
    pg.locator('#read [data-a="back"]').click()
    pg.locator('nav button[data-v="today"]').click(); pg.wait_for_timeout(500)
    tabs = pg.locator("#tabs button").all_inner_texts()
    check("Models" in tabs, f"followed topic is a tab: {tabs}")
    tp = pg.locator(".neb", has=pg.locator("h1", has_text="Models"))
    check(tp.locator(".story").count() == 2, "topic tab shows its stories")

    pg.locator('nav button[data-v="explore"]').click(); pg.wait_for_timeout(400)
    pg.locator('#shelf button[data-t="ai:tools_repos"]').first.click(); pg.wait_for_timeout(200)
    pg.locator('#read [data-a="hide"]').click(); pg.locator('#read [data-why="topic"]').click(); pg.wait_for_timeout(300)
    check(pg.locator('#shelf button[data-t="ai:tools_repos"]').count() == 0, "hidden topic leaves Explore")
    pg.locator("#find").click(); pg.wait_for_timeout(200)
    check(pg.locator('#shelf [data-unhide="ai:tools_repos"]').count() == 1, "hidden topic can be shown again")
    pg.locator("#find").fill("sales basics"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
    check(not pg.locator("#maker").is_hidden() and "sales basics" in pg.locator("#card").inner_text(), "search Enter opens the maker with a draft")
    pg.locator("#cAdd").click(); pg.wait_for_timeout(500)
    tabs = pg.locator("#tabs button").all_inner_texts()
    check("sales basics" in tabs, f"new nebula added: {tabs}")

    # journal
    pg.locator('nav button[data-v="journal"]').click()
    pg.locator("#free").fill("Testing the journal."); pg.locator("#saveFree").click(); pg.wait_for_timeout(200)
    check("Testing the journal." in pg.locator("#entries").inner_text(), "journal saves")

    # settings
    pg.locator("#gear").click(); pg.wait_for_timeout(200)
    cnt = pg.locator("#count").inner_text()
    check(cnt.endswith("Los Angeles time") and "Hong Kong" not in cnt, f"count uses this computer's zone: {cnt}")
    pg.locator('[data-pane="feedPane"]').click()
    pg.screenshot(path=str(SHOTS / "5-settings.png"), full_page=True)

    # offline: block the feed, reload, expect the saved copy
    pg.route("**/dev-feed/**", lambda r: r.abort())
    pg.reload(); pg.wait_for_timeout(1200)
    line = pg.locator('.neb[data-id="markets"] .fline').inner_text()
    check(pg.locator('.neb[data-id="markets"] .story').count() == 3, "offline: Markets still shows the saved copy")
    check(line.startswith("Updated") or "saved copy" in line, f"offline feed line: {line}")
    pg.unroute("**/dev-feed/**")

    # export (browser: clipboard) then import a web-version backup
    pg.locator("#gear").click(); pg.locator('[data-pane="dataPane"]').click(); pg.locator("#exp").click(); pg.wait_for_timeout(300)
    exported = json.loads(pg.evaluate("navigator.clipboard.readText()"))
    check(exported["app"] == "nebula" and "neb.list" in exported["data"] and not any(k.startswith("neb.feed.") for k in exported["data"]), "export holds nebulas, not the feed cache")
    web = {"app": "nebula", "v": 1, "at": "2026-12-18T00:00:00Z", "data": {
        "neb.list": [{"id": "spirit", "plan": "spirit", "name": "Spiritual", "type": "Spiritual", "center": "Romans 8", "days": 30, "day": 9, "time": "05:00"},
                     {"id": "markets", "plan": "markets", "name": "Markets", "type": "Topic", "center": "", "days": 0, "time": "09:45"},
                     {"id": "ai", "plan": "ai", "name": "AI", "type": "Topic", "center": "", "days": 0, "time": "22:45"}],
        "neb.log": [{"id": 5, "at": 1765000000000, "text": "From the web version."}, {"id": -1, "at": 1765000000000, "text": "seed", "sample": 1}]}}
    pg.locator("#impText").fill(json.dumps(web)); pg.locator("#impPaste").click(); pg.wait_for_timeout(2000)
    m = pg.locator('.neb[data-id="markets"]')
    check(m.locator("table").count() == 1, "imported web Markets becomes the live brief")
    check("Day 9 of 30" in pg.locator('.neb[data-id="spirit"] select').inner_text(), "imported Romans progress kept (Day 9)")
    pg.locator('nav button[data-v="journal"]').click()
    j = pg.locator("#entries").inner_text()
    pg.locator("#entries .past button").first.click()
    j = pg.locator("#entries").inner_text()
    check("From the web version." in j and "seed" not in j, "imported journal kept, sample entries dropped")
    check(pg.evaluate("!!localStorage.getItem('neb.backup.beforeImport')"), "a backup is kept before import")

    # empty state: no feed at all
    ctx2 = b.new_context(viewport={"width": 460, "height": 860}); pg2 = ctx2.new_page()
    pg2.route("**/dev-feed/**", lambda r: r.fulfill(status=404, body=""))
    pg2.goto(URL); pg2.wait_for_timeout(1000)
    check("appears here once" in pg2.locator('.neb[data-id="markets"]').inner_text(), "no feed yet: friendly waiting text")
    pg2.locator('nav button[data-v="explore"]').click(); pg2.wait_for_timeout(300)
    check("fills in from your briefs" in pg2.locator("#shelf").inner_text(), "no feed yet: Explore explains itself")
    pg2.screenshot(path=str(SHOTS / "6-empty.png"))

    # bad feed shape is refused, saved copy kept
    pg.route("**/dev-feed/today.json", lambda r: r.fulfill(status=200, body='{"v":2}', content_type="application/json"))
    pg.evaluate("localStorage.setItem('neb.feed.state', JSON.stringify({at:0,ok:false,err:''}))")
    pg.reload(); pg.wait_for_timeout(1200)
    check(pg.locator('.neb[data-id="markets"] .story').count() == 3, "a wrong-shaped feed is ignored, saved copy stays")

    check(not errors, f"no page errors: {errors[:3]}")
    b.close()
srv.shutdown()
shutil.rmtree(DEV, ignore_errors=True)
print(f"\n{len(fails)} failed"); sys.exit(1 if fails else 0)
