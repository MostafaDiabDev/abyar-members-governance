#!/usr/bin/env bash
# Encrypted backup of database and private files.
# Env: BACKUP_DATABASE_URL (owner), BACKUP_KEY_FILE (passphrase file, stored apart from backups), FILE_STORAGE_DIR (optional). Arg: output directory.
set -euo pipefail; umask 077
: "${BACKUP_DATABASE_URL:?}" "${BACKUP_KEY_FILE:?}"; out="${1:?output directory}/abyar-$(date -u +%Y%m%dT%H%M%SZ)"; pg="${PG_BIN:+$PG_BIN/}"
trap 's=$?; [ $s -eq 0 ] || rm -rf "$out.partial"; exit $s' EXIT
mkdir -p "$out.partial"; seal(){ openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt -pass "file:$BACKUP_KEY_FILE"; }
"${pg}pg_dump" --format=custom "$BACKUP_DATABASE_URL" | seal > "$out.partial/database.enc"
# Files are immutable and written before their database row, so copying them after the dump always covers the dump.
if [ -n "${FILE_STORAGE_DIR:-}" ]; then tar -C "$FILE_STORAGE_DIR" -cf - . | seal > "$out.partial/files.enc"; fi
# The checksum list is itself encrypted, so it cannot be rewritten without the key; the key never appears in a process list.
(cd "$out.partial" && sha256sum ./*.enc) | seal > "$out.partial/MANIFEST"
mv "$out.partial" "$out"; echo "$out"
