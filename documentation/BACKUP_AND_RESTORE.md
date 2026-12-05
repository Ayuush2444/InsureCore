# Backup and restore

Run a PostgreSQL custom-format snapshot from the Compose database, encrypt with `scripts/backup.mjs` using an independently managed `BACKUP_KEY`, and restore to an isolated empty database. The encryption tool authenticates the ciphertext and refuses to overwrite output. Use a new snapshot filename per drill. Include evidence metadata and bytes in the database snapshot. Keep decryption keys separate from the backup store.

Run `./scripts/restore-drill.ps1` for an automated local exercise. It uses a temporary database, compares the clear snapshot with the authenticated decrypted copy, and records the restored table counts before cleaning up its working files.

Use `pg_dump -Fc` and `pg_restore --exit-on-error` with a dedicated restore database. Check product, customer, claim, payment and evidence counts and sample evidence digests before accepting recovery. Use database consistency checks before promoting restored records into a writable environment.

