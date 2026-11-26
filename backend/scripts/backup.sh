#!/bin/bash
# ==============================================================================
# Petrol Pump Management System - Automated PostgreSQL Backup Script (Ubuntu VPS)
# ==============================================================================

set -e

BACKUP_DIR="/var/backups/petrol_pump"
DATE=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="${BACKUP_DIR}/petrol_pump_backup_${DATE}.sql.gz"
RETENTION_DAYS=30

mkdir -p "${BACKUP_DIR}"

# Source environment
if [ -f "/opt/petrol-pump/backend/.env" ]; then
    export $(grep -v '^#' /opt/petrol-pump/backend/.env | xargs)
fi

echo "[$(date)] Starting PostgreSQL Backup..."
pg_dump "${DATABASE_URL}" | gzip > "${BACKUP_FILE}"

echo "[$(date)] Backup completed: ${BACKUP_FILE} ($(du -sh "${BACKUP_FILE}" | cut -f1))"

# Prune old backups older than 30 days
echo "[$(date)] Pruning backups older than ${RETENTION_DAYS} days..."
find "${BACKUP_DIR}" -type f -name "petrol_pump_backup_*.sql.gz" -mtime +${RETENTION_DAYS} -delete

echo "[$(date)] Backup maintenance routine completed successfully."
