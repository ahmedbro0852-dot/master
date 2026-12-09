# MASTER STORE SMM

Vercel serves the storefront and customer and admin APIs. Supabase supplies login and row-level-protected storage. The migration definition is in `vercel-app/schema.sql`. Build using `node vercel-app/build.cjs`. Configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, and a 32-byte base64 `SUPPLIER_KEY_ENCRYPTION` as Vercel environment variables. Connect AutoSMO through the private admin form. Never commit supplier credentials or database contents.
