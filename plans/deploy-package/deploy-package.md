# Deployment package: container, compose file and rehearsed database move (F54)

## Summary
Everything F16's go-live needs from this repo, proven without the server. Contract: META-PLAN § F54.
How to use it: README "Deployment". **Branch.** `feature/deploy-package`.

**Sizing.** 5/14 (surfaces 2, unknowns 1, data 0, gates 0, test infrastructure 1, coupling 1,
capabilities 0) → M. Split check pass.

## Fixed for homelab
| What | Value |
|---|---|
| Database | `/srv/meals4irl/data/M4I.db`; folder mode 700, owner 10001:10001 |
| Served frontend | `/srv/meals4irl/web/dist` |
| Backend | `127.0.0.1:18000`, health at `/healthz` |

## Decisions
- **DD-1 Frontend built in an image, copied out by `run --rm web`.** The server needs no Node. The copy
  is finished before the swap, and the previous build stays in `web/dist.old`.
- **DD-2 Bind mount, not a volume.** Backups need a stable host path. `create_host_path: false` makes a
  missing folder an error instead of a new empty one.
- **DD-3 `M4I_REQUIRE_DB`, set by the image, not the compose file,** so no way of running the image can
  seed sample data over a missing database. The check opens the file read-only and leaves nothing behind.
- **DD-4 "Has data" means the `ingredient` table has a row,** the same signal `needs_seed()` uses.
- **DD-5 `scripts/copy_database.py`** does the move and the `.bak`: online backup, `integrity_check`, equal
  row counts, then an atomic rename. It overwrites only `.bak` files, and only with `--replace`.
- **DD-6 `TZ: America/New_York`.** Restock stamps `date.today()`; in UTC an evening shop would be dated
  tomorrow. The zone is inferred from the owner's commits: held for the owner.
- **DD-7 The smoke test repeats homelab's `app` Caddy snippet** (`docker/Caddyfile.smoke`), because
  this repo can't read homelab's. A change there has to be copied here.
- **DD-8 Memory limit 1 GB,** homelab's starting value. The idle backend used 73 MB on seed data; F16
  measures it on the server.

## Status
- [x] Image, compose file, publish step, `.dockerignore` allowlist
- [x] Refusal to start; scripts follow `M4I_DB_PATH`
- [x] Move, update and going back documented in README
- [x] Rehearsed on throwaway data, 2026-12-27. `docker/smoke-test.sh` output:

```
ok: no database, .env, .claude, venv or tests in the image
ok: a missing data folder is refused
ok: a missing database is refused
ok: an empty database is refused
ok: the database moved: integrity_check: ok, 15 tables, 163 rows
ok: the site and /api work behind Caddy
ok: the database can't be downloaded
ok: the backend listens on loopback only
ok: the container uses household time
ok: data survives a new container
ok: the migration scripts act on the deployed database
smoke test passed
```

- [x] By hand: the built site in Chromium with no failed requests; back to a previous image tag; a
  database restored from its `.bak`; build and publish with Compose 2.26.1 and no buildx, as on Debian 13
- Not covered there: `oom_score_adj` (the cloud container can't set it) and Debian's own Docker 26
  daemon. F16's first deploy is the check for both.
