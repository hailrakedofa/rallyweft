"""Exercise the shipped offline HTML. Optional: AXE_PATH=/path/to/axe.min.js."""
import csv
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
ENTRY = ROOT / "dist" / "Rallyweft.html"
EXAMPLE = ROOT / "examples" / "saturday-club.rallyweft.json"
WIDTHS = [320, 345, 360, 375, 390, 412, 480, 560, 600, 660, 661, 720, 768, 800, 801, 820, 980, 981, 1024, 1280, 1440, 1600]
DEMO = json.loads(EXAMPLE.read_bytes())
checks = 0
scans = []
requests = []
errors = []
pdf_records = []
axe = Path(os.environ["AXE_PATH"]).read_text() if "AXE_PATH" in os.environ else None


def check(value, label):
    global checks
    assert value, label
    checks += 1


def value(page, key):
    return page.locator("#" + key).inner_text()


def upload(page, data):
    page.locator("#file").set_input_files({"name": "setup.rallyweft.json", "mimeType": "application/json", "buffer": data})
    page.wait_for_function("document.getElementById('file').value === ''")


def audit(page, label):
    if not axe:
        return
    if not page.evaluate("() => Boolean(window.axe)"):
        page.evaluate(axe)
    violations = page.evaluate("""async () => (await axe.run(document, {
      runOnly: {type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}
    })).violations.map(v=>[v.id,v.nodes.map(n=>n.target)])""")
    check(not violations, label + " accessibility: " + str(violations))
    scans.append(label)


def get_download(page, control):
    with page.expect_download() as ev:
        page.locator("#" + control).click()
    d = ev.value
    check(d.failure() is None, control + " download completed")
    return d.suggested_filename, Path(d.path()).read_bytes()


def csv_records(blob):
    check(blob.startswith(b"\xef\xbb\xbf"), "Excel-readable UTF-8 BOM")
    return list(csv.DictReader(io.StringIO(blob.decode("utf-8-sig"))))


def visible_focus(p, selector):
    return p.evaluate("(selector) => document.activeElement===document.querySelector(selector)", selector)


def a4(page, name, expected):
    if not shutil.which("pdftotext"):
        raise RuntimeError("Install Poppler pdftotext for PDF content validation.")
    pdf = page.pdf(format="A4", print_background=False)
    check(pdf.startswith(b"%PDF-"), name + " real print PDF")
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / "out.pdf"
        path.write_bytes(pdf)
        contents = subprocess.run(["pdftotext", "-layout", str(path), "-"], check=True, capture_output=True).stdout.decode()
    for needle in expected:
        check(needle in contents, name + " print contains: " + needle)
    check("Pairing atlas" not in contents and "Build schedule" not in contents and "ROUND ROBIN" not in contents,
          name + " prints a court sheet, not the setup screen")
    pdf_records.append((name, len(pdf)))
    return contents


def main():
    args = {"headless": True, "args": ["--disable-dev-shm-usage", "--disable-gpu"]}
    if os.environ.get("CHROMIUM_BIN"):
        args["executable_path"] = os.environ["CHROMIUM_BIN"]
    with sync_playwright() as runner:
        browser = runner.chromium.launch(**args)
        print("Offline browser:", browser.version)
        context = browser.new_context(offline=True, accept_downloads=True, viewport={"width": 1440, "height": 960}, reduced_motion="reduce")
        context.on("request", lambda r: requests.append(r.url) if r.url.startswith(("http://", "https://", "ws://", "wss://")) else None)
        page = context.new_page()
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(ENTRY.as_uri())
        check(page.title() == "Saturday court club · Rallyweft", "open downloaded single HTML via file://")
        for key, expected in {"s-pool":"8 teams", "s-matches":"28", "s-waves":"10", "s-end":"11:27"}.items():
            check(value(page,key) == expected, "demo " + key)
        check("1 h sooner" in value(page,"compare-note"), "physical finish saving")
        check(page.locator("#matrix button").count() == 28, "one tile per pair")
        check(page.locator("#run-table tbody tr").count() == 10, "ten wave rows")
        check(page.locator("#print-table tbody tr").count() == 28, "28 printable match rows")
        check(page.locator("#matrix [tabindex='0']").count() == 1, "only one tab stop in atlas")
        check(page.locator("#run-table td[data-match]").count() == 28, "one slot per displayed game")
        audit(page,"desktop demo")

        selected = page.locator("#matrix [data-pair='0:1']")
        selected.focus()
        page.keyboard.press("End")
        check(visible_focus(page,"[data-pair='0:7']"), "End moves to last opponent")
        page.keyboard.press("ArrowDown")
        page.keyboard.press("ArrowLeft")
        check(visible_focus(page,"[data-pair='1:6']"), "down/left roving navigation")
        page.keyboard.press("Home")
        check(visible_focus(page,"[data-pair='1:2']"), "Home first opponent")
        page.keyboard.press("Enter")
        check("Foxglove" in value(page,"spot") and "Mariner" in value(page,"spot"), "keyboard chooses pair")
        check(page.locator("#matrix [aria-pressed='true']").count() == 1, "one selection")
        page.locator("#find-wave").click()
        check(visible_focus(page,"#run-table tr.hilite"), "selection transfers focus to wave")
        check(page.locator("#run-table tr.hilite td.sel").get_attribute("data-match") == "1:2", "correct pair, court and row highlighted")
        page.locator("#matrix [data-pair='4:7']").click()
        check("Kestrel" in value(page,"spot") and "Juniper" in value(page,"spot"), "pointer matches keyboard outcome")

        filename, blob = get_download(page,"csv")
        check(filename == "saturday-court-club-courts.csv", "full schedule CSV filename")
        check(blob == (ROOT/"examples/saturday-club-courts.csv").read_bytes(), "real download matches checked-in example bytes")
        full_rows = csv_records(blob)
        check(len(full_rows) == 28 and len(set(tuple(sorted([r["Team A"],r["Team B"]])) for r in full_rows)) == 28, "independent CSV count and unique pairs")
        full_pdf=a4(page,"full",["Saturday court club","28 matches","Northline","Juniper","11:27"])
        for ix in (0,3,7):
            name = DEMO["teams"][ix]
            page.locator("#filter").select_option(str(ix))
            check(value(page,"sheet-meta") == "7 matches for " + name, "team sheet: " + name)
            check(page.locator("#run-table tbody tr").count() == 7, "one match with each opponent: " + name)
            check("First game" in value(page,"run-table"), "team sheet wait column: " + name)
            filename, data = get_download(page,"csv")
            check(name.lower() in filename, "personal CSV filename: " + name)
            rows = csv_records(data)
            check(rows == [r for r in full_rows if name in (r["Team A"],r["Team B"])], "filtered export mirrors actual rows: " + name)
        check("Print team sheet" == value(page,"print"), "print action explicitly scoped")
        team_pdf=a4(page,"team",["Saturday court club","Juniper","7 matches"])
        check(full_pdf!=team_pdf and "28 matches" not in team_pdf, "filtered PDF excludes full event output")
        page.evaluate("() => { window.calledPrint=0; window.print=()=>{window.calledPrint++}; }")
        page.locator("#print").click()
        check(page.evaluate("window.calledPrint") == 1, "Print button calls print")
        audit(page,"filtered sheet")
        filename, saved = get_download(page,"save")
        check(filename.endswith(".rallyweft.json") and json.loads(saved) == DEMO, "versioned demo setup round trip")
        check(not page.locator("#stale").is_visible(), "filtering does not dirty inputs")
        page.locator("#mode").select_option("rounds")
        check(page.locator("#stale").is_visible(), "pending changes message")
        for f in ("csv","save","print"):
            check(page.locator("#"+f).is_disabled(), "pending prevents " + f)
        page.locator(".apply").click()
        check(value(page,"s-waves") == "14" and value(page,"s-end") == "12:27", "full-round rescheduling and finish")
        check(page.locator("#filter").input_value() == "", "new schedule clears old filter")
        check(not page.locator("#stale").is_visible(), "completed generation clears dirty flag")
        page.locator("#teams").fill("Blue\nblue")
        page.locator(".apply").click()
        check(visible_focus(page,"#teams") and page.locator("#teams").get_attribute("aria-invalid") == "true", "duplicate teams focused and announced")
        check("Duplicate team" in value(page,"field-error"), "specific duplicate error")
        check(value(page,"s-waves") == "14", "invalid input keeps last known good result")
        audit(page,"invalid form")
        page.locator("#teams").fill("Sundials\nSalt\nAsh")
        page.locator("#courts").fill("0")
        page.locator(".apply").click()
        check(visible_focus(page,"#courts") and "1 to 12" in value(page,"field-error"), "court capacity bounded")
        page.locator("#courts").fill("2")
        page.locator(".apply").click()
        check(value(page,"s-matches") == "3" and page.locator("#matrix button").count()==3, "odd roster rebuilt")
        page.once("dialog",lambda d:d.dismiss())
        page.locator("#demo").click()
        check(value(page,"s-pool")=="3 teams","can cancel demo replacement")
        page.once("dialog",lambda d:d.accept())
        page.locator("#demo").click()
        check(page.locator("#teams").input_value().splitlines() == DEMO["teams"], "restore demo after confirmation")

        custom = dict(DEMO,title="Midnight quarters",teams=['=A', '<mark>Lake</mark>', 'Mérida, "B"', 'Juniper'],
                      start="23:55",date="2027-12-31",courts=1,minutes=12,change=3)
        upload(page,json.dumps(custom).encode())
        page.wait_for_function("document.title.startsWith('Midnight quarters')")
        check(value(page,"s-end")=="01:22" and "2028-01-01" in value(page,"s-span"), "cross-year midnight finish")
        check(page.locator("#matrix mark").count()==0 and "<mark>Lake</mark>" in value(page,"matrix"), "names render literally, not as markup")
        _, data=get_download(page,"csv")
        rows=csv_records(data)
        check(rows[0]["Start date"]=="2027-12-31" and rows[-1]["End date"]=="2028-01-01", "actual CSV rollover dates")
        all_names = {r[k] for r in rows for k in ["Team A","Team B"]}
        check(all_names=={"'=A","<mark>Lake</mark>",'Mérida, "B"',"Juniper"}, "names with accents, quotes, formulas and markup survive safe CSV export")
        _, data=get_download(page,"save")
        check(json.loads(data)==custom, "custom setup JSON preserves literal names")
        for raw,msg in ((b"{","not valid JSON"),(b"{}","Rallyweft v1"),(b" "*32769,"too large")):
            upload(page,raw)
            page.wait_for_function("(msg)=>document.getElementById('error').textContent.includes(msg)",arg=msg)
            check(visible_focus(page,"#error"), "unreadable upload gives focus: " + msg)
            check(value(page,"event-title")==custom["title"], "invalid file never replaces draft: " + msg)
        page.once("dialog",lambda d:d.dismiss())
        upload(page,saved)
        check(value(page,"event-title")==custom["title"], "cancel import keeps existing data")
        page.once("dialog",lambda d:d.accept())
        upload(page,saved)
        page.wait_for_function("document.title.startsWith('Saturday')")
        check(not page.locator("#error").is_visible(), "valid import clears previous error")
        max_plan = dict(DEMO,title="Fieldhouse / 24 teams",teams=[f"Team {i+1:02} with a moderately long name" for i in range(24)],courts=12)
        upload(page,json.dumps(max_plan).encode())
        page.wait_for_function("document.title.startsWith('Fieldhouse')")
        check(page.locator("#matrix button").count()==276, "full supported pool has 276 unique tiles")
        check(page.locator("#run-table thead th").count()==13, "full supported court sheet has 12 courts")
        for w in WIDTHS:
            page.set_viewport_size({"width":w,"height":850})
            check(page.evaluate("document.documentElement.scrollWidth<=innerWidth"), "no page overflow with 24 teams, width " + str(w))
        page.set_viewport_size({"width":390,"height":844})
        check(page.locator(".matrix-scroll").evaluate("e=>e.scrollWidth>e.clientWidth"), "oversize matrix scrolls inside region")
        check(page.locator("#sheet-scroll").evaluate("e=>e.scrollWidth>e.clientWidth"), "oversize schedule scrolls inside its region")
        page.locator("#matrix [data-pair='22:23']").click()
        check("Team 23" in value(page,"spot") and "Team 24" in value(page,"spot"), "remote corner of large matrix selectable")
        audit(page,"maximum roster on phone")
        page.once("dialog",lambda d:d.accept());page.locator("#demo").click()
        for w in WIDTHS:
            page.set_viewport_size({"width":w,"height":850})
            check(page.evaluate("document.documentElement.scrollWidth<=innerWidth"), "no page overflow, demo, width " + str(w))
        for w in (320,390):
            page.set_viewport_size({"width":w,"height":844})
            page.locator(".mobile-jumps a[href='#setup-head']").click()
            check(visible_focus(page,"#setup-head"),"shortcut to editable form, width "+str(w))
            page.locator(".mobile-jumps a[href='#sheet']").click()
            check(visible_focus(page,"#sheet"),"shortcut to output, width "+str(w))
            audit(page,"mobile demo "+str(w))
        page.locator("details.method summary").click()
        check("not always the shortest" in page.locator("details.method").inner_text(), "method explains heuristic and exception")
        check(not requests, "zero HTTP(S) or WebSocket requests")
        check(not errors, "zero uncaught application errors: " + str(errors))
        context.close();browser.close()
    print(f"{checks} browser checks; {len(WIDTHS)} viewport widths with two rosters; {len(scans)} automated WCAG scans: {', '.join(scans) or 'not requested'}.")
    print("Real print PDFs inspected:", pdf_records)
    print("Outgoing HTTP(S)/WS requests:",len(requests),"; uncaught page errors:",len(errors))


if __name__ == "__main__":
    main()
