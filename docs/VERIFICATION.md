# Release verification: Blockstave 1.0.0

The distributed **Blockstave.html** was opened directly from disk in an offline Chromium browser context. No RPC endpoint or chain account was involved. All sample data is synthetic.

| Area | Result |
| --- | --- |
| Core correctness | 9 Node tests, including 2,400 seeded manifests compared with a separate, block-by-block reference. Missing sets, duplicate counts, coverage depths and reconstructed jobs agree. |
| Distribution | 3 additional Node tests for byte-reproducible HTML, self-containment, actual README assets and exact JSON/CSV example bytes. |
| End to end | 175 browser checks in Chromium 158.0.8127.0, Python Playwright 1.62.0. No external requests or page errors were recorded. |
| Responsive layout | 22 viewport widths from 320 to 1,920 pixels for both demo and extreme numeric input. A separate 390 × 844 touch context exercised filters, interval selection, pagination and submission. |
| Accessibility | Tab, Enter, Space, skip link, selection, focus handoffs and invalid-field focus tested. axe-core 4.11.1 ran in six states with WCAG 2.0/2.1 A/AA rules: zero reported violations or incomplete rules in these scans. This is not a full WCAG audit. |

The sample's downloaded six jobs contain exactly 206 missing blocks. The one-block hole at 20,480,520 remains visible and selectable. JSON/CSV boundaries were read back from real browser downloads and compared with an independently specified expected list. The complete 2,000-row stress fixture yielded exactly 2,000 alternating single-block gaps; its JSON export was checked row by row. The browser also previewed the **last** job in a theoretical `2^256`-job plan without building the full plan; bulk export was correctly disabled. The core additionally exercised the 10,000-job export ceiling and zero-job output.

Regression cases include intersecting/adjacent/identical requests, three-way overlap, clipped and outside records, successful empty ranges represented as completed requests, pending/failed requests, decimal and compact hexadecimal input, bad line numbers, file-size limits, cancellation of a reset, stale export prevention and coverage percentages near (but not equal to) 0% and 100%.

## Reproduce

With Node 18+ installed:

```sh
node build.cjs --check
npm test
```

For browser QA only, install Python Playwright and its Chromium outside the app, then run:

```sh
python tests/browser.py
```

An installed Chromium and local axe-core script can be supplied explicitly. The browser is offline during the test; nothing is downloaded by the page.

```sh
python tests/browser.py --chromium /path/to/chromium --axe /path/to/axe.min.js --artifacts .qa-output
```

Without `--axe`, axe scans are skipped; without `--artifacts`, no screenshots or report are retained. The Node run for this release used v24.24.0. The [desktop screenshot](workspace.png), [mobile screenshot](mobile.png) and [machine-readable browser report](browser-report.json) come from the actual application.

## Not tested

Safari, Firefox, physical touch devices, assistive-technology sessions and live RPC responses were not tested. The planner interprets operator-provided evidence; it does not validate a node's completeness, verify chain finality or execute exported jobs.
