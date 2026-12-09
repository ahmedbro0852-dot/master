# MASTER STORE Social Orders

This directory contains the storefront source, backend worker, and database migrations. Run `node worker/build.cjs` from this directory to generate the Sites Worker. Live database, identity and supplier credentials are configured on the host.

The Vercel project forwards visitors to the existing live store, where the database and handle for authenticated requests remain available.
