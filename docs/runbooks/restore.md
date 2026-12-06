# restore

the database is one sqlite file at `/opt/homelab/sike/data/sike.db`. backups live in `data/backup/<version>-<time>.db` (pre-upgrade) and `data/backup/nightly.db` (nightly).

1. run `just stop sike` in the homelab.
2. on the server in `/opt/homelab/sike/data`: move the broken db aside (`mv sike.db sike.db.broken`), remove `sike.db-wal` and `sike.db-shm`, copy the chosen backup into place (`cp backup/<copy>.db sike.db`), and restore ownership for the container's non-root uid (`chown 1000:1000 sike.db` for v2, `chown 65532:65532 sike.db` if rolling back to a v1 image).
3. if rolling back to an older version, set `sike_version` in `ansible/group_vars/all.yml` to match the backup.
4. run `just start sike` (or `just run` after a version change) and verify `just logs sike` and the app.

take a manual snapshot at any time with `docker exec sike sike backup /data/backup/<name>.db`.
