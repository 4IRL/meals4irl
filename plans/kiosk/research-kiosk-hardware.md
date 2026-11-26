# Research: kitchen kiosk hardware (ROADMAP Phase 4)

> **Note (2026-11-17, hostnames 2026-11-18):** the kiosk compute is now the household's
> existing Raspberry Pi 5 (8 GB), hostname `m4i`, freed when the app server moved to a Beelink
> mini PC, hostname `milarachi-factory` (Intel N150, x86-64, 16 GB; decision
> `_STRONGHOLD/decisions/2026-11-17-m4i-beelink.md`). No new 4 GB Pi is bought, so the
> "+ Pi kit" / "+ Pi" costs below drop out: option 1 is the TD3207 alone, about $1,030.
> The "app-server Pi 5" under Requirements is now `milarachi-factory`, the Beelink; the
> kiosk Pi (`m4i`) serves no apps and only shows `https://meals.milarachi.app`. The rows
> below are left as researched on 2026-10-13.

Researched 2026-10-13. Research only; nothing bought. Prices are retailer snapshots
found by web search; check them live before buying.

## Requirements
- Wall-mounted touchscreen, about the size of a Skylight 27" Calendar; 32" or larger preferred.
- Chromium in full-screen kiosk mode (possibly the `pi-kiosk` shell) on `https://meals.milarachi.app`.
- Reaching the app: the name resolves to the app-server Pi 5's Tailscale 100.x address
  (`_STRONGHOLD/decisions/2026-10-11-milarachi-app-hosting.md`), so the kiosk must run
  Tailscale. A LAN-only device would need a Pi-hole override pointing the name at the LAN IP
  (Pi-hole is step 4 of `_STRONGHOLD/decisions/2026-10-13-household-hosting-rollout.md`
  and is not deployed yet).
- Phase 4 use: recipe reference and cook mode, a large weekly planner, wake lock. Readable
  across the kitchen; usable with wet or greasy hands.

## Ruled out
| Device | Price | Why |
|---|---|---|
| Skylight Calendar Max 27" (2560×1440) | $630 list; $500 on sale | A locked appliance. No source shows a browser or app sideloading. It can't show M4I. |
| LG StanbyME 2 27" | ~$650–900 | webOS, battery and rolling stand; not a wall device, and webOS can't run Tailscale. |
| Generic 32" Android signage kiosks (Walmart, Alibaba) | $400–1,300 | Unknown vendors and firmware, no update story, often sold on floor stands. |

All of the options below are LCD panels. Static UI can leave temporary image retention
but does not burn in the way OLED does. The `pi-kiosk` auto screen-blank, plus an overnight
display-off schedule, handles longevity and idle power. Avoid OLED for this job.

## Shortlist
| # | Option | Size / touch | Mounting | Power | Duty / warranty | Price (approx.) |
|---|---|---|---|---|---|---|
| 1 | **ViewSonic TD3207** + Pi 5 | 32" 1080p, 10-pt PCAP, 3 mm 7H glass, 2% haze, IP65 front | Open frame; VESA 200×100 / 400×200 | 46 W typical, 0.5 W standby | 24/7, 3 yr incl. backlight | $1,030 + Pi kit ≈ **$1,200** |
| 2 | **Elo 3203L** + Pi 5 | 32" 1080p, 40-pt PCAP with palm rejection, clear anti-friction glass (anti-glare not confirmed) | Finished black bezel; VESA 400×400 | 44 W typical | 50k h MTBF (24/7 not stated), 3 yr advance replacement | $1,290 at CDW (4–6 wk) + Pi ≈ **$1,450** |
| 3 | **Philips 32BDL3651T** (built-in Android) | 32" 1080p PCAP | Signage bezel, VESA | not researched | **18/7** rated | MSRP $1,123; stock spotty |
| 4 | **Elo 2703LM** + Pi 5 | 27" 1080p, 10-pt PCAP, anti-glare, IP54 | VESA 100×100 | not researched | 3 yr | $1,100 at NeweggBusiness + Pi ≈ **$1,260** |
| 5 | **ViewSonic TD2760** + Pi 5 | 27" 1080p VA, 10-pt PCAP | Ergonomic stand, VESA | not researched | Office grade, not rated 24/7 | $540 (Staples/CDW) + Pi ≈ **$700** |

"Pi kit" means a second Raspberry Pi 5 (the kiosk's own, separate from the app server),
4 GB (now **$110** after the 2026 RAM-driven price increases), plus a PSU, case and
storage, about $50. Use 4 GB rather than 2 GB, because
Chromium is memory-hungry. The Pi uses only a few watts, mounts on the display's VESA
plate, and runs the same software stack (Tailscale, Chromium and `pi-kiosk`) as the
chores4irl wall Pi (a Pi 4), so the household runs one stack.

### Notes per option
1. **TD3207.** The best spec for the money at 32": rated for 24/7 use, an IP65 front that
   can be wiped down, thick hardened glass and a 3-year backlight warranty. **Caveat:** it
   is *open-frame*, meaning it is built to sit inside a kiosk enclosure. Wall-mounted bare,
   its metal edges show. Plan for a recessed niche, a picture-frame surround or a
   third-party enclosure.
2. **3203L.** The same class of display, with a finished bezel that looks right on a bare
   wall. Palm rejection helps when someone leans in while cooking. It costs more and has a
   lead time. Anti-glare and water rejection are unconfirmed, so check Elo's datasheet.
3. **32BDL3651T.** The only true all-in-one, with no separate computer. Its risks are an
   Android signage build whose ability to sideload Chromium and Tailscale is unverified,
   and an 18/7 rating that requires an overnight off schedule. It also doesn't fit the
   `pi-kiosk` agent, which assumes a Linux host. Consider it only if a single box matters
   more than a shared stack.
4. **2703LM.** Choose this if 27" is enough: a commercial-grade 27" with confirmed
   anti-glare and IP54.
5. **TD2760.** The budget option at Skylight size. It is office grade, not rated 24/7, and
   its stand-oriented design suits a countertop better than a wall. Fine for a trial run.

### Wet and greasy hands
PCAP is the right touch technology, because IR frames false-trigger on splashes and
resistive panels feel mushy. Water droplets can still register as touches on PCAP, so
keep cook-mode tap targets large and avoid swipe-only gestures. A front rated IP54 or
better (option 1 at IP65, option 4 at IP54) tolerates wipe-downs.

## Recommendation
**Option 1: ViewSonic TD3207 + Raspberry Pi 5 (4 GB), about $1,200, in a recessed or
framed wall mount.** It meets the 32" goal with a 24/7, wipe-safe, 3-year-backlight panel,
and it reuses the chores4irl/`pi-kiosk` stack: Tailscale, Chromium kiosk, auto-blank.
Pick **option 2 (Elo 3203L)** if a framed surround is unwanted and roughly $250 more is
acceptable. Pick **option 5** if a ~$700 trial at Skylight size comes first.

Open checks before buying: TD3207 water rejection and anti-glare finish; the 3203L
datasheet; where a power outlet goes behind the mount (both displays use internal PSUs, so
one in-wall outlet plus the Pi's USB-C PSU, or a recessed media box, will do); and
whether the FiOS router blocks 100.x DNS answers (the hosting decision's open question;
it doesn't matter on a Tailscale client). These checks are settled when the Phase 4 kiosk
feature is planned.

## Sources
- ViewSonic TD3207: https://www.viewsonic.com/us/td3207.html
- Elo 3203L: https://cdwg.com/product/elo-3203l-led-monitor-full-hd-1080p-32/6361396 ·
  https://www.posnet.com.pl/files/products_download/437/elo-3203l.pdf
- Philips 32BDL3651T: https://www.almoproav.com/productdetails/PHILIP/32BDL3651T/00 ·
  https://screenmoove.com/products/philips-32bdl3651t-00-32-1080p-android-os-pcap-interactive-touchscreen
- Elo 2703LM: https://www.neweggbusiness.com/elo-touch-solutions-2703lm-27-pcap-10-touch/p/9B-49-109-187 ·
  https://www.shi.com/product/41806831/Elo-2703LM-LCD-monitor
- ViewSonic TD2760: https://www.cdw.com/product/viewsonic-td2760-1080p-10-point-multi-touch-screen-monitor-with-rs232-hdm/5625296 ·
  https://www.staples.com/product_24404820
- Skylight Calendar Max: https://myskylight.com/products/skylight-calendar-max-shadow-box-natural-aluminum/ ·
  https://www.notebookcheck.net/Skylight-presents-Calendar-Max-a-27-inch-touchscreen-intended-to-simply-life-at-home.798675.0.html
- LG StanbyME 2: https://www.bestbuy.com/site/-/6666138.p
- Raspberry Pi 5 pricing: https://liliputing.com/?p=198888 ·
  https://www.gigazine.net/gsc_news/en/20260402-raspberry-pi-price-increases
