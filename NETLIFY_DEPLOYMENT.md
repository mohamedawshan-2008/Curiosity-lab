# Curiosity Lab — React / Netlify deployment

This is the React + Vite public site in `frontend/`. The legacy Streamlit application remains in the repository and is not replaced by this configuration.

## Netlify build settings

The root `netlify.toml` already configures:

- Base directory: `frontend`
- Build command: `npm run build`
- Publish directory: `dist`
- Node.js: 22
- SPA fallback: routes resolve through `index.html`

Connect the GitHub repository `mohamedawshan-2008/Curiosity-lab` to Netlify and select the `react-current` branch for the first review deployment. Do not change the production site or the legacy Streamlit deployment during review.

## Required Netlify environment variables

Add these in Site configuration → Environment variables before deploying:

- `VITE_SUPABASE_URL`: the Curiosity Lab Supabase project URL.
- `VITE_SUPABASE_ANON_KEY`: the project's publishable key or legacy anon key.

These are browser-facing public values. Never add a Supabase service-role key, PayHere merchant secret, or any other server secret to a `VITE_*` variable.

A safe local template is provided at `frontend/.env.example`. Copy it to `frontend/.env.local` on your own computer and fill in the public values; do not commit the filled-in file.

## Before enabling real payments

The PayHere checkout integration is implemented, but real payment processing still requires the merchant's approved website domain and server-side Supabase Edge Function secrets. Configure those only after the review deployment has its final URL. Start with PayHere sandbox mode.

## Review checklist

- [ ] Home page and mobile navigation
- [ ] Anatomy Dictionary search, language switch and page browser
- [ ] Published free and purchased Learning Library content
- [ ] Study Materials access
- [ ] Community contributions, ratings and comments
- [ ] Feedback submission
- [ ] Pricing display and Google sign-in
- [ ] About, Terms, Privacy and Refund Policy pages
- [ ] Owner Studio sign-in and owner-only access

The first Netlify deployment should be treated as a review/staging deployment. Do not switch a custom domain or replace the existing public site until the owner has reviewed and approved it.

## Supabase sign-in redirect

After Netlify creates the review URL, open Supabase Dashboard → Authentication → URL Configuration and add the exact Netlify origin to the allowed Redirect URLs, for example:

`https://your-review-site.netlify.app/**`

Keep the existing production and local redirect entries. Google OAuth's provider callback remains the Supabase Auth callback URL; do not replace it with the Netlify URL.
