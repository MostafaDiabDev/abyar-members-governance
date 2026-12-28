#!/usr/bin/env bash
# Encrypted backup of database and private files.
# Env: BACKUP_DATABASE_URL (owner), BACKUP_KEY_FILE (passphrase file, stored apart from backups), FILE_STORAGE_DIR (optional). Arg: output directory.
set -euo pipefail; umask 077
script_dir="$(cd -- "$(dirname -- "$0")" && pwd)"
: "${BACKUP_DATABASE_URL:?}" "${BACKUP_KEY_FILE:?}"; out="${1:?output directory}/abyar-$(date -u +%Y%m%dT%H%M%SZ)"; pg="${PG_BIN:+$PG_BIN/}"
file_dir="${FILE_STORAGE_DIR:-}"
case "${FILE_STORAGE_BACKEND:-local}" in
  local)
    if [ -n "$file_dir" ]; then
      [ "${MAINTENANCE_CONFIRMED:-false}" = true ] || { echo "Stop web and worker before backing up private files" >&2; exit 2; }
      FILE_STORAGE_BACKEND=local FILE_STORAGE_DIR="$file_dir" MIGRATION_DATABASE_URL="$BACKUP_DATABASE_URL" node "$script_dir/crypto-maintenance.mjs" files-verify >/dev/null
    fi
    ;;
  s3|hybrid)
    [ "${MAINTENANCE_CONFIRMED:-false}" = true ] && [ -n "${FILE_BACKUP_EXPORT_DIR:-}" ] || { echo "Cloud backup requires a verified offline local export" >&2; exit 2; }
    file_dir="$FILE_BACKUP_EXPORT_DIR"
    FILE_STORAGE_BACKEND=local FILE_STORAGE_DIR="$file_dir" MIGRATION_DATABASE_URL="$BACKUP_DATABASE_URL" node "$script_dir/crypto-maintenance.mjs" files-verify >/dev/null
    ;;
  *) echo "Unknown storage backend" >&2; exit 2;;
esac
if [ -z "$file_dir" ]; then
  [ "$("${pg}psql" -XAtc "SELECT NOT EXISTS (SELECT 1 FROM portal.document_versions)" "$BACKUP_DATABASE_URL")" = t ] || { echo "Private document files are required for a complete backup" >&2; exit 2; }
fi
[ ! -e "$out" ] && [ ! -e "$out.partial" ] || { echo "Backup destination already exists" >&2; exit 2; }
mkdir -p "$out.partial"
trap 's=$?; [ $s -eq 0 ] || rm -rf "$out.partial"; exit $s' EXIT
seal(){ openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$BACKUP_KEY_FILE"; }
"${pg}pg_dump" --format=custom "$BACKUP_DATABASE_URL" | seal > "$out.partial/database.enc"
# Files are immutable at the plaintext/hash layer. Cloud exports require a stopped web/worker.
if [ -n "$file_dir" ]; then tar -C "$file_dir" -cf - . | seal > "$out.partial/files.enc"; fi
(cd "$out.partial" && sha256sum ./*.enc) | seal > "$out.partial/MANIFEST"
node "$script_dir/backup-auth.mjs" sign "$out.partial/MANIFEST" "$out.partial/AUTH" "$BACKUP_KEY_FILE"
mv "$out.partial" "$out"; echo "$out"
