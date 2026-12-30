#!/usr/bin/env sh
# Scheduled encrypted PostgreSQL backup + optional offsite sync (P0-9).
# Invoked by the backup-scheduler container or host cron/systemd timer.
# Required env: AMR_DATABASE_URL
# Optional env:
#   AMR_BACKUP_DIR=/var/lib/amr-nexus/backups
#   AMR_BACKUP_PASSPHRASE=<secret>   (enables AES-256-CBC PBKDF2 encryption via openssl)
#   AMR_BACKUP_OFFSITE_TARGET=s3://bucket/amr-nexus/backups  (uses aws s3 cp or rclone copy)
#   AMR_BACKUP_KEEP=14

set -eu

BACKUP_DIR="${AMR_BACKUP_DIR:-/var/lib/amr-nexus/backups}"
KEEP="${AMR_BACKUP_KEEP:-14}"
mkdir -p "${BACKUP_DIR}"

OUT_JSON=$(python3 - <<'PY'
import json
from backend.db_postgres import PostgresDatabaseManager

mgr = PostgresDatabaseManager()
result = mgr.create_backup(reason="scheduled")
print(json.dumps(result))
PY
)
FILENAME=$(printf '%s' "${OUT_JSON}" | python3 -c "import json,sys; print(json.load(sys.stdin)['filename'])")
FULL_PATH="${BACKUP_DIR}/${FILENAME}"

echo "{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"event\":\"backup_created\",\"file\":\"${FILENAME}\"}"

if [ -n "${AMR_BACKUP_PASSPHRASE:-}" ] && command -v openssl >/dev/null 2>&1; then
  ENC_PATH="${FULL_PATH}.enc"
  openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt \
    -in "${FULL_PATH}" \
    -out "${ENC_PATH}" \
    -pass env:AMR_BACKUP_PASSPHRASE
  rm -f "${FULL_PATH}"
  FULL_PATH="${ENC_PATH}"
  echo "{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"event\":\"backup_encrypted\",\"file\":\"$(basename "${FULL_PATH}")\"}"
fi

if [ -n "${AMR_BACKUP_OFFSITE_TARGET:-}" ]; then
  if command -v aws >/dev/null 2>&1 && printf '%s' "${AMR_BACKUP_OFFSITE_TARGET}" | grep -q '^s3://'; then
    aws s3 cp "${FULL_PATH}" "${AMR_BACKUP_OFFSITE_TARGET}/$(basename "${FULL_PATH}")" --sse AES256
    echo "{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"event\":\"backup_synced_offsite\",\"backend\":\"s3\"}"
  elif command -v rclone >/dev/null 2>&1; then
    rclone copy "${FULL_PATH}" "${AMR_BACKUP_OFFSITE_TARGET}"
    echo "{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"event\":\"backup_synced_offsite\",\"backend\":\"rclone\"}"
  else
    echo "{\"ts\":\"$(date -u +%Y-%m-%dT%H:%M:%SZ)\",\"level\":\"warning\",\"event\":\"offsite_sync_skipped\",\"reason\":\"neither aws cli nor rclone installed\"}" >&2
  fi
fi

# Enforce local retention for encrypted dumps as well
ls -1t "${BACKUP_DIR}"/amr_nexus_pg_*.sql* 2>/dev/null | tail -n "+$((KEEP + 1))" | xargs -r rm -f
