# F51: strip tracking parameters from recipe source links

**Goal.** A link in a pasted recipe loses its tracking parameters (`utm_*`, YouTube's `si`). The review shows
the shorter link, asks the user to open it and confirm that it still reaches the recipe or video, and can put the
original back. The app itself never opens a link. No database change.

## How it works

- `backend/services/ingest/source_urls.py`: `strip_tracking_params(url)` (pure) removes a fixed list of names and
  leaves every other character alone, percent-encoding included. No match, no `http(s)`, or a host that cannot be
  read: the link comes back untouched.
- `extract_draft`, the one entry point of the extractor seam, runs every adapter's `sources` through it, so F26 and
  F27 have nothing to wire in. Two sources that become the same link become one.
- `DraftSource` gains an optional `originalUrl`: the link as written, `null` when nothing was removed (spec §9).
- Review: `ReviewState.links` holds one entry per shortened link. It is an open item until it is confirmed or the
  original is put back. The notes are the only place a link is stored today, so the link written there follows the
  same choice.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **`si` (held; built: only on YouTube links).** On another site `si` can mean something. Same for `pp` and
   `feature`, and for Instagram's `igsh` and `igshid`. Flip: `_HOST_PARAMS`.
2. **Confirm before saving (held; built: yes, like every other flag).** Flip: one line in `openItems`.
3. **The link inside the notes (held; built: shortened too).** Otherwise the tracked link is what gets saved.
   Flip: `swapInNotes`.
4. **Where links are cleaned (held; built: at the seam, not in each adapter).**
5. **How the review knows the original (held; built: the optional draft field).** The feature's text allows it.

Settled: `urllib.parse` splitting instead of the `ada_url` library (no new dependency). `ref`, `tag` and other shop
parameters stay: they can carry a referral the page needs. The confirm button does not check that the link was opened;
the app cannot know. A link opens in a new tab with no opener and no referrer.

**Left as is.** When the text holds one page under two different tracked links, they become one source, and only the
first is shortened in the notes. A step or ingredient line that holds a link is not a source and stays as written.

## Steps

1. [x] The helper, the seam and the draft field, with the spec, the schema snapshot and the TS mirror.
2. [x] Review state: links, notes and folded notes. Vitest.
3. [x] `LinkNotice.tsx` in the review. Vitest.
4. [x] `e2e/import-recipe.spec.ts`: a shared link, confirmed, saved without tracking.
5. [x] Look at 360, 390 and 1366 px; full checks.
