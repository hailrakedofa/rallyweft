# Rallyweft verification

This report covers the checked-in HTML, not just the scheduling helpers.

## Solver and build

The 12 Node.js tests check the two scheduling modes over **all 552 supported combinations** of 2–24 teams, 1–12 courts, and both modes. They verify that every pair meets once, team and court assignments never overlap within a wave, each team plays *n − 1* times, wave timings are consistent, all court IDs are valid, compact does not run longer than full rounds, and no changeover is added after the final match. The full-round case also checks a group never mixes circle-method rounds.

Additional cases include 160 varied duration/venue-clock configurations, leap day and year rollovers, excessive courts, one court, two teams, deterministic results and immutable inputs. Cases for invalid fields, unusual names, duplicate-name normalization, typed spreadsheet-safe CSV, filtered sheets, fixture parity and byte-for-byte source-to-build parity are covered.

## Browser and output

The browser suite opens **the actual downloaded-form HTML from a file URL**, in an offline Playwright Chromium context. With the optional accessibility runner enabled, **155 checks passed**. Inputs are synthetic. The harness observed **0 outgoing HTTP(S)/WebSocket requests and 0 uncaught page errors**.

- All **22 viewport widths** (320–1600 CSS pixels) were checked twice: with the eight-team demo and a 24-team, 12-court roster. Large tables scroll inside their regions; the page itself did not overflow.
- Checked keyboard, pointer, selections, selected-wave focus, opponent labels, changing scheduling styles, team filtering, waits, pending edits disabling exports, duplicate and invalid settings, canceling replacements, and valid/invalid/oversized file imports.
- The CSV downloaded from the real interface matched the versioned example byte-for-byte; independent Python CSV parsing checked team filters, escaped quotes, commas, accented names, literal markup and formula-like names.
- The real browser renderer produced **two A4 PDFs**. Extracted text confirmed the organizer’s 28-match heading and 11:27 finish, the selected team's seven-match heading, and omission of the editor and pairing atlas. The Print button and team/full output switch were checked separately.
- **Six axe-core scans** for WCAG 2.0/2.1 A and AA tags found no violations in the scanned states: desktop demo, filtered sheet, invalid input, maximum roster on a phone-width viewport, and demo at 320 and 390 pixels. This is automated coverage, not accessibility certification.
- The preview and phone images are real application screenshots generated offline. After inspecting them, mobile links to the setup, atlas and sheet were added; the wide-table row labels were kept in view, and invalid-field feedback was moved next to the form.

## Reproduce

The application itself has no runtime dependencies. For the optional UI suite, install Python, the Playwright Python package and its Chromium browser, and Poppler's pdftotext. A local axe-core script is optional; omit AXE_PATH for the other functional checks. Set CHROMIUM_BIN only to use an existing compatible Chromium binary.

```sh
node scripts/build.cjs
node --test test/core.test.cjs
python test/browser.py
# Include automated accessibility checks:
AXE_PATH=/path/to/axe.min.js python test/browser.py
```

For the committed screenshots, install Pillow as a development dependency, then run <code>python scripts/screenshots.py</code>. The verified stack was Node.js 24.24.0, Playwright 1.62.0, Chromium 158.0.8127.0, axe-core 4.14.1, and Poppler PDF text extraction on Linux.

## Not claimed

No physical printer, actual handset, Safari, Firefox, native screen reader or competitive tournament was tested. Browser and printer settings can affect pagination. The compact heuristic offers no general global-optimality, minimum-rest or equal-court-use guarantee. Times do not model daylight-saving transitions. No hosting, accounts or external integrations are required or tested.
