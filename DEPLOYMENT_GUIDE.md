# Curiosity Lab v1.3.0 — public community platform setup

This release adds the community contribution, owner review, public community library, anonymous ratings, Google-login comments and private website feedback workflows. It keeps the existing 7,113 TA2 anatomy records and existing local owner studio/data files.

## Important hosting architecture

Use a persistent hosted Streamlit app with a custom domain and HTTPS, plus Supabase for persistent PostgreSQL storage and private file storage. Do not use the Supabase service-role key in browser code or commit it to Git. The app uses Streamlit's Google OIDC sign-in (`st.login("google")`) for contributors/commenters and an owner email allowlist for the private community studio.

## Setup sequence

1. Create a Supabase project.
2. Open Supabase SQL Editor and run `supabase_schema.sql` once.
3. In Supabase Project Settings → API, copy the Project URL and `service_role` key. Keep the service-role key secret.
4. Create a Google OAuth client in Google Cloud Console. Configure the consent screen and add the exact callback URL `https://YOUR-DOMAIN/oauth2callback` as an authorised redirect URI. Add the deployed domain to authorised JavaScript origins if Google requests it.
5. Configure Streamlit secrets using `.streamlit/secrets.toml.example`. Replace all placeholders. `owner_emails` must contain the Google email address that owns the site.
6. Deploy this folder to a persistent Streamlit hosting service. Set the app's main file to `app.py`, install `requirements.txt`, attach the secrets, and map your custom domain with HTTPS.
7. Test with two separate Google accounts: one owner account and one ordinary contributor account.

## Privacy and moderation

- Pending submissions are not shown in the public library. The uploader's email and review notes are only shown in the owner community studio.
- Uploaded files are stored in a private Supabase Storage bucket. The app creates time-limited signed links for inspection/viewing.
- Public comments display the contributor's chosen Google profile name, not their email. Email remains owner-only.
- Site feedback is private to the owner; the contact email is optional.
- Anonymous ratings use a random per-session voter token and a database uniqueness constraint. This discourages repeated ratings within the same browser session, but it is not strong identity-level anti-fraud protection: clearing browser/session data or switching devices can produce another token. A production hardening pass can add CAPTCHA/rate limiting and a durable first-party browser identifier.
- A contributor's copyright declaration is not legal proof. The owner should inspect source, licence and permission before publication. If rights are unclear, reject or request clarification.

## Run locally

Install dependencies, configure `.streamlit/secrets.toml` using the example, then run:

```powershell
python -m pip install -r requirements.txt
python -m streamlit run app.py
```

Google OAuth redirect URI must match the local callback URL during local testing; use a separate Google OAuth client for localhost if needed.

## Existing data

The included `data/ta2_terms.json` and `source_data/TA2_all_7113_records.json` preserve the 7,113-record anatomy dictionary. Copy your existing `data/owner_auth.json`, `data/site_settings.json`, and any existing `assets/` uploads into the deployed persistent storage as part of migration. Do not overwrite your live user data with the sample package.
