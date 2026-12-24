# PayHere integration setup

The two Supabase Edge Functions are deployed from this directory.

## Required Supabase Edge Function secrets

Set these in Supabase Dashboard → Edge Functions → Secrets:

- PAYHERE_MERCHANT_ID — Merchant ID from PayHere → Integrations.
- PAYHERE_MERCHANT_SECRET — the Merchant Secret generated for the exact Curiosity Lab domain registered in PayHere.
- PAYHERE_SANDBOX — set to `true` while testing; set to `false` only after sandbox verification.
- SITE_URL — the canonical HTTPS origin of the deployed Curiosity Lab site (no trailing slash).

Supabase provides SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY to Edge Functions.

## PayHere merchant setup

1. Complete PayHere merchant verification.
2. In PayHere → Integrations, register the exact public Curiosity Lab domain and request approval.
3. Copy the Merchant ID and the Merchant Secret for that domain into Supabase Edge Function secrets. Never put the Merchant Secret in Vite environment variables or browser code.
4. Use the sandbox first. The notify URL is:
   `https://<project-ref>.supabase.co/functions/v1/payhere-notify`
5. After sandbox payments and callback verification pass, switch PAYHERE_SANDBOX to false.

## Purchase model

- Product purchases are one-time payments.
- Pricing-plan purchases are one-time payments. A plan of type `subscription` grants its configured term once; this implementation does not auto-renew or store card details.
- Entitlements are created only by the verified PayHere server notification, never by the browser return URL.
- A verified chargeback notification revokes the related entitlements.
