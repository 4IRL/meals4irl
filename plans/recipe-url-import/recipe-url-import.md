# F26: import a recipe from its website address

**Goal.** The address of a recipe page, put in the import box, becomes the same draft a pasted recipe does, and is
reviewed and saved the same way. The server reads the page's schema.org `Recipe` data (JSON-LD).
No database change, no new dependency.

**Not built here: pages without that data.** The feature's section in META-PLAN also wants Claude to read those pages.
That needs F25's Claude client and waits for it. Until then such a page gets a message that says to copy the recipe's
text and paste it. The place to add it is `UrlAdapter.extract`, where `find_recipe` returns nothing.

## How it works

- `backend/services/ingest/page_fetch.py` reads one page, safely (below).
- `backend/services/ingest/json_ld.py` finds the `Recipe` in the page and maps it by the table in
  `docs/recipe-format.md` §7. Pure: text in, draft out. Lines and steps go through `draft_from_lines`.
- `backend/services/ingest/url.py` is the `url` adapter that joins the two. What the user should be told is an
  `UnreadableSource`, which the route answers as a 422 with its message.
- `POST /recipe/draft/url` takes `{url}`. The frontend uses it when the import box holds nothing but an address.

## Reading an address someone typed

The server sits inside the home network, so an address must never make it talk to that network.

1. Only `http` and `https`, ports 80 and 443, no user name or password, at most 2048 characters, a host name with a dot.
   A host that ends in a number must be a plain dotted IPv4 address, so decimal, octal and hex spellings are refused.
2. The name is looked up once. **Every** address it has must be public, IPv6 ones included; one that is not refuses the
   page. The connection goes to the address that was checked, so a DNS answer that changes later has no effect.
   TLS still checks the certificate against the name.
3. Refused: private, loopback, link-local (cloud metadata too), carrier-grade NAT (Tailscale), multicast, reserved and
   documentation ranges, and IPv6 outside the public range or carrying an IPv4 address. The list is written out, because
   Python's `is_global` differs between versions; `is_global` must agree as well.
4. The connection itself is IPv4 only. A device at home can have an IPv6 address that looks as public as any other.
5. Redirects are followed by hand, at most 5, each through steps 1 to 4.
6. 10 seconds for everything, lookup and redirects included, checked at every read, so a slow drip does not extend it.
   5 MB at most, counted while reading and again while unpacking.
7. No cookies, no referrer, no proxy from the environment (a proxy would do its own lookup and undo step 2).
8. An address that is refused, unknown, closed or too slow gives one and the same message. The reason goes only to the
   server's log.
9. Text from the page loses its tags and is only ever shown as text.
10. One page cannot hold up the app, which is one process: at most 256 K characters of JSON-LD are parsed, the page is
    scanned with fixed words only, and every object in it is read at most once, whatever points at it, so the work grows
    with the page and no faster. As a backstop, step 6's 10 seconds go on while reading (`Budget`). At most 2 pages are
    read at once; the next one is told to try again.
11. Another website cannot use the route through a browser at home: the body must be named `application/json`, which a
    page elsewhere may not send without asking (CORS), and a request the browser marks as cross-site is refused.
12. Whatever else goes wrong while reading ends in the plain message, never in a server error.

## Decisions

Held: the owner has not answered; the built default can be flipped in the place named.

1. **Where the address goes (held; built: the same box as the text).** Flip: `frontend/lib/webAddress.ts`.
2. **The route (held; built: its own, `POST /recipe/draft/url`).** The pasted-text request stays as it is.
3. **A page with several recipes (held; built: read the first, and flag it with the others' names).** A new warning
   code, `SEVERAL_RECIPES`. The same recipe listed twice counts once, and the fuller one is read.
   Flip: `find_recipe`. A second code, `PAGE_PARTLY_READ`, names recipe text the draft has no place for.
4. **The recorded source (held; built: the address the page was read from, after redirects).** The `url` in the page's
   data is not used: a page can name any address there. Flip: `UrlAdapter.extract`.
5. **IPv4 only (held; built: yes).** A site with no IPv4 address cannot be read. Flip: `_public_addresses`.
6. **A name with both public and private addresses (held; built: refused).** Flip: `_public_addresses`.
7. **The limits (held; built: 10 s, 5 MB, 5 redirects; 256 K of JSON-LD, 2 pages at once).** Flip: the constants at the
   top of `page_fetch.py`, `json_ld.py` and `url.py`.
8. **The name the app gives sites (held; built: `Mozilla/5.0 (compatible; Meals4IRL)`).** Honest, so a site can refuse
   it, and then the app says so and does not retry. Flip: `USER_AGENT`.
9. **One message for every address that cannot be reached (held; built: yes).**

**A slow read** can be left with Close or Escape; the server still finishes it, within its 10 seconds.

**Left as is.** The home's own public IPv4 address is not known to the app, so it is not refused; it reaches only what the
router already shows to the internet or to its own side of that address. Amounts and times inside the recipe's text are
read by the same rules as pasted text, with their limits. Pages that carry their recipe as microdata, not JSON-LD, get the
same message as pages without data. A shared text that holds more than the address ("Plum slab https://…") is read as
pasted text. A letter such as `ß` in a site's name is looked up as `ss` (Python's own, older rule for such names).

## Steps

1. [x] `page_fetch.py` with tests against a local server, through an injected lookup and connection.
2. [x] `json_ld.py` with invented pages.
3. [x] The adapter, the route, the warning code; the spec, schema snapshot and TS mirror.
4. [x] The import box. Vitest and Playwright.
5. [x] After review: linear reading with a budget, nothing dropped quietly, the route closed to other websites, the limit
   on simultaneous reads, leaving a slow read.
6. [x] Look at 360, 390 and 1366 px; full checks; a trial merge with the open branches.
