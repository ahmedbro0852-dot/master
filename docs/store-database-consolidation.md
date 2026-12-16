# Website database consolidation — release hold

Source: nashah (gmysuhoebcapigdidnnv), currently INACTIVE. Destination: master-telegram-wallet (siiqrxtnxqcdnqrexczr). Existing SMM project is independent and must remain active unless the owner explicitly approves temporary downtime.

## Verified constraints
The source site's cloud.js uses Supabase Auth plus public.master_store_* RPCs and tables. Database scripts in db/ and supabase/migrations/ define structure, not a complete backup of users, balances, orders, admin records, CRM, or private delivery links. Several tables reference auth.users UUIDs. The target already contains live bot wallet and order guard schemas. A blanket restore could overwrite live data. Do not apply repository scripts as if they were a complete migration.

## Sequence
1. Obtain a legitimate logical backup of the source database and relevant storage; if unavailable, resume nashah with an explicitly approved free slot or approved paid capacity. Keep the source project and backups. Do not delete either working project.
2. Run migration-tools/store-preflight.sql on source and target. Capture exact row counts, totals, policies and function signatures. Review all database objects, trigger functions, grants, auth identities, extension dependencies, storage and Auth provider configuration. Keep backup and any data outside Git.
3. Export source site-owned schema/data and necessary Auth records using official Supabase migration guidance. Reconcile any existing Auth users or conflicting identities before import. Never copy live bot schemas over themselves or blindly restore Auth tables into an occupied project. Review and test logical import on an isolated local database first.
4. Validate counts, sums, foreign keys, idempotency, RLS and admin privilege boundaries; confirm customer login and receipt access. Preserve wallet balances and order IDs. Configure destination Auth redirects and OAuth as required; existing sessions may require reauthentication. Use the destination publishable key only, not service credentials, in cloud.js.
5. Prepare a separate website branch with the new URL and publishable key; check build, guest checkout, account checkout, wallet, admin and delivery. Keep production aliases unchanged until the data reconciliation passes. Maintain a rollback plan.
6. Integrate Binance transfer detection only after the site migration. The reader reports incoming transfers; do not match an ambiguous transfer by amount alone. Require unique binding and authoritative recipient, asset, amount, time and transaction reference, atomic claim + wallet ledger transaction, and manual review for ambiguity/expiry. Do not automatically purchase from a supplier unless verified paid and fulfillment claim is unique. Existing reader remains unchanged.
7. Run an explicitly authorized end-to-end payment with a specified test amount before enabling automatic payment credit.

## Release gate
Source data export: NOT AVAILABLE. Source restore: blocked by free project limit. Target data import: NOT STARTED. Website production cutover: NOT STARTED. Auto-credit: NOT ENABLED.
No production database changes, no financial activity, no keys copied, no SMM downtime authorized. This is a preparation branch, not a migration or a live checkout release.
