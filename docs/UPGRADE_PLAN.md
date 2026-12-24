# FIXify upgrade plan

Written 23 December 2026 from a fresh reading of the code at `497ca8e`. Work happens on `upgrade/opus`.

## Goal

Make FIXify dependable for real log work: results that are correct and complete, one place to load a
log, and one consistent interface. In that order, because a new interface over wrong results is worse
than the old one.

## What is wrong today

| # | Problem | Evidence | Phase |
|---|---|---|---|
| 1 | Next.js had critical advisories | `npm audit` | 0, done |
| 2 | With SOH, `^A` or Auto delimiters, values stopped at the letter A: `55=AAPL` read as empty, `49=BANKA` as `B` | `getTagValue` used the delimiter pattern as a character class | 0, done |
| 3 | Milliseconds in tag 52 were dropped, so sorting was wrong within a second | `extractTimestamp` | 0, done |
| 4 | Latency's worker always crashed, SOH logs gave no results, very large logs overflowed | Two private parser copies in the page | 0, done |
| 5 | Tools analysed a shortened copy of large logs without saying so | `fixify-logs-files` is cut to 1,000,000 characters | 0 and 2, done |
| 6 | No browser tests; crashes were found by hand | `tests/` covers engines only | 1, done |
| 7 | Every page has its own loading, state and styling; pages run to 2,855 lines | `src/app/*/page.js` | Loading, popups, titles and paging are shared now. Most pages are still long |
| 8 | Chat and share rooms live in one process's memory | `/chat/api/messages`, `/api/fixdrop` | 5, optional shared storage |

## Phases

All phases are implemented on `upgrade/opus`. Not done: splitting the longest pages into components
(only Compare was rebuilt), and a trial of shared room storage against a real Redis service.

| Phase | Work | Done when |
|---|---|---|
| **0. Correctness** | Rows 1 to 4, and a warning for row 5 | Regression tests for each; build and lint clean |
| **1. Safety net** | Playwright: every page loads without errors, plus the main flows, in CI | A broken page fails CI |
| **2. Data layer** | Keep full logs in IndexedDB; move the seven log tools onto it one at a time; copy old saved data across | Every log tool analyses a 50 MB log in full |
| **3. Shell** | Shared components, one bar with direct links to the main tools, Compare rebuilt first | Compare has every old feature and you like it |
| **4. Pages** | Move the other pages, one commit each | No page has its own copy of shared UI |
| **5. Deployment** | Health check, safe logging, optional shared room storage | Documented for one server and for several |

Phases 1 to 3 run in sequence because each relies on the one before. Phase 5 is independent. Phase 4
splits by page and can run in parallel.

## Rules

- Tests of current behaviour come before any replacement. A result only changes when it was wrong,
  and the change is reported.
- Saved data stays readable: the `fixify-*` keys, chat `v2.` messages, `[WORKSTATE]` bundles, Kanban boards.
  Data is copied to new storage, never moved.
- Every URL keeps working.
- One page per commit, so any page can be reverted alone.

## Open decision

Where this will run. One server needs no settings. Several servers or serverless hosting need shared room
storage; see "Security & Deployment Notes" in the README.
