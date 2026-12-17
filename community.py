"""Community contribution, publication, ratings, comments and feedback workflows.

All database/storage operations are server-side through the Supabase service key.
Never expose that key to a browser or commit it to source control.
"""
from __future__ import annotations
import re
import uuid
from datetime import datetime, timezone
from urllib.parse import quote
import streamlit as st

BUCKET = "community-submissions"


def get_client():
    try:
        from supabase import create_client
        url = st.secrets.get("supabase", {}).get("url", "")
        key = st.secrets.get("supabase", {}).get("service_role_key", "")
        if not url or not key:
            return None
        return create_client(url, key)
    except Exception:
        return None


def google_user():
    try:
        if not st.user.is_logged_in:
            return None
        email = str(st.user.email or "").strip().lower()
        if not email:
            return None
        return {"email": email, "name": str(getattr(st.user, "name", "") or email.split("@")[0])}
    except Exception:
        return None


def owner_allowed():
    user = google_user()
    if not user:
        return False
    try:
        allowed = st.secrets.get("curiosity_lab", {}).get("owner_emails", [])
        return user["email"] in [str(x).strip().lower() for x in allowed]
    except Exception:
        return False


def _client_or_message():
    client = get_client()
    if client is None:
        st.error("The community service is not configured yet. The owner must add the Supabase settings and Google sign-in configuration before this feature can accept submissions.")
    return client


def _signed_file(client, path):
    if not path:
        return None
    try:
        result = client.storage.from_(BUCKET).create_signed_url(path, 60 * 60 * 24 * 365)
        return result.get("signedURL") or result.get("signedUrl")
    except Exception:
        return None


def _safe_filename(name):
    base = re.sub(r"[^A-Za-z0-9_.-]+", "_", name).strip("._") or "upload.bin"
    return base[:100]


def render_contribution_page():
    st.title("Community contributions")
    st.write("Share your original study notes, explanations, diagrams, presentations and other educational resources with the Curiosity Lab community.")
    st.info("Submissions are private until reviewed and approved by the Curiosity Lab owner. Uploading does not guarantee publication.")
    user = google_user()
    if not user:
        st.subheader("Sign in to contribute")
        st.write("A Google account is required to submit material. Browsing published materials does not require an account.")
        if st.button("Continue with Google", type="primary", key="community_google_login"):
            st.login("google")
        return
    client = _client_or_message()
    if client is None:
        return
    st.success(f"Signed in as {user['email']}")
    with st.form("community_submission_form"):
        title = st.text_input("Content title", max_chars=160)
        author = st.text_input("Author / uploader name", value=user["name"], max_chars=100, help="This is the name displayed publicly if your submission is approved.")
        description = st.text_area("Description", height=120, max_chars=3000, help="Explain what the resource teaches and who may find it useful.")
        category = st.selectbox("Category", ["Anatomy", "Biology", "Medicine", "Physics", "Chemistry", "Mathematics", "Other"])
        source_url = st.text_input("Original source URL (if applicable)", placeholder="https://...")
        licence = st.selectbox("Copyright / permission status", ["I created this content myself", "Public domain", "Creative Commons licence", "I have written permission", "Other / unsure"])
        permission = st.checkbox("I have the right to submit this material, and I have identified third-party sources and licences where applicable.")
        upload = st.file_uploader("Upload your content", type=["pdf", "docx", "pptx", "txt", "md", "png", "jpg", "jpeg", "webp", "mp4"])
        external_url = st.text_input("Optional video or online resource URL")
        submitted = st.form_submit_button("Submit for private review", type="primary")
    if submitted:
        if not title.strip() or not author.strip() or not description.strip():
            st.error("Please provide a title, author/uploader name and description.")
        elif not permission:
            st.error("Please confirm that you have the right to submit this material.")
        elif not upload and not external_url.strip():
            st.error("Upload a file or provide an online resource URL.")
        else:
            try:
                file_path = None
                if upload:
                    file_path = f"pending/{uuid.uuid4().hex}_{_safe_filename(upload.name)}"
                    client.storage.from_(BUCKET).upload(file_path, upload.getvalue(), file_options={"content-type": upload.type or "application/octet-stream", "upsert": "false"})
                payload = {"title": title.strip(), "author_name": author.strip(), "description": description.strip(), "category": category, "source_url": source_url.strip(), "licence_status": licence, "external_url": external_url.strip(), "file_path": file_path, "uploader_email": user["email"], "status": "pending"}
                client.table("community_submissions").insert(payload).execute()
                st.success("Your submission has been sent for private review. It is not visible to the public unless the owner approves it.")
            except Exception as exc:
                st.error(f"Submission could not be saved: {exc}")


def render_community_library():
    st.title("Community learning library")
    st.warning("**Important notice:** These materials are submitted by independent contributors. Curiosity Lab does not guarantee the accuracy, completeness or reliability of every submission. Please evaluate information carefully and consult trusted educational sources where appropriate. Contributors' views do not necessarily represent Curiosity Lab.")
    client = _client_or_message()
    if client is None:
        return
    try:
        rows = client.table("community_submissions").select("id,title,author_name,description,category,source_url,external_url,file_path,created_at").eq("status", "published").order("created_at", desc=True).execute().data or []
    except Exception as exc:
        st.error(f"Published materials could not be loaded: {exc}")
        return
    if not rows:
        st.info("No community contributions have been published yet. Approved student contributions will appear here.")
        return
    viewer = google_user()
    for row in rows:
        cid = row["id"]
        with st.container(border=True):
            st.subheader(row["title"])
            st.caption(f"By {row.get('author_name') or 'Contributor'} · {row.get('category') or 'General'} · {str(row.get('created_at',''))[:10]}")
            st.write(row.get("description", ""))
            if row.get("source_url"):
                st.caption("Source: " + row["source_url"])
            if row.get("external_url"):
                st.markdown(f"[Open learning resource]({row['external_url']})")
            signed = _signed_file(client, row.get("file_path"))
            if signed:
                st.markdown(f"[View / download submitted file]({signed})")
            try:
                rating_rows = client.table("community_ratings").select("rating").eq("submission_id", cid).execute().data or []
                if rating_rows:
                    avg = sum(int(x["rating"]) for x in rating_rows) / len(rating_rows)
                    st.caption(f"⭐ {avg:.1f}/5 · {len(rating_rows)} rating(s)")
            except Exception:
                pass
            voter = st.session_state.setdefault("cl_anon_voter", str(uuid.uuid4()))
            with st.form(f"rate_{cid}"):
                rating = st.select_slider("Your rating (anonymous)", options=[1, 2, 3, 4, 5], value=5)
                rate_submit = st.form_submit_button("Submit rating")
            if rate_submit:
                try:
                    client.table("community_ratings").upsert({"submission_id": cid, "voter_token": voter, "rating": int(rating)}, on_conflict="submission_id,voter_token").execute()
                    st.success("Rating saved. Thank you!")
                except Exception as exc:
                    st.error(f"Rating could not be saved: {exc}")
            try:
                comments = client.table("community_comments").select("comment_text,created_at,display_name").eq("submission_id", cid).eq("is_visible", True).order("created_at").execute().data or []
                with st.expander(f"Comments ({len(comments)})"):
                    for comment in comments:
                        st.markdown(f"**{comment.get('display_name') or 'Viewer'}** · {str(comment.get('created_at',''))[:10]}")
                        st.write(comment.get("comment_text", ""))
                    if not viewer:
                        st.caption("Sign in with Google to leave a comment.")
                        if st.button("Sign in to comment", key=f"comment_login_{cid}"):
                            st.login("google")
                    else:
                        with st.form(f"comment_form_{cid}"):
                            comment_text = st.text_area("Add a comment", max_chars=2000)
                            comment_submit = st.form_submit_button("Post comment")
                        if comment_submit:
                            if comment_text.strip():
                                client.table("community_comments").insert({"submission_id": cid, "comment_text": comment_text.strip(), "display_name": viewer["name"], "commenter_email": viewer["email"], "is_visible": True}).execute()
                                st.success("Comment posted. It may be hidden by the owner if it violates the community rules.")
                                st.rerun()
                            else:
                                st.warning("Write a comment first.")
            except Exception as exc:
                st.caption(f"Comments are temporarily unavailable: {exc}")


def render_site_feedback():
    st.title("Website feedback")
    st.write("Your opinions help us improve Curiosity Lab. Tell us what works, what is confusing and what you would like to see next.")
    client = _client_or_message()
    if client is None:
        return
    user = google_user()
    with st.form("site_feedback_form"):
        rating = st.select_slider("How would you rate Curiosity Lab?", options=[1, 2, 3, 4, 5], value=4)
        topic = st.selectbox("Feedback topic", ["General experience", "Dictionary", "Learning materials", "Community library", "Design / accessibility", "Bug or technical problem", "Feature suggestion"])
        message = st.text_area("Your feedback", height=150, max_chars=4000)
        contact_email = st.text_input("Email (optional, if you would like a reply)", value=user["email"] if user else "")
        send = st.form_submit_button("Send feedback", type="primary")
    if send:
        if not message.strip():
            st.error("Please write your feedback before sending.")
        else:
            try:
                client.table("site_feedback").insert({"rating": int(rating), "topic": topic, "message": message.strip(), "contact_email": contact_email.strip() or None}).execute()
                st.success("Thank you! Your feedback has been sent privately to the Curiosity Lab team.")
            except Exception as exc:
                st.error(f"Feedback could not be sent: {exc}")


def render_owner_community():
    if not owner_allowed():
        st.error("This private page is available only to the configured Curiosity Lab owner Google account.")
        if not google_user():
            if st.button("Owner sign in with Google", type="primary"):
                st.login("google")
        return
    client = _client_or_message()
    if client is None:
        return
    st.title("Owner · Community control room")
    st.caption("Pending submissions and private feedback are visible only to the configured owner account.")
    tab_pending, tab_published, tab_comments, tab_feedback = st.tabs(["Pending submissions", "Published content", "Comments & reports", "Website feedback"])
    with tab_pending:
        rows = client.table("community_submissions").select("*").eq("status", "pending").order("created_at").execute().data or []
        st.metric("Waiting for review", len(rows))
        for row in rows:
            with st.container(border=True):
                st.subheader(row.get("title", "Untitled"))
                st.caption(f"Uploader: {row.get('author_name')} · {row.get('uploader_email')} · {row.get('created_at')}")
                st.write(row.get("description", ""))
                st.write(f"Category: {row.get('category')} · Rights declaration: {row.get('licence_status')}")
                if row.get("source_url"):
                    st.markdown(f"[Original source]({row['source_url']})")
                if row.get("external_url"):
                    st.markdown(f"[Open submitted resource]({row['external_url']})")
                signed = _signed_file(client, row.get("file_path"))
                if signed:
                    st.markdown(f"[Privately inspect uploaded file]({signed})")
                if row.get("uploader_email"):
                    subject = quote("Curiosity Lab submission: " + row.get("title", ""))
                    body = quote("Hello " + row.get("author_name", "") + ",\n\nI reviewed your submission to Curiosity Lab and would like to discuss a few points.\n\n")
                    st.link_button("Email uploader", f"mailto:{row['uploader_email']}?subject={subject}&body={body}")
                note = st.text_area("Private review note (owner only)", key=f"review_note_{row['id']}")
                col1, col2 = st.columns(2)
                if col1.button("Approve & publish", key=f"approve_{row['id']}", type="primary"):
                    client.table("community_submissions").update({"status": "published", "owner_note": note, "reviewed_at": datetime.now(timezone.utc).isoformat()}).eq("id", row["id"]).execute()
                    st.success("Published."); st.rerun()
                if col2.button("Reject submission", key=f"reject_{row['id']}"):
                    client.table("community_submissions").update({"status": "rejected", "owner_note": note, "reviewed_at": datetime.now(timezone.utc).isoformat()}).eq("id", row["id"]).execute()
                    st.warning("Rejected and kept out of public view."); st.rerun()
    with tab_published:
        rows = client.table("community_submissions").select("*").eq("status", "published").order("created_at", desc=True).execute().data or []
        for row in rows:
            with st.container(border=True):
                st.markdown(f"**{row.get('title')}** · {row.get('author_name')}")
                st.caption(row.get("description", ""))
                if st.button("Unpublish", key=f"unpublish_{row['id']}"):
                    client.table("community_submissions").update({"status": "unpublished"}).eq("id", row["id"]).execute(); st.rerun()
    with tab_comments:
        comments = client.table("community_comments").select("*").order("created_at", desc=True).limit(300).execute().data or []
        for comment in comments:
            with st.container(border=True):
                st.caption(f"{comment.get('display_name')} · {comment.get('commenter_email')} · {comment.get('created_at')}")
                st.write(comment.get("comment_text", ""))
                if comment.get("is_visible", True):
                    if st.button("Hide comment", key=f"hide_comment_{comment['id']}"):
                        client.table("community_comments").update({"is_visible": False}).eq("id", comment["id"]).execute(); st.rerun()
                else:
                    if st.button("Restore comment", key=f"restore_comment_{comment['id']}"):
                        client.table("community_comments").update({"is_visible": True}).eq("id", comment["id"]).execute(); st.rerun()
    with tab_feedback:
        feedback = client.table("site_feedback").select("*").order("created_at", desc=True).limit(500).execute().data or []
        st.metric("Feedback entries", len(feedback))
        for item in feedback:
            with st.container(border=True):
                st.caption(f"{item.get('topic')} · {item.get('rating')}/5 · {item.get('created_at')}")
                st.write(item.get("message", ""))
                if item.get("contact_email"):
                    st.write("Contact: " + item["contact_email"])
                st.caption("Status: " + item.get("status", "new"))
                if item.get("status", "new") != "reviewed":
                    if st.button("Mark reviewed", key=f"feedback_review_{item['id']}"):
                        client.table("site_feedback").update({"status": "reviewed"}).eq("id", item["id"]).execute(); st.rerun()
