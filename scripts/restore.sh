#!/usr/bin/env bash
# Restores a backup into an EMPTY database. Refuses to touch a database that already has the portal schema.
# Env: RESTORE_DATABASE_URL (owner of the empty database), BACKUP_KEY_FILE, RESTORE_FILES_DIR (optional, must be empty). Arg: backup directory.
# Afterwards run: npm run db:migrate   (verifies migration checksums and re-applies grants, including database-level ones)
set -euo pipefail; umask 077
: "${RESTORE_DATABASE_URL:?}" "${BACKUP_KEY_FILE:?}"; src="${1:?backup directory}"; pg="${PG_BIN:+$PG_BIN/}"
open(){ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$BACKUP_KEY_FILE" -in "$1"; }
sums="$(open "$src/MANIFEST" 2>/dev/null)" || { echo "Cannot read manifest: wrong key or damaged backup" >&2; exit 2; }
case "$sums" in *./database.enc*) ;; *) echo "Incomplete backup" >&2; exit 2;; esac
(cd "$src" && printf '%s\n' "$sums" | sha256sum --check --strict --quiet) >&2 || { echo "Integrity check failed" >&2; exit 2; }
[ "$("${pg}psql" -XAtc "SELECT to_regnamespace('portal') IS NULL" "$RESTORE_DATABASE_URL")" = t ] || { echo "Target is not empty" >&2; exit 3; }
if [ -n "${RESTORE_FILES_DIR:-}" ]; then mkdir -p "$RESTORE_FILES_DIR"; [ -z "$(ls -A "$RESTORE_FILES_DIR")" ] || { echo "Target file directory is not empty" >&2; exit 3; }; fi
open "$src/database.enc" | "${pg}pg_restore" --exit-on-error --single-transaction --no-owner --dbname="$RESTORE_DATABASE_URL"
if [ -n "${RESTORE_FILES_DIR:-}" ] && [ -f "$src/files.enc" ]; then open "$src/files.enc" | tar -C "$RESTORE_FILES_DIR" -xf - --no-same-owner; fi
echo "Restored. Run npm run db:migrate before starting the application."
