#!/bin/sh
set -eu
: "${BACKUP_REPOSITORY:?Set encrypted restic repository}"
: "${RESTIC_PASSWORD_FILE:?Set restic password file outside application}"
: "${COMPOSE_ENV_FILE:?Set compose interpolation env file}"
export RESTIC_REPOSITORY="$BACKUP_REPOSITORY"
backup_file=$(mktemp "${TMPDIR:-/tmp}/codeclass-backup.XXXXXX")
trap 'rm -f "$backup_file"' EXIT HUP INT TERM
chmod 600 "$backup_file"
docker compose --env-file "$COMPOSE_ENV_FILE" -f infra/production/compose.yaml exec -T postgres sh -c 'exec pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Fc' > "$backup_file"
test -s "$backup_file"
restic backup --stdin --stdin-filename codeclass.dump --tag codeclass < "$backup_file"
restic forget --tag codeclass --keep-daily 7 --keep-weekly 4 --keep-monthly 3 --prune
restic check
