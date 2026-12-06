# deploy

sike runs in the homelab (`~/piwa/hall/homelab`) as a single container behind tailscale and caddy. github publishes the image on `v*` tags and the homelab pins the version.

## a new version

1. here: commit and push, then run `just release vX.Y.Z`. github runs the checks and publishes `ghcr.io/vistormu/sike:vX.Y.Z`.
2. homelab: set `sike_version: "vX.Y.Z"` in `ansible/group_vars/all.yml` and run `just run`. the services role backs up the sqlite db to `data/backup/<old>-<time>.db`, then pulls and recreates the container.
3. verify: `just logs sike`, gatus, and the app.

## the first time

- make the ghcr package public so the homelab pulls without login.
- create the ntfy `sike` user writing to `sike-*`, put its token in `config/secrets.conf` under `[sike] ntfy_token`, and grant each person read access (`docker exec ntfy ntfy access <them> sike-<them> ro`).
- run `just run` and `just homepage-sync` in the homelab.
- in sike: each person picks their profile, sets their ntfy topic (`sike-<name>`), clicks Send test, and installs the pwa to the home screen.

## server paths

`/opt/homelab/sike/` holds `compose.yml`, `.env` (mode 0600), `data/sike.db` (non-root owner), and `data/backup/`. caddy serves `https://sike.<domain>` without sso, proxying to `127.0.0.1:8092`. run terminal commands against the live db via `docker exec sike sike op ...`.
