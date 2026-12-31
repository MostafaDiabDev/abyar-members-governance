#!/usr/bin/env bash
# Run from a trusted VPS after reviewing docs/HOSTING.md. Does not approve production or change business data.
set -euo pipefail
umask 077
here=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
cd "$here"
dc(){ docker compose -f "$here/compose.yaml" "$@"; }
need_config(){ [ -d "$here/config" ] || { echo "Generate isolated configuration first." >&2; exit 2; }; }
quiet_config(){ dc config --quiet; }
stop_public(){ dc stop edge web worker; }
lock_ops(){
   need_config
   command -v flock >/dev/null || { echo "Install util-linux (flock) on the VPS." >&2; exit 2; }
   exec 9>"$here/config/.ops.lock"
   flock -n 9 || { echo "Another deployment operation is running." >&2; exit 2; }
}
# Parse only exact generated keys. Do not execute or echo the env files.
env_value(){ sed -n "s/^$2=//p" "$here/config/$1.env"; }
stage_config(){
   need_config
   local kind expected host stage mode owner_mode
   stage=$(env_value web APP_STAGE); host=$(env_value edge ABYAR_HOST)
   [[ "$host" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] && [ "${#host}" -le 253 ] || { echo "Invalid DNS hostname" >&2; return 1; }
   case "$stage" in
    staging)
      [[ "$host" =~ ^staging(-[a-z0-9]+)?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?){2,}$ ]] || { echo "Invalid staging hostname" >&2; return 1; }
      expected=false;;
    production)
      [[ "$host" =~ \.[a-z]{2,63}$ ]] && ! [[ "$host" =~ ^(staging|test|dev)([.-]|$) || "$host" =~ \.(local|localhost|invalid|test)$ ]] || { echo "Invalid production hostname" >&2; return 1; }
      expected=true;;
    *) echo "Unknown application stage" >&2; return 1;;
   esac
   for kind in web worker owner; do
     [ "$(env_value "$kind" APP_STAGE)" = "$stage" ] && [ "$(env_value "$kind" APP_ORIGIN)" = "https://$host" ] && [ "$(env_value "$kind" PRODUCTION_APPROVED)" = "$expected" ] || {
       echo "Stage, origin or approval values are missing or inconsistent; no service started." >&2; return 1;
     }
   done
   mode=$(env_value web AUTH_MODE); owner_mode=$(env_value owner AUTH_MODE); mode=${mode:-otp}; owner_mode=${owner_mode:-otp}
   [[ "$mode" =~ ^(otp|password)$ ]] && [ "$mode" = "$owner_mode" ] || { echo "Authentication mode must be explicit and consistent between web and owner." >&2; return 1; }
}
release_gate(){
   stage_config || return 1
   [ "$(env_value web APP_STAGE)" = production ] || return 0
   local evidence="$here/config/release-evidence.json" root mode
   mode=$(env_value web AUTH_MODE); mode=${mode:-otp}
   root=$(cd "$here/.." && pwd)
   [ -f "$evidence" ] || { echo "Production remains blocked: private release evidence required." >&2; return 1; }
   # Structural check only. Owner must independently verify signed evidence and exact revision.
   if command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)'; then
     node "$root/scripts/release-check.mjs" "$evidence" "$mode"
   else
     docker run --rm --network none --read-only --user "$(id -u):$(id -g)" \
       -v "$root/scripts/release-check.mjs:/work/scripts/release-check.mjs:ro" -v "$root/package.json:/work/package.json:ro" \
       -v "$evidence:/work/evidence.json:ro" node:24-bookworm node /work/scripts/release-check.mjs /work/evidence.json "$mode"
   fi
}
check_health(){
   stage_config || return 1
   local svc cid state host response failed=0
   for svc in db clamav web worker edge; do
     cid=$(dc ps -q "$svc") || return 1
     if [ -z "$cid" ] || [[ "$cid" == *$'\n'* ]]; then echo "$svc: absent or ambiguous" >&2; failed=1; continue; fi
     state=$(docker inspect --format '{{.State.Status}} {{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$cid") || return 1
     if [ "$svc" = edge ]; then
       if [ "$state" != "running none" ]; then echo "$svc: not running" >&2; failed=1; fi
     elif [ "$state" != "running healthy" ]; then echo "$svc: not healthy" >&2; failed=1; fi
   done
   [ "$failed" = 0 ] || return 1
   host=$(env_value edge ABYAR_HOST)
   response=$(curl --proto '=https' --fail --silent --show-error --max-time 15 "https://$host/api/health?ready=1") || return 1
   [ "$response" = '{"ok":true}' ] || { echo "Unexpected HTTPS readiness response" >&2; return 1; }
   echo "All service states and HTTPS readiness passed. External provider delivery is not tested."
}
start_stack(){
   release_gate
   quiet_config
   dc up -d --wait --wait-timeout 900 db clamav
   dc run --rm -T web node scripts/hosting-check.mjs web
   dc run --rm -T worker node scripts/hosting-check.mjs worker
   dc up -d --wait --wait-timeout 180 web worker
   dc up -d edge
   echo "Check HTTPS and /api/health?ready=1 on the configured hostname."
}
backup_stack(){
   stop_public
   dc run --rm -T -e MAINTENANCE_CONFIRMED=true owner bash scripts/backup.sh /data/backups
   echo "Encrypted backup stored in private backups volume. Services remain stopped; use start after verification."
}
# Never source environment files into the operator shell.
command=${1:-help}
case "$command" in
 prepare|bootstrap|provision-password|start|backup|backup-cycle|export-backups|upgrade|stop) lock_ops;;
esac
case "$command" in
 init|init-production)
   stage=staging
   if [ "$command" = init-production ]; then
     [ "$#" -eq 3 ] && [ "$3" = --plan-only ] || { echo "Usage: $0 init-production portal.example.com --plan-only" >&2; exit 2; }
     stage=production
   else
     [ "$#" -eq 2 ] || { echo "Usage: $0 init staging.example.com" >&2; exit 2; }
   fi
   if command -v node >/dev/null && node -e 'process.exit(Number(process.versions.node.split(".")[0])>=24?0:1)' && command -v openssl >/dev/null; then
     node init-config.mjs "$2" "$stage"
   else
     docker run --rm --user "$(id -u):$(id -g)" -v "$here:/work" -w /work node:24-bookworm node init-config.mjs "$2" "$stage"
   fi
   ;;
 prepare)
   release_gate; quiet_config
   if docker volume inspect abyar_db-data >/dev/null 2>&1; then
     echo "Existing database volume detected; do not reinitialize. Use upgrade or documented recovery." >&2; exit 2
   fi
   dc build web worker owner
   dc up -d --wait --wait-timeout 900 db clamav
   dc run --rm -T owner node scripts/hosting-check.mjs owner --before-migration
   dc run --rm -T owner node scripts/migrate.mjs
   dc run --rm -T owner node scripts/hosting-check.mjs owner
   echo "Database prepared. Edge is still stopped; configure approved providers and bootstrap an authorized administrator for the selected stage."
   ;;
 bootstrap)
   release_gate
   [ -f "$here/config/bootstrap.env" ] || { echo "Fill config/bootstrap.env from bootstrap.env.example (authorized contacts only; synthetic in staging)." >&2; exit 2; }
   dc run --rm -T --env-from-file "$here/config/bootstrap.env" owner node scripts/bootstrap.mjs
   echo "Securely remove the temporary bootstrap.env file after success. Normal login verification remains mandatory."
   ;;
 provision-password)
   release_gate
   [ -f "$here/config/credential.env" ] || { echo "Fill private credential.env; confirmed offline maintenance and owner-approved recovery are required." >&2; exit 2; }
   stop_public
   dc run --rm -T -e MAINTENANCE_CONFIRMED=true --env-from-file "$here/config/credential.env" owner node scripts/provision-password.mjs
   echo "Credential issued. Remove credential.env securely; services remain stopped until reviewed start."
   ;;
 start) start_stack;;
 backup) backup_stack;;
 backup-cycle)
   [ "${2:-}" = --approved-window ] && [ "$#" -eq 2 ] || { echo "Requires an approved maintenance window, RPO/RTO, operator and off-host copies: backup-cycle --approved-window" >&2; exit 2; }
   # Do not restart a previously stopped stack or continue after a failed backup.
   release_gate
   check_health
   backup_stack
   start_stack
   echo "Backup cycle finished. Verify external availability and copy archive off-host per approved policy."
   ;;
 health) check_health;;
 export-backups)
   need_config
   [ "$#" -eq 2 ] && [ ! -e "$2" ] || { echo "Usage: $0 export-backups /protected/new-backups.tar" >&2; exit 2; }
   # Absolute path is intentional; avoid relative paths inside the deployment directory.
   case "$2" in /*) ;; *) echo "Use an absolute output path." >&2; exit 2;; esac
   out="$2"; partial="$out.partial"
   [ ! -e "$partial" ] || { echo "Partial output exists." >&2; exit 2; }
   trap 'rm -f -- "$partial"' EXIT
   dc run --rm -T owner tar -C /data/backups -cf - . > "$partial"
   tar -tf "$partial" >/dev/null
   mv -- "$partial" "$out"
   trap - EXIT
   echo "Encrypted backups exported; keep their key elsewhere."
   ;;
 upgrade)
   release_gate; quiet_config
   [ "${2:-}" = --approved ] || { echo "Review migrations, verified backup/restore and owner approval first. Use upgrade --approved." >&2; exit 2; }
   stop_public
   dc run --rm -T -e MAINTENANCE_CONFIRMED=true owner bash scripts/backup.sh /data/backups
   dc build web worker owner
   dc run --rm -T owner node scripts/migrate.mjs
   dc run --rm -T owner node scripts/hosting-check.mjs owner
   echo "Upgrade applied. Services remain stopped. Review checks, then use start."
   ;;
 status) need_config; dc ps;;
 stop) need_config; stop_public;;
 help|*) echo "Usage: $0 {init staging.example.com|init-production portal.example.com --plan-only|prepare|bootstrap|provision-password|start|health|backup|backup-cycle --approved-window|export-backups /absolute/new.tar|upgrade --approved|status|stop}";;
esac
