# Curiosity Lab — deployment and persistent storage

## 1. Deployment target

- Repository: `mohamedawshan-2008/curiosity-lab`
- Branch: `supabase-persistence` for review and testing; do not deploy `main` until testing is complete.
- Main file: `app.py`
- App URL: `https://curiosity-lab-awshan.streamlit.app`

## 2. Google sign-in and owner access

The owner studio uses Streamlit OpenID Connect sign-in. There is no public first-time owner registration, Owner ID/password setup, or recovery-code login.

In Google Cloud Console, create a Google OAuth client of type **Web application** and add this exact authorized redirect URI:

`https://curiosity-lab-awshan.streamlit.app/oauth2callback`

In Streamlit Community Cloud, open the app's **Settings → Secrets** and enter the values from `.streamlit/secrets.toml.example`. The app uses the named provider `[auth.google]`, so the code calls `st.login("google")`.

Required private sections:
- `[auth]`: redirect URI and long random cookie secret.
- `[auth.google]`: Google OAuth client ID, client secret and discovery URL.
- `[curiosity_lab]`: owner email allowlist.
- `[supabase]`: Supabase project URL and service-role key.

Never commit or share OAuth secrets or the Supabase service-role key. Put them only in Streamlit's private Secrets interface. The service-role key bypasses Row Level Security and must remain server-side.

## 3. Supabase setup and persistent data

Run `supabase_schema.sql` in the Supabase SQL Editor. It creates the community tables, the `app_content` table, and the private `owner-assets` storage bucket. The SQL is designed to be safe to run again.

The app uses the `app_content` table for:
- `ta2_terms`: the 7,113-record anatomical dictionary.
- `learning_terms`: the public Learning Library glossary.
- `study_materials`: owner-managed study materials and their storage paths.
- `site_settings`: site-wide appearance and layout settings.

At first startup, if one of these keys is absent from `app_content`, the app seeds it from the bundled starter JSON (or built-in default settings). Once a database row exists, Supabase is authoritative; a later deployment will not overwrite it with the bundled files.

Owner-uploaded anatomy illustrations and study files are uploaded to the private `owner-assets` bucket. The database stores their storage paths, not local filesystem paths. The app creates short-lived signed URLs when it needs to display or serve a file.

Community submissions, ratings, comments and website feedback continue using the existing community tables and the private `community-submissions` bucket.

## 4. Owner permissions

Open **Owner login / studio** and choose **Continue with Google**. Only an email listed in `[curiosity_lab].owner_emails` can enter the owner studio. The Owner Community Studio uses the same allowlist. Other Google accounts are denied.

## 5. Important operating notes

- The app uses the Supabase service-role key only on the server. Do not expose it in client-side code.
- The `app_content` table has Row Level Security enabled and no access is granted to `anon` or `authenticated`; server-side service-role requests are used.
- The `owner-assets` bucket is private. Access is mediated by the server and short-lived signed URLs.
- Keep periodic downloadable backups of the anatomical dictionary and study materials. Persistent storage is not a substitute for backups.
- The ZIP contains the original 7,113 anatomy records. It does not include any separately uploaded image folders from an earlier local installation.

## 6. Pre-launch checklist

- [ ] Review the `supabase-persistence` branch.
- [ ] Confirm the `app_content` table and private `owner-assets` bucket exist.
- [ ] Add Streamlit secrets privately.
- [ ] Deploy the review branch only after the source changes are committed.
- [ ] Verify Google sign-in with the owner account.
- [ ] Verify a different Google account cannot access either owner studio.
- [ ] Confirm the dashboard reports 7,113 anatomical records.
- [ ] Edit a test record, restart/reload the app, and confirm the edit remains.
- [ ] Upload a test illustration and study file; confirm they remain available after restart.
- [ ] Test contribution, rating, comment and feedback workflows.
- [ ] Keep independent backups.
