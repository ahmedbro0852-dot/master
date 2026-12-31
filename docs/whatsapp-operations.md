# WhatsApp operations

Run the synthetic model checks explicitly with `node whatsapp-worker/evaluate.cjs /path/to/new-results` in an environment with provider credentials. This calls model APIs and may incur charges. The checks use 10 fictional two-tier price lists, 10 questions per list and a synthetic voice clip. No customer conversations are used. The test checks model output before the storefront's deterministic fallback. A failed pattern match needs review.

## Direct payment adapter

Website orders continue to use the existing payment flow. A direct WhatsApp order remains unpaid until an administrator confirms collection or a trusted merchant integration independently verifies a final EGP settlement. Do not send a bank screenshot or customer text to this endpoint.

Set the same randomly generated secret of at least 32 bytes on the merchant adapter and in Vercel's server-only WA_SETTLEMENT_SECRET. The API also needs its existing Supabase worker credentials. Never put either secret in the browser. Until configured the endpoint denies all callbacks.

POST JSON to /api/whatsapp-admin with action merchant_settlement, timestamp (integer UTC Unix seconds), reference (the exact WA- order reference), receipt (unique transaction ID), amount (integer piasters), currency EGP, status settled, and signature. Sign the UTF-8 text formed by joining timestamp, reference, receipt, amount, currency, status in that order using one LF between fields and no trailing newline. Use HMAC-SHA256 and lowercase hex. Receipts use 5–100 ASCII letters, digits, underscores, dots or hyphens, case-insensitive. Only a signature within five minutes is accepted. Retries must keep the same receipt, reference and amount. The callback never activates a subscription or credits a wallet. Review HTTP 409 against the merchant statement.

## Scheduling

The daily report summarizes the previous Cairo day by order date across all channels. Delivery requires owner alerts, the report toggle, a configured owner number, and a connected worker during 10:05–11:00 outside quiet hours. Missing cost excludes the order from the profit figure. Loss reasons are estimates from explicit last-message refusals.

Record an explicit request for each renewal in the sales register. Timing is 11:00–18:59 Cairo time, 1–3 days before expiration, respecting pauses, quiet hours, rate limits and opt-outs. No automatic retries on uncertain sends. The watchdog stops a stalled worker with a nonzero exit for Railway to restart. It excludes QR, relink and ban states and limits restarts to one per 30 minutes.
