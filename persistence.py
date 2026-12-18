"""Persistent owner-managed Curiosity Lab content and private assets."""
from __future__ import annotations

import json
import mimetypes
from datetime import datetime, timezone
import re
import secrets
from pathlib import Path

import streamlit as st

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
CONTENT_FILES = {
    "ta2_terms": DATA_DIR / "ta2_terms.json",
    "learning_terms": DATA_DIR / "terms.json",
    "study_materials": DATA_DIR / "study_materials.json",
    "site_settings": DATA_DIR / "site_settings.json",
}
OWNER_BUCKET = "owner-assets"


@st.cache_resource
def _client():
    try:
        from community import get_client
        return get_client()
    except Exception:
        return None


@st.cache_data(ttl=30, show_spinner=False)
def _load_content_cached(content_key: str, default_json: str):
    default = json.loads(default_json)
    client = _client()
    if client is None:
        path = CONTENT_FILES.get(content_key)
        if path and path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return default

    try:
        response = (
            client.table("app_content")
            .select("content_value")
            .eq("content_key", content_key)
            .limit(1)
            .execute()
        )
        rows = response.data or []
        if rows:
            return rows[0]["content_value"]

        # Seed a missing database row exactly once from the bundled starter data.
        # An existing database row is always authoritative and is never overwritten.
        path = CONTENT_FILES.get(content_key)
        seed = default
        if path and path.exists():
            try:
                seed = json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                seed = default
        client.table("app_content").upsert({
            "content_key": content_key,
            "content_value": seed,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
        return seed
    except Exception:
        # Keep the public site readable during a temporary database outage.
        path = CONTENT_FILES.get(content_key)
        if path and path.exists():
            try:
                return json.loads(path.read_text(encoding="utf-8"))
            except Exception:
                pass
        return default


def load_content(content_key: str, default):
    return _load_content_cached(content_key, json.dumps(default, ensure_ascii=False))


def save_content(content_key: str, value):
    """Persist an owner-managed JSON value; local file is only a fallback."""
    client = _client()
    if client is not None:
        client.table("app_content").upsert({
            "content_key": content_key,
            "content_value": value,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        }).execute()
        _load_content_cached.clear()
        return

    path = CONTENT_FILES.get(content_key)
    if path is None:
        raise RuntimeError(f"Unknown Curiosity Lab content key: {content_key}")
    path.parent.mkdir(parents=True, exist_ok=True)
    temp = Path(str(path) + ".tmp")
    temp.write_text(json.dumps(value, ensure_ascii=False, indent=2), encoding="utf-8")
    temp.replace(path)
    _load_content_cached.clear()


def upload_owner_asset(uploaded_file, folder: str) -> str:
    """Upload a private owner asset and return its stable storage:// path."""
    client = _client()
    if client is None:
        raise RuntimeError("Supabase is not configured; owner uploads cannot be stored persistently.")
    safe_name = re.sub(r"[^A-Za-z0-9_.-]+", "_", Path(uploaded_file.name).name).strip("._")
    safe_name = (safe_name or "upload.bin")[:100]
    payload = uploaded_file.getvalue()
    if len(payload) > 50 * 1024 * 1024:
        raise RuntimeError("The selected file exceeds the 50 MB storage limit.")
    object_path = f"{folder.strip('/')}/{secrets.token_hex(8)}_{safe_name}"
    mime_type = mimetypes.guess_type(safe_name)[0] or "application/octet-stream"
    client.storage.from_(OWNER_BUCKET).upload(
        object_path,
        payload,
        file_options={"content-type": mime_type, "upsert": "false"},
    )
    return f"storage://{object_path}"


def owner_asset_url(stored_value: str, expires_in: int = 3600):
    """Return a short-lived URL for private storage assets, or a legacy value."""
    if not stored_value or not stored_value.startswith("storage://"):
        return stored_value
    client = _client()
    if client is None:
        return None
    object_path = stored_value[len("storage://"):]
    try:
        result = client.storage.from_(OWNER_BUCKET).create_signed_url(object_path, expires_in)
        return result.get("signedURL") or result.get("signedUrl")
    except Exception:
        return None


def owner_asset_bytes(stored_value: str):
    """Download a private owner asset for Streamlit's download button."""
    if not stored_value or not stored_value.startswith("storage://"):
        return None
    client = _client()
    if client is None:
        return None
    object_path = stored_value[len("storage://"):]
    return client.storage.from_(OWNER_BUCKET).download(object_path)


def persistence_status():
    """Check whether the persistent content table is reachable."""
    client = _client()
    if client is None:
        return False, "Supabase credentials are not configured."
    try:
        client.table("app_content").select("content_key").limit(1).execute()
        return True, "Supabase persistent storage is connected."
    except Exception as exc:
        return False, f"Supabase content storage is not reachable: {exc}"
