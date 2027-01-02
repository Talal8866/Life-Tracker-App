# Code map

Read this first. Open only the files your task touches. `js/app.js` is ~175 KB, so never read it whole: search it for the function name.

## Run and test
- Serve over HTTP (ES modules fail on file://): `python3 -m http.server 8765` from the repo root.
- Unit test: `node tests/learning-plans.test.js`
- Sync test (deletes, retry, restart): `node tests/firebase-sync.test.js`
- Browser check: `tests/e2e/shot.py` serves the repo, opens a hash route at 390px, pins the clock, blocks external requests and saves a screenshot. Example: `python3 tests/e2e/shot.py "#more-set" out.png`. Needs `pip install playwright`.

## Layout
| Path | Holds |
|---|---|
| `index.html` | Shell: `#hero`, `#view`, setup dialog, dock `#dk`, pages sheet `#pgo`, `#toasts` |
| `css/app.css` | All styles. Append new blocks at the end. Check class names first (`.pcard` is a prayer row, `.pgc` is the page card) |
| `js/main.js` | Calls `startApp()` |
| `js/app.js` | Coordinator: state helpers, scoring, routing, render, alerts. Exposes everything to screens through `createAppContext({...})` near the bottom |
| `js/core/` | `config.js` constants and defaults (`KEY`, `DS`, `PN`, `DN`), `app-state.js`, `app-context.js`, `date-time.js`, `local-persistence.js` |
| `js/domain/` | `tracker-schema.js` (blank day, migrations), `tracker-model.js` (scoring, weekly metrics), `learning-plans.js` |
| `js/actions/` | `action-handlers.js` (`ACT`, click actions), `change-handlers.js` (`CHG`, input changes), `bind-events.js` (the two global listeners), `calendar-actions.js` |
| `js/services/` | `firebase-client.js`, `firebase-sync.js`, `outlook-calendar.js`, `composio-client.js` |
| `js/ui/screens/` | One renderer per screen. `settings.js` holds every Settings section |
| `js/ui/screen-registry.js` | Maps `now`, `log`, `week`, `more` to renderers |

## State
- Global state is `S` (`ctx.S`), saved to localStorage key `tracker-v1` by `save()`, and synced to Firestore as docs.
- Day records: `D(k)` reads, `E(k)` creates, `k` = `YYYY-MM-DD`. Settings live in `S.set` (`water`, `sleep`, `focus`, `job`, `nt`, `po`, `sn`, `mods`). UI flags live in `S.ui` (`theme`, `areas`).
- Screen-only state (not synced) lives as plain variables in `app.js`, exposed on `ctx` with a getter and setter. Example: `ctx.setSec`, the open Settings section.

- A failed `save()` returns `false` and shows a sticky Retry / Backup warning (`lsave()`). While it fails, sync does not record anything as synced. Test: `python3 tests/e2e/save_fail.py [shots_dir]`.

## Events
- Clicks: `data-a="name"` with optional `data-i` and `data-k`, handled in `ACT[name](i, k, el)`. Returning `false` skips the automatic `save()` and `render()`.
- Input changes: `data-c="name"` handled in `CHG`. Inside `.setpg` (Settings pages) there is no `data-c`: any change calls `ACT.sets()`, which reads only the fields present on the page, then saves. `jon` and `nton` also re-render.
- Do not add other event wiring.

## Routing
- Hash routes: `#now`, `#log`, `#week`, `#learn`, `#money`, `#set`, `#more-set-<section>`. Parsed in `goto()`; the `hashchange` listener at the end of `startApp()` calls `goto()` then `render()`.
- Archive has no page: done timeline items are the `doneBox()` row on Now, done work tasks are `workDoneBox()` inside the Start group in Log, after the Work box. `#archive` and `#work` open them.
- Health has no page: watch values sit inside Log > Body (`ui/screens/health.js`: sleep note, steps row, Measurements box). `#health` scrolls there. `domain/health-fill.js` copies sleep, bed, wake and workout into the day; typed values win (`day.hk`), edited watch values live in `day.hw`.
- Log tabs are Body, Faith, Work, Mind (`LGRP`).
- Adhkar has no page: the lists open inside Log > Faith (`akRow` in `app.js`, `ui/screens/adhkar.js`). `#adhkar` opens the Log there.
- Settings sections: `look`, `areas`, `targets`, `prayers`, `work`, `alerts`, `conn`, `data`. Open with `ACT.sso`, go back with `ACT.ssb`. Both set `location.hash`.
- Every page switch must set `location.hash`, so Back returns where the person came from. `#week-reports` is the reports list.
- The dock, menu and swipe go through `pgNav()`, which always opens today / this week. Shortcuts keep the day they ask for. `ctx.lscroll(secId)` scrolls the Log to a section.
- Test: `python3 tests/e2e/nav.py`.
- Pages and the dock: the `PG` array and `pgNav()`. Pages for turned-off areas are hidden by `areaPageOn()`.

## Adding to Settings
1. Add an entry to the list in `sections()` in `js/ui/screens/settings.js` (`id`, `t`, `sum`, optional `on`, `view`) and an icon in `IC`.
2. Write the `view` function. Use `num()`, `chk()`, `ctx.row()` and `ctx.pbox()`. Give each input an id.
3. Read the new input in `ACT.sets` in `js/actions/action-handlers.js` with a fallback to the old value (`g`, `gn`, `gc`).
4. New top-level state goes in `core`, per-day data on the day record.

## Log input editing
- One editor for every input on the Log page, built-in or manual: `ieStrip(id)` in `app.js`. Fields: Name, Target (only where the input has one), Count in score, Save, Cancel. Collapsed: Edit and Remove.
- Every input row or group is wrapped in `HD(id, html)`: it appends the strip in edit mode and shows a Removed row with Restore when `S.hide[id]` is set. Manual inputs use the id `"cx" + c.id`, so they take the same path.
- Ids: `wake meds ex pt sleep bed p0..p4 sn q am pm jm focus work water sp br mood calm pain jn phone games pz`. `sn` is all sunnah rak’at as one input. `work` is the whole Work box.
- Saving is `ACT.iesave`. Names: `S.lbl[id]` (built-in) or `c.l` (manual). Count in score: `S.nsc[id] = 1` means off (built-in) or `c.sc` (manual). Targets: `TK` maps an id to its key in `S.set`. `edDef(id)` is the default name shown in the log.
- Remove sets `S.hide[id]`. It affects the score (`items`, `cats`) and section progress (`secProg`). Count in score off affects the score only.
- Since Jan 2027 the editors live only in Settings > Inputs and targets (`inputsView()` in `app.js`); the Log has no edit mode. Test: `python3 tests/e2e/log_edit.py [shots_dir]`.
- Manual input types (`CXT`): y yes/no, c counter, n number, s scale, t clock. Clock values are minutes since midnight + 1 (0 = not logged), set by `CHG.cxtm`, shown by `cxClk()`. Clock has no target. Test: `python3 tests/e2e/clock_input.py`.

## Log rules
- "Sections left" means not logged, not target missed (`secProg`). Optional ticks and counts (yes/no inputs, workout, breathing, Quran, adhkar, journal, focus) have no `pg`, so they never hold a section open. Scoring is separate.
- Sleep hours come from bed and wake (`fillSleep`, marker `d.sa`) unless typed or from the watch.
- Test: `python3 tests/e2e/log_simple.py [shots_dir]`.

## Helpers worth knowing
`row(l, sub, right)` list row, `pbox(title, inner, note)` titled box, `sbox` collapsible group (Money still uses it), `pcard(o)` hero page card, `esc()` HTML escape, `alertx()` toast.

## Rules that still apply
- ES5-style JS in `app.js`, no frameworks, no bundler.
- Light mode only, four themes in `S.ui.theme`. Check all four for anything visual.
- Never put the focus timer in synced state. No `position: fixed` inside an animated transform.
- Alerts only work while the page is open. The `.ics` export is the background option.
