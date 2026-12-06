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

## upgrading from v1 (go) to v2 (bun), once

v2 cannot open a v1 database; `sike migrate-v1` copies it into a fresh v2 one with new ids.

1. homelab: `just stop sike`, then take a pre-upgrade backup: `sike backup` from the v1 image, or copy `data/sike.db` to `data/backup/<old>.db` (the services role does this on `just run`).
2. on the server in `/opt/homelab/sike/data`: move the v1 db aside (`mv sike.db sike.v1.db`, remove `sike.db-wal` and `sike.db-shm`) and migrate with the new image: `docker run --rm -v /opt/homelab/sike/data:/data ghcr.io/vistormu/sike:vX.Y.Z sike migrate-v1 /data/backup/<old>.db /data/sike.db`. it refuses to overwrite an existing target.
3. `chown -R 1000:1000 /opt/homelab/sike/data` (v1 ran as 65532, v2 runs as 1000).
4. remove any `/sike health` healthcheck override from the homelab compose file: the image ships its own `/healthz` check. the old `/sike backup ...` command still works (`/sike` is a symlink to `sike`).
5. set `sike_version` to the v2 tag, `just run`, then verify `just logs sike` and the app. each person re-checks their ntfy topic in settings (v1 had none).
