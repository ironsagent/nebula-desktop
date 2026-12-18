"""Build the "Nebula Desktop" update email for one version from CHANGELOG.md.

Same look as the Nebula briefs: date line, serif title, labelled sections,
plain sentences. No AI involved: same changelog, same email.

    python3 scripts/release_email.py 0.1.3 --out DIR   -> DIR/subject.txt, DIR/email.html, DIR/email.txt
"""
import argparse, html, re, sys
from datetime import date
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
REPO = "https://github.com/ironsagent/nebula-desktop"
KINDS = {"Patch": "a small update: fixes and polish, nothing you need to relearn",
         "Minor": "new features; everything you have keeps working",
         "Major": "a big change; read this one"}
SECTIONS = ["New", "Changed", "Removed", "Fixed"]

WRAP_OPEN = ('<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse"><tr><td style="padding:24px 0">'
             '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;margin:0 auto;border-collapse:collapse"><tr>'
             '<td style="padding:0 24px;color:#1a1a1a;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif">')
WRAP_CLOSE = "</td></tr></table></td></tr></table>"
DATE_LINE = '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#8a8a8a">'
TITLE = '<div style="font-family:Georgia,serif;font-size:26px;margin:6px 0 6px">'
LEDE = '<div style="font-size:15px;line-height:1.6;color:#444;margin:0 0 6px">'
SECTION = '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#8a8a8a;margin-top:28px">'
HEADLINE = '<div style="font-family:Georgia,serif;font-size:20px;line-height:1.3;margin:16px 0 6px">'
PARAGRAPH = '<div style="font-size:15px;line-height:1.6;color:#444">'
EXAMPLE = '<div style="font-size:14px;line-height:1.5;color:#444;margin-top:6px"><span style="color:#8a8a8a">Example:</span> '
DIVIDER = '<div style="border-top:1px solid #e5e3de;margin-top:14px"></div>'
SMALL = '<div style="font-size:13px;color:#8a8a8a;margin-top:28px;line-height:1.5">'
LINK = '<a href="{url}" style="color:#1a1a1a;text-decoration:underline">{label}</a>'


class ChangelogError(ValueError):
    pass


def entry(version: str, text: str) -> dict:
    m = re.search(rf"^## {re.escape(version)} · (Patch|Minor|Major) · (.+)$", text, re.M)
    if not m:
        raise ChangelogError(f"no '## {version} · Patch|Minor|Major · title' line in CHANGELOG.md")
    body = text[m.end():]
    nxt = re.search(r"^## ", body, re.M)
    body = body[: nxt.start()] if nxt else body
    lede = next((ln.strip() for ln in body.splitlines() if ln.strip() and not ln.startswith(("#", "-"))), "")
    sections = {}
    for name, chunk in re.findall(r"^### (\w+)\n(.*?)(?=^### |\Z)", body, re.M | re.S):
        if name not in SECTIONS:
            raise ChangelogError(f"unknown section '{name}' (use {', '.join(SECTIONS)})")
        items = []
        for line in re.findall(r"^- (.+)$", chunk, re.M):
            im = re.match(r"\*\*(.+?)\*\*\s*(.*?)(?:\s*Example:\s*(.+))?$", line)
            if not im:
                raise ChangelogError(f"item needs a **bold title**: {line[:60]}")
            items.append({"title": im[1].rstrip("."), "text": im[2].strip(), "example": (im[3] or "").strip()})
        if items:
            sections[name] = items
    if not sections:
        raise ChangelogError(f"{version} has no items")
    return {"version": version, "kind": m[1], "title": m[2].strip(), "lede": lede, "sections": sections}


def build(e: dict, today: date) -> tuple[str, str, str]:
    esc = lambda s: html.escape(s, quote=True)
    day = f"{today:%A}, {today:%B} {today.day}"
    subject = f"Nebula Desktop · {e['version']} · {e['title']}"
    url = f"{REPO}/releases/tag/v{e['version']}"
    h = [WRAP_OPEN, f"{DATE_LINE}{esc(day)} · {e['kind']} update</div>",
         f"{TITLE}Nebula Desktop {esc(e['version'])}</div>", f"{LEDE}{esc(e['lede'])}</div>"]
    t = [f"NEBULA DESKTOP {e['version']}", f"{day} · {e['kind']} update", "", e["lede"], ""]
    for name in SECTIONS:
        items = e["sections"].get(name)
        if not items:
            continue
        h.append(f"{SECTION}{name}</div>")
        t.append(name.upper())
        for i, it in enumerate(items):
            if i:
                h.append(DIVIDER)
            h.append(f"{HEADLINE}{esc(it['title'])}</div>")
            if it["text"]:
                h.append(f"{PARAGRAPH}{esc(it['text'])}</div>")
            if it["example"]:
                h.append(f"{EXAMPLE}{esc(it['example'])}</div>")
            t += [it["title"], it["text"]] + ([f"Example: {it['example']}"] if it["example"] else []) + [""]
    h.append(f"{SMALL}Nebula installs this itself the next time you open it (\u201cNebula {esc(e['version'])} is ready \u00b7 Restart\u201d). "
             f"A {e['kind'].lower()} update is {KINDS[e['kind']]}.<br>"
             f"{LINK.format(url=esc(url), label='Release page')} \u00b7 "
             f"{LINK.format(url=esc(REPO + '/blob/main/CHANGELOG.md'), label='All changes')}</div>")
    h.append(WRAP_CLOSE)
    t += [f"Nebula installs this itself the next time you open it. A {e['kind'].lower()} update is {KINDS[e['kind']]}.", f"Release page: {url}"]
    return subject, "".join(h), "\n".join(t)


def main(argv=None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("version")
    p.add_argument("--out", type=Path, required=True)
    a = p.parse_args(argv)
    try:
        e = entry(a.version, (ROOT / "CHANGELOG.md").read_text(encoding="utf-8"))
    except ChangelogError as err:
        print(f"NOT BUILT: {err}")
        return 1
    subject, body, text = build(e, date.today())
    a.out.mkdir(parents=True, exist_ok=True)
    (a.out / "subject.txt").write_text(subject, encoding="utf-8")
    (a.out / "email.html").write_text(body, encoding="utf-8")
    (a.out / "email.txt").write_text(text, encoding="utf-8")
    print(subject)
    return 0


if __name__ == "__main__":
    sys.exit(main())
