# Backup and recovery

MyStock uses Neon PostgreSQL for operational records and a private S3-compatible bucket for document contents. A database backup alone does not contain uploaded files; back up both systems.

## Backup plan

- Keep Neon's managed backup / point-in-time recovery enabled for the database project and confirm its retention window in the Neon console.
- On a regular schedule, create an encrypted PostgreSQL logical backup with `pg_dump --format=custom`. Store it outside the application account and repository, restrict access, and retain dated copies according to the restaurant's retention policy.
- Enable object versioning on the private document bucket and use a separate backup destination or provider replication if available. Keep the bucket private and limit backup credentials to the required buckets.
- Record the database project, bucket name/region/endpoint, backup schedule, retention, and the staff responsible for restoration in a restricted operations document. Never record passwords or secret keys in this file.
- Periodically verify that a database backup can be restored to a temporary database and that backed-up objects can be read. Keep the database backup and bucket object versions from matching time windows where possible.

Example database backup (run from a trusted workstation with `pg_dump` installed; supply the Neon connection string through a secure environment or prompt, not in shell history):

```powershell
pg_dump --format=custom --no-owner --no-acl --file mystock-YYYYMMDD.dump "<Neon connection string>"
```

Encrypt the resulting file with the organization's approved encryption tool before transferring it to restricted offsite storage.

## Recovery procedure

1. Declare the recovery point and identify the matching database dump / Neon point-in-time restore and document-bucket backup.
2. Restore PostgreSQL to a new database first, using Neon point-in-time restore when appropriate or `pg_restore --no-owner --no-acl --dbname "<new database connection string>" mystock-YYYYMMDD.dump` for a custom dump.
3. Restore the document bucket objects or select the correct object versions. The `storage_key` values in `operations_documents` refer to those object keys; restoring only PostgreSQL will leave document downloads unavailable.
4. Configure the API service with the restored database and private bucket settings, keeping storage credentials server-side. Apply any migrations that were not included in the dump before routing staff to the recovered service.
5. Check `/api/health`, sign in, inspect inventory and operations records, then verify one document download and an audit record. Keep the old service/database intact until recovery is verified.

The restaurant operator must choose and periodically review backup frequency, retention, encryption keys, and recovery objectives. Render and Neon settings can change; use the provider consoles to confirm current backup coverage rather than assuming defaults.
