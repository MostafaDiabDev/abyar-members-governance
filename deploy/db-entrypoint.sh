#!/bin/sh
set -eu
# Only the DB container reads its TLS private key. Copy it to postgres-owned files on each start.
umask 077
install -d -o postgres -g postgres -m 0700 /var/lib/postgresql/abyar-tls
install -o postgres -g postgres -m 0600 /tls/server.key /var/lib/postgresql/abyar-tls/server.key
install -o postgres -g postgres -m 0644 /tls/server.crt /var/lib/postgresql/abyar-tls/server.crt
exec /usr/local/bin/docker-entrypoint.sh "$@"
