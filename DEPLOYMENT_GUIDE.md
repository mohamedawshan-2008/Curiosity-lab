# Curiosity Lab — Streamlit Community Cloud deployment

## 1. Deploy the application

- Repository: `mohamedawshan-2008/curiosity-lab`
- Branch: use the reviewed deployment branch, not `main`, until testing is complete.
- Main file: `app.py`
- App URL: `https://curiosity-lab-awshan.streamlit.app`

## 2. Configure Google sign-in

The owner studio no longer has a first-visitor Owner ID/password setup. It uses Streamlit's Google OpenID Connect sign-in and checks the signed-in email against a private allowlist. A visitor cannot create or claim the owner account.

Create a Google OAuth 2.0 Client ID of type **Web application**. Add this exact authorized redirect URI in Google Cloud Console:

`https://curiosity-lab-awshan.streamlit.app/oauth2callback`

In Streamlit Community Cloud, open the app's **Settings → Secrets** and add values based on `.streamlit/secrets.toml.example`. Replace the placeholders with your own credentials. Set `owner_emails` to the Google account email that should own the site. Do not share the client secret or Supabase service-role key in chat, GitHub, screenshots, or public files.

The required secret sections are:

- `[auth]`: the exact callback URL and a long random cookie secret.
- `[auth.google]`: Google OAuth client ID, client secret and Google discovery URL.
- `[curiosity_lab]`: `owner_emails` allowlist.
- `[supabase]`: project URL and service-role key.

The service-role key is privileged. It must remain in Streamlit's server-side secrets and must never be placed in browser code.

## 3. Owner access

Open **Owner login / studio** and choose **Continue with Google**. Only an email listed in `[curiosity_lab].owner_emails` can enter. The **Owner community studio** uses the same allowlist. Other Google accounts are denied. To sign out, use the owner logout control.

## 4. Supabase

Run `supabase_schema.sql` in the Supabase SQL editor. The community tables have Row Level Security enabled. This application accesses them from the server with the service-role key, so owner-only operations must remain behind the server-side Google email checks. Never expose the key to the browser.

## 5. Important data-persistence limitation

The community submissions, ratings, comments and website feedback are stored in Supabase. The anatomical dictionary, owner-edited learning-library records, study materials, design settings and uploaded owner illustrations in this version still use local project files. Streamlit Community Cloud's local filesystem is not a reliable permanent database: edits or uploads made after deployment may be lost on app replacement/rebuild or instance restart. Back up these files and do not treat local writes as durable. Before relying on live editing, migrate these owner-managed records and files to persistent Supabase database/storage.

The ZIP does not include the local `assets/owner_uploads` folder. If you have illustrations or uploaded owner files there, keep a separate backup; they are not in this package.

## 6. Pre-launch checklist

- [ ] Deploy a reviewed branch, not `main`.
- [ ] Add Streamlit secrets privately.
- [ ] Verify Google sign-in with the owner account.
- [ ] Verify a different Google account cannot open either owner studio.
- [ ] Verify anonymous visitors can browse only published community content.
- [ ] Test contribution, rating, comment and feedback workflows.
- [ ] Keep an independent backup of the anatomy data and owner uploads.
- [ ] Complete persistent storage migration before depending on live owner edits.
