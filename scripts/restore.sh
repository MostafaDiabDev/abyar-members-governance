#!/usr/bin/env bash
# Restores a backup into an EMPTY database. Refuses to touch a database that already has the portal schema.
# Env: RESTORE_DATABASE_URL (owner of the empty database), BACKUP_KEY_FILE, RESTORE_FILES_DIR (optional, must be empty). Arg: backup directory.
# Afterwards run: npm run db:migrate   (verifies migration checksums and re-applies grants, including database-level ones)
set -euo pipefail; umask 077
script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
: "${RESTORE_DATABASE_URL:?}" "${BACKUP_KEY_FILE:?}"; src="${1:?backup directory}"; pg="${PG_BIN:+$PG_BIN/}"
open(){ openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -pass "file:$BACKUP_KEY_FILE" -in "$1"; }
if [ -f "$src/AUTH" ]; then
  node "$script_dir/backup-auth.mjs" verify "$src/MANIFEST" "$src/AUTH" "$BACKUP_KEY_FILE"
elif [ "${ALLOW_LEGACY_BACKUP:-false}" != true ]; then
  echo "Unauthenticated legacy backup; explicit offline recovery approval required" >&2; exit 2
fi
sums="$(open "$src/MANIFEST" 2>/dev/null)" || { echo "Cannot read manifest: wrong key or damaged backup" >&2; exit 2; }
database=0; files=0
while IFS= read -r line; do
  if [[ "$line" =~ ^[a-f0-9]{64}[[:space:]][[:space:]]\./database\.enc$ ]]; then database=$((database+1));
  elif [[ "$line" =~ ^[a-f0-9]{64}[[:space:]][[:space:]]\./files\.enc$ ]]; then files=$((files+1));
  else echo "Invalid manifest entry" >&2; exit 2; fi
done <<< "$sums"
[ "$database" -eq 1 ] && [ "$files" -le 1 ] || { echo "Incomplete or duplicate backup entry" >&2; exit 2; }
if [ "$files" -eq 1 ]; then
  [ -n "${RESTORE_FILES_DIR:-}" ] || { echo "Restore directory required for private files" >&2; exit 3; }
elif [ -e "$src/files.enc" ]; then
  echo "Unlisted private file archive" >&2; exit 2
fi
(cd "$src" && printf '%s\n' "$sums" | sha256sum --check --strict --quiet) >&2 || { echo "Integrity check failed" >&2; exit 2; }
[ "$("${pg}psql" -XAtc "SELECT to_regnamespace('portal') IS NULL" "$RESTORE_DATABASE_URL")" = t ] || { echo "Target is not empty" >&2; exit 3; }
if [ -n "${RESTORE_FILES_DIR:-}" ]; then mkdir -p "$RESTORE_FILES_DIR"; [ -z "$(ls -A "$RESTORE_FILES_DIR")" ] || { echo "Target file directory is not empty" >&2; exit 3; }; fi
open "$src/database.enc" | "${pg}pg_restore" --exit-on-error --single-transaction --no-owner --dbname="$RESTORE_DATABASE_URL"
if [ "$files" -eq 1 ]; then open "$src/files.enc" | tar -C "$RESTORE_FILES_DIR" -xf - --no-same-owner; fi
echo "Restored. Run npm run db:migrate before starting the application."
