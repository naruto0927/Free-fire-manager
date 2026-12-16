# Production deployment gate

Do not apply migrations or merge until a restorable backup and a real Supabase staging test have been verified.

1. Freeze administrator financial writes for the migration window.
2. Export database schema and data securely using the Supabase backup/export workflow; include authentication and any storage objects as appropriate. Keep credentials and financial exports outside GitHub. Verify restoration into a separate non-production environment.
3. Record counts and financial totals before deployment. Read-only preflight: 16 earnings, 54 allocations, 24 payments as observed 2026-12-16; recheck immediately before migration.
4. Production has existing tables but no registered migration history. Compare baseline 001–003 with actual schema; do not replay blindly. Apply only reviewed pending migrations in dependency order after staging validation.
5. Verify historical rows, original shares, payment totals and statuses against the backup; new historical tournament fields remain unknown rather than guessed.
6. Verify admin, viewer, linked player and unlisted-user access using actual authenticated sessions and storage. Inspect both reporting views and all privileged RPCs.
7. Deploy frontend only after database compatibility is verified. Deploy one Koyeb worker with a test channel first; verify post/edit/delete and uncertain-send reconciliation.
8. Provision viewer using Supabase Auth and explicitly allowlist its UUID. Never commit credentials.
9. If a failure occurs, stop writes and worker, preserve logs, and decide between forward correction and coordinated restore. Do not drop tournament columns or restore an old snapshot over newly recorded finances without reconciling them.

## Existing production findings
- Both reporting views run with security_invoker=false and authenticated SELECT; migration 009 fixes this.
- Legacy security-definer RPCs are executable by anon; audit authorization guards and revoke unnecessary grants in a separately reviewed migration.
- set_updated_at has mutable search_path.
- Leaked password protection is disabled.
- Linked-player self-read policies exist in production; preserve them and verify role behavior on the frontend.

The isolated PostgreSQL CI uses simplified Auth and Storage fixtures and does not constitute a full Supabase integration test.
