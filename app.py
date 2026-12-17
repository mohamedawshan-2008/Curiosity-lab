import csv
import io
import json
import hashlib
import hmac
import secrets
import shutil
import re
from pathlib import Path

import streamlit as st
from community import (render_contribution_page, render_community_library, render_site_feedback, render_owner_community)

st.set_page_config(
    page_title="Curiosity Lab | Learn Science",
    page_icon="🔬",
    layout="wide",
    initial_sidebar_state="expanded",
)

BASE_DIR = Path(__file__).parent
DATA_DIR = BASE_DIR / "data"
DATA_FILE = DATA_DIR / "terms.json"
TA2_FILE = DATA_DIR / "ta2_terms.json"

AUTH_FILE = DATA_DIR / "owner_auth.json"
SETTINGS_FILE = DATA_DIR / "site_settings.json"
MATERIALS_FILE = DATA_DIR / "study_materials.json"
IMAGE_DIR = BASE_DIR / "assets" / "owner_uploads"
PBKDF2_ITERATIONS = 310_000

DEFAULT_SETTINGS = {
    "background": "#F7FAFC", "surface": "#FFFFFF", "text": "#243746",
    "heading": "#174C4B", "accent": "#176B68", "border": "#D8E3E8",
    "sidebar_background": "#EEF5F4", "sidebar_text": "#21495B",
    "link": "#176B68", "button_background": "#176B68", "button_text": "#FFFFFF",
    "font_family": "Arial", "body_size": 16, "heading_size": 30,
    "h2_size": 25, "h3_size": 20, "small_size": 13,
    "button_size": 15, "input_size": 15,
    "box_radius": 16, "box_padding": 18, "content_width": 1160,
}

def read_json(path, default):
    try:
        with Path(path).open('r', encoding='utf-8') as f:
            return json.load(f)
    except (FileNotFoundError, json.JSONDecodeError, OSError):
        return default

def write_json(path, value):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    temp = Path(str(path) + '.tmp')
    with temp.open('w', encoding='utf-8') as f:
        json.dump(value, f, ensure_ascii=False, indent=2)
    temp.replace(path)

def password_hash(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, PBKDF2_ITERATIONS)
    return {'salt': salt.hex(), 'hash': digest.hex(), 'iterations': PBKDF2_ITERATIONS}

def password_matches(password, stored):
    try:
        salt = bytes.fromhex(stored['salt'])
        digest = hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, int(stored.get('iterations', PBKDF2_ITERATIONS)))
        return hmac.compare_digest(digest.hex(), stored['hash'])
    except (KeyError, ValueError, TypeError):
        return False

def make_recovery_code():
    # Human-readable, high-entropy one-time display code; only its hash is stored.
    return '-'.join(secrets.token_hex(2).upper() for _ in range(6))

def auth_record():
    return read_json(AUTH_FILE, {})

def is_owner():
    return bool(st.session_state.get('cl_owner_authenticated'))


@st.cache_data
def load_json_file(path_string):
    path = Path(path_string)
    if not path.exists():
        return []
    with path.open("r", encoding="utf-8") as f:
        return json.load(f)

def save_ta2_terms(items):
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with TA2_FILE.open("w", encoding="utf-8") as f:
        json.dump(items, f, ensure_ascii=False, indent=2)
    load_json_file.clear()

def as_list(value):
    if value is None or value == "":
        return []
    if isinstance(value, list):
        return [str(x).strip() for x in value if str(x).strip()]
    if isinstance(value, str):
        return [x.strip() for x in value.split(";") if x.strip()]
    return [str(value).strip()]

def normalize_record(record):
    """Normalize one uploaded TA2 JSON/CSV row into Curiosity Lab's schema."""
    item = dict(record)
    number = item.get("number", item.get("ta2_number", ""))
    try:
        number = int(number) if str(number).strip() else None
    except (TypeError, ValueError):
        number = None

    latin = str(item.get("latin_term", item.get("latin", ""))).strip()
    uk = str(item.get("uk_english", item.get("uk", ""))).strip()
    us = str(item.get("us_english", item.get("us", ""))).strip()
    if not latin:
        raise ValueError("A row is missing its Latin term.")
    if not uk and not us:
        raise ValueError(f"{latin}: provide at least a UK or US English equivalent.")

    return {
        "number": number,
        "latin_term": latin,
        "latin_synonyms": as_list(item.get("latin_synonyms", item.get("latin_synonym", []))),
        "uk_english": uk,
        "us_english": us,
        "english_synonyms": as_list(item.get("english_synonyms", item.get("english_synonym", []))),
        "other": str(item.get("other", "")).strip(),
        "chapter": str(item.get("chapter", "Caput I")).strip(),
        "chapter_title": str(item.get("chapter_title", "ANATOMIA GENERALIS")).strip(),
        "section": str(item.get("section", "Chapter 1")).strip(),
        "section_title": str(item.get("section_title", "GENERAL ANATOMY")).strip(),
        "category": str(item.get("category", "Unclassified")).strip(),
        "description": str(item.get("description", "")).strip(),
        "content_status": str(item.get("content_status", "not_started")).strip(),
        "image_url": str(item.get("image_url", "")).strip(),
        "image_caption": str(item.get("image_caption", "")).strip(),
        "image_alt": str(item.get("image_alt", "")).strip(),
        "image_source_url": str(item.get("image_source_url", "")).strip(),
        "image_credit": str(item.get("image_credit", "")).strip(),
        "image_license": str(item.get("image_license", "")).strip(),
        "endnotes": as_list(item.get("endnotes", [])),
        "source": str(item.get("source", "FIPAT. Terminologia Anatomica. 2nd ed. 2019.")).strip(),
        "source_page": int(item["source_page"]) if str(item.get("source_page", "")).strip().isdigit() else None,
    }

def parse_upload(uploaded_file):
    raw = uploaded_file.getvalue().decode("utf-8-sig")
    suffix = Path(uploaded_file.name).suffix.lower()
    if suffix == ".json":
        parsed = json.loads(raw)
        if isinstance(parsed, dict):
            parsed = parsed.get("terms", [])
        if not isinstance(parsed, list):
            raise ValueError("JSON must contain a list of term records or an object with a 'terms' list.")
        return [normalize_record(row) for row in parsed]
    if suffix == ".csv":
        reader = csv.DictReader(io.StringIO(raw))
        if not reader.fieldnames:
            raise ValueError("The CSV file needs a header row.")
        return [normalize_record(row) for row in reader]
    raise ValueError("Please upload a .json or .csv file.")

def searchable_text(item):
    fields = [
        item.get("latin_term", ""),
        " ".join(item.get("latin_synonyms", [])),
        item.get("uk_english", ""),
        item.get("us_english", ""),
        " ".join(item.get("english_synonyms", [])),
        item.get("other", ""),
        item.get("category", ""),
        item.get("description", ""),
    ]
    return " ".join(str(x) for x in fields).lower()

terms = load_json_file(str(DATA_FILE))
ta2_terms = load_json_file(str(TA2_FILE))

site_settings = read_json(SETTINGS_FILE, DEFAULT_SETTINGS.copy())
for _key, _value in DEFAULT_SETTINGS.items():
    site_settings.setdefault(_key, _value)
study_materials = read_json(MATERIALS_FILE, [])
owner_auth = auth_record()


st.markdown("""
<style>
    :root {
        --cl-teal: #176B68;
        --cl-deep: #123F46;
        --cl-mint: #DDF3E8;
        --cl-coral: #F28B70;
        --cl-gold: #F3C969;
        --cl-lilac: #DCD7FA;
    }
    .main .block-container {
        max-width: 1160px;
        padding-top: 1.6rem;
        padding-left: clamp(1rem, 4vw, 2.4rem);
        padding-right: clamp(1rem, 4vw, 2.4rem);
        padding-bottom: 3rem;
    }
    [data-testid="stSidebar"] {
        border-right: 1px solid rgba(80, 130, 120, .18);
    }
    [data-testid="stSidebar"] [data-testid="stRadio"] label {
        border-radius: 10px;
    }
    .hero {
        position: relative;
        overflow: hidden;
        padding: clamp(1.7rem, 4vw, 3.1rem);
        border-radius: 26px;
        background: linear-gradient(118deg, #123F46 0%, #176B68 55%, #65A99A 100%);
        color: #fff;
        margin: .3rem 0 1.6rem 0;
        box-shadow: 0 14px 34px rgba(22, 91, 83, .18);
    }
    .hero:after {
        content: "✦";
        position: absolute;
        right: 7%;
        top: -38px;
        font-size: clamp(8rem, 20vw, 15rem);
        line-height: 1;
        color: rgba(255,255,255,.10);
        transform: rotate(12deg);
        pointer-events: none;
    }
    .hero-kicker {
        display: inline-block;
        color: #173F43;
        background: #DDF3E8;
        padding: .38rem .75rem;
        border-radius: 99px;
        font-size: .78rem;
        font-weight: 750;
        letter-spacing: .08em;
        text-transform: uppercase;
        margin-bottom: .8rem;
    }
    .hero h1 { color: #fff !important; font-size: clamp(2.1rem, 5vw, 3.4rem); line-height: 1.08; margin: 0 0 .7rem 0; letter-spacing: -.035em; }
    .hero p { color: #EAF8F2 !important; font-size: clamp(1rem, 2vw, 1.18rem); max-width: 620px; margin: 0; line-height: 1.6; }
    .section-kicker { color: var(--cl-teal); font-size: .76rem; font-weight: 800; letter-spacing: .12em; text-transform: uppercase; margin-bottom: -.35rem; }
    .feature-card {
        min-height: 172px;
        padding: 1.15rem 1.2rem;
        border-radius: 18px;
        border: 1px solid rgba(68, 120, 108, .16);
        background: linear-gradient(145deg, rgba(255,255,255,.96), rgba(235,247,240,.92));
        box-shadow: 0 7px 20px rgba(28, 73, 65, .06);
        margin-bottom: .6rem;
    }
    .feature-card .feature-icon { font-size: 1.65rem; margin-bottom: .55rem; }
    .feature-card h3 { color: #174C4B !important; font-size: 1.06rem; margin: 0 0 .35rem 0; }
    .feature-card p { color: #496663 !important; font-size: .91rem; line-height: 1.48; margin: 0; }
    .callout {
        border-radius: 16px;
        padding: 1rem 1.2rem;
        background: linear-gradient(100deg, #FFF3D7, #FDE8DE);
        border: 1px solid rgba(199, 143, 74, .22);
        color: #684D32;
        margin: .7rem 0 1.1rem 0;
    }
    div[data-testid="stMetric"] {
        background: linear-gradient(145deg, rgba(221,243,232,.85), rgba(235,239,255,.78));
        padding: 14px 16px;
        border-radius: 16px;
        border: 1px solid rgba(64, 125, 111, .18);
    }
    div[data-testid="stMetric"] label,
    div[data-testid="stMetric"] [data-testid="stMetricValue"] { color: #174C4B !important; }
    div.stButton > button[kind="primary"] {
        background: linear-gradient(100deg, #176B68, #318F7D);
        border: 0;
        border-radius: 12px;
        color: white;
        font-weight: 700;
        box-shadow: 0 5px 14px rgba(23,107,104,.18);
    }
    div.stButton > button[kind="primary"]:hover { background: linear-gradient(100deg, #125653, #267766); border: 0; color: white; }
    [data-testid="stExpander"] { border-radius: 13px; border-color: rgba(80,130,120,.22); }
    [data-testid="stProgressBar"] > div > div { background: linear-gradient(90deg, #176B68, #F28B70); }
    .small-note { color: var(--text-color); opacity: .78; font-size: .85rem; }
    @media (prefers-color-scheme: dark) {
        .feature-card { background: linear-gradient(145deg, #203B3B, #263847); border-color: rgba(160,210,190,.18); }
        .feature-card h3 { color: #DDF3E8 !important; }
        .feature-card p { color: #D0E1DB !important; }
        div[data-testid="stMetric"] { background: linear-gradient(145deg, #203B3B, #29394A); }
        div[data-testid="stMetric"] label, div[data-testid="stMetric"] [data-testid="stMetricValue"] { color: #EAF8F2 !important; }
        .callout { background: linear-gradient(100deg, #4C402B, #503A35); color: #FFF0D6; }
    }

    /* Shared visual system: applies beyond the homepage */
    .main h1, .main h2, .main h3 {
        letter-spacing: -.025em;
    }
    .main h1 {
        color: #174C4B;
        font-weight: 850;
        margin-bottom: .35rem;
    }
    .main h2 { color: #1B5D59; font-weight: 780; }
    .main h3 { color: #28736B; font-weight: 740; }
    .main p, .main li { line-height: 1.65; }
    [data-testid="stTextInput"] input,
    [data-testid="stTextArea"] textarea,
    [data-testid="stNumberInput"] input {
        border-radius: 12px !important;
        border: 1px solid rgba(48,128,113,.28) !important;
        background: rgba(236,247,241,.72) !important;
        min-height: 2.8rem;
    }
    [data-testid="stSelectbox"] [data-baseweb="select"] > div,
    [data-testid="stMultiSelect"] [data-baseweb="select"] > div {
        border-radius: 12px !important;
        border-color: rgba(48,128,113,.3) !important;
    }
    [data-testid="stRadio"] > div {
        gap: .45rem;
    }
    [data-testid="stRadio"] label {
        border-radius: 999px;
        padding: .35rem .8rem;
        background: rgba(220,243,232,.58);
        border: 1px solid rgba(55,130,112,.16);
    }
    [data-testid="stExpander"] {
        background: linear-gradient(145deg, rgba(255,255,255,.92), rgba(235,247,242,.76));
        border: 1px solid rgba(67,139,121,.24) !important;
        border-radius: 16px !important;
        box-shadow: 0 5px 16px rgba(28,73,65,.045);
        margin-bottom: .55rem;
        overflow: hidden;
    }
    [data-testid="stExpander"] summary {
        color: #174C4B;
        font-weight: 720;
        padding: .25rem .15rem;
    }
    [data-testid="stExpander"] summary:hover {
        color: #D56F55;
    }
    [data-testid="stDataFrame"], [data-testid="stTable"] {
        border: 1px solid rgba(67,139,121,.2);
        border-radius: 14px;
        overflow: hidden;
    }
    [data-testid="stFileUploader"] section {
        background: linear-gradient(135deg, rgba(221,243,232,.75), rgba(239,233,255,.65));
        border: 1px dashed rgba(48,128,113,.45);
        border-radius: 16px;
        padding: 1rem;
    }
    [data-testid="stAlert"] {
        border-radius: 14px;
        border-width: 1px;
    }
    div[data-testid="stProgressBar"] {
        background: rgba(213,232,223,.8);
        border-radius: 999px;
        padding: 3px;
    }
    div[data-testid="stProgressBar"] > div > div {
        border-radius: 999px;
    }
    div.stButton > button, div.stDownloadButton > button {
        border-radius: 12px;
        min-height: 2.65rem;
        font-weight: 700;
        transition: transform .15s ease, box-shadow .15s ease;
    }
    div.stButton > button:hover, div.stDownloadButton > button:hover {
        transform: translateY(-1px);
        box-shadow: 0 6px 16px rgba(23,107,104,.15);
    }
    [data-testid="stSidebar"] {
        background: linear-gradient(180deg, rgba(222,243,233,.98), rgba(239,235,255,.94));
    }
    [data-testid="stSidebar"] h1 {
        color: #174C4B !important;
        font-weight: 850;
    }
    [data-testid="stSidebar"] [data-testid="stRadio"] label {
        border-radius: 11px;
        padding: .45rem .65rem;
        margin: .12rem 0;
        background: rgba(255,255,255,.48);
        border: 1px solid rgba(62,130,113,.12);
    }
    .dictionary-intro {
        padding: 1rem 1.15rem;
        border-radius: 16px;
        background: linear-gradient(105deg, #E2F5EB, #EAE8FF 68%, #FFF0E7);
        border: 1px solid rgba(82,139,128,.16);
        margin: .6rem 0 1rem;
        color: #315D58;
    }
    .term-chip {
        display: inline-block;
        padding: .22rem .6rem;
        border-radius: 99px;
        background: #E4F3EC;
        color: #23675E;
        font-size: .76rem;
        font-weight: 750;
        margin: .1rem .15rem .1rem 0;
    }
    @media (prefers-color-scheme: dark) {
        .main h1, .main h2, .main h3 { color: #DDF3E8 !important; }
        [data-testid="stTextInput"] input,
        [data-testid="stTextArea"] textarea,
        [data-testid="stNumberInput"] input {
            background: #20383A !important;
            color: #F0F7F4 !important;
            border-color: rgba(160,210,190,.28) !important;
        }
        [data-testid="stRadio"] label {
            background: rgba(38,68,65,.72);
            border-color: rgba(160,210,190,.18);
        }
        [data-testid="stExpander"] {
            background: linear-gradient(145deg, #203B3B, #263847);
            border-color: rgba(160,210,190,.2) !important;
        }
        [data-testid="stExpander"] summary { color: #EAF8F2; }
        [data-testid="stSidebar"] {
            background: linear-gradient(180deg, #1A3336, #252C43);
        }
        [data-testid="stSidebar"] h1 { color: #DDF3E8 !important; }
        [data-testid="stSidebar"] [data-testid="stRadio"] label {
            background: rgba(255,255,255,.055);
            color: #EAF8F2;
            border-color: rgba(160,210,190,.12);
        }
        .dictionary-intro {
            background: linear-gradient(105deg, #203D3B, #30314D 68%, #493A38);
            color: #EAF8F2;
            border-color: rgba(160,210,190,.18);
        }
        .term-chip { background: #294C45; color: #DDF3E8; }
        [data-testid="stFileUploader"] section {
            background: linear-gradient(135deg, #203B3B, #30314D);
        }
    }

    @media (max-width: 640px) {
        .main .block-container { padding-top: .8rem; }
        .hero { border-radius: 20px; }
        .feature-card { min-height: 0; }
    }

    /* Bright discovery palette: colourful, light, and readable across every page */
    :root {
      --cl-teal: #087F8C;
      --cl-deep: #164E63;
      --cl-mint: #D9FFF0;
      --cl-coral: #FF8066;
      --cl-gold: #FFD166;
      --cl-lilac: #E6D9FF;
    }
    .main .block-container {
      background: radial-gradient(ellipse at 5% 0%, rgba(255,214,232,.40), transparent 32%),
                  radial-gradient(ellipse at 95% 8%, rgba(185,236,255,.43), transparent 30%);
      border-radius: 24px;
    }
    .hero {
      background: linear-gradient(112deg, #087F8C 0%, #22A6A1 43%, #6B78D6 76%, #A46BD8 100%);
      box-shadow: 0 18px 38px rgba(39,117,157,.22);
    }
    .hero-kicker { background: #FFF0B8; color: #664A00; }
    .feature-card {
      background: linear-gradient(145deg, #FFFFFF 0%, #E8FBFF 48%, #F4ECFF 100%);
      border: 1px solid rgba(73,155,190,.22);
      box-shadow: 0 10px 24px rgba(48,107,145,.10);
    }
    .feature-card:nth-child(2n) { background: linear-gradient(145deg, #FFFFFF, #FFF0E9 55%, #FFF7D9); }
    .feature-card h3 { color: #155A78 !important; }
    .feature-card p { color: #466474 !important; }
    .callout { background: linear-gradient(100deg, #FFF0B8, #FFE2D8 55%, #F2E5FF); border-color: #F5C9A9; color: #68462F; }
    div[data-testid="stMetric"] { background: linear-gradient(135deg, #E1FFF2, #E3F5FF 55%, #F0E8FF); border-color: rgba(65,143,175,.22); }
    div.stButton > button[kind="primary"] { background: linear-gradient(100deg, #078B91, #4778D8 58%, #9566D5); }
    div.stButton > button[kind="primary"]:hover { background: linear-gradient(100deg, #08727A, #3D64BB 58%, #8053BD); }
    .main h1 { color: #155A78 !important; }
    .main h2 { color: #147C83 !important; }
    .main h3 { color: #5269B8 !important; }
    [data-testid="stSidebar"] { background: linear-gradient(180deg, #D9FFF1 0%, #DDF4FF 48%, #F0E5FF 100%); }
    [data-testid="stSidebar"] h1 { color: #155A78 !important; }
    [data-testid="stSidebar"] [data-testid="stRadio"] label { background: rgba(255,255,255,.76); border-color: rgba(64,133,174,.18); }
    .dictionary-intro { background: linear-gradient(105deg, #D9FFF1, #DFF4FF 48%, #F0E5FF 78%, #FFF0E5); color: #285D70; }
    .term-chip { background: #DDF4FF; color: #17617B; }
    [data-testid="stExpander"] { background: linear-gradient(145deg, #FFFFFF, #F1FAFF 70%, #F8F1FF); border-color: rgba(76,146,183,.25) !important; }
    [data-testid="stExpander"] summary { color: #175F7A; }
    [data-testid="stTextInput"] input, [data-testid="stTextArea"] textarea, [data-testid="stNumberInput"] input { background: #F2FBFF !important; }
    [data-testid="stFileUploader"] section { background: linear-gradient(135deg, #E0FFF3, #E5F4FF 55%, #F2E9FF); }
    /* Keep the requested bright learning palette consistent even if the device uses dark mode. */
    :root { color-scheme: light; }
    .main, .main p, .main li, .main label { color: #36576A; }
    [data-testid="stSidebar"] { color: #36576A; }
    [data-testid="stSidebar"] label { color: #245A70 !important; }
    [data-testid="stTextInput"] input, [data-testid="stTextArea"] textarea,
    [data-testid="stNumberInput"] input { color: #234F65 !important; }
    /* v0.5: enforce readable contrast across Streamlit widgets and custom cards. */
    .stApp, .main, [data-testid="stAppViewContainer"] {
        color: #173B4A !important;
    }
    .main p, .main li, .main label, .main span, .main small,
    .main [data-testid="stMarkdownContainer"],
    .main [data-testid="stCaptionContainer"] {
        color: #294B5A;
    }
    .main h1 { color: #124D68 !important; }
    .main h2 { color: #116C73 !important; }
    .main h3, .main h4 { color: #3F559E !important; }
    .main a { color: #075F9B !important; text-decoration: underline; }
    [data-testid="stSidebar"], [data-testid="stSidebar"] p,
    [data-testid="stSidebar"] label, [data-testid="stSidebar"] span,
    [data-testid="stSidebar"] small { color: #21495B !important; }
    [data-testid="stTextInput"] input,
    [data-testid="stTextArea"] textarea,
    [data-testid="stNumberInput"] input,
    [data-testid="stSelectbox"] div[data-baseweb="select"],
    [data-testid="stMultiSelect"] div[data-baseweb="select"] {
        color: #173B4A !important;
        -webkit-text-fill-color: #173B4A !important;
        background-color: #F7FCFF !important;
    }
    [data-testid="stTextInput"] input::placeholder,
    [data-testid="stTextArea"] textarea::placeholder { color: #607987 !important; opacity: 1; }
    [data-testid="stRadio"] label, [data-testid="stCheckbox"] label,
    [data-testid="stToggle"] label { color: #21495B !important; }
    [data-testid="stExpander"] summary,
    [data-testid="stExpander"] summary p { color: #174D68 !important; }
    [data-testid="stDataFrame"], [data-testid="stTable"] { color: #173B4A !important; }
    [data-testid="stAlert"] p, [data-testid="stAlert"] span { color: #263F4C !important; }
    .feature-card h3 { color: #174C66 !important; }
    .feature-card p { color: #38596A !important; }
    .dictionary-intro { color: #244E61 !important; }
    .term-chip { color: #15536B !important; }
    .callout { color: #59412C !important; }
    div[data-testid="stMetric"] label,
    div[data-testid="stMetric"] [data-testid="stMetricValue"] { color: #174C66 !important; }
    div.stButton > button { color: #17475A !important; }
    div.stButton > button[kind="primary"] { color: #FFFFFF !important; }
    /* Keep text readable if the OS/browser is in dark mode: this app currently uses a light theme. */
    @media (prefers-color-scheme: dark) {
        :root { color-scheme: light; }
        .stApp, .main, [data-testid="stAppViewContainer"] { background-color: #F8FBFC; color: #173B4A !important; }
        .main p, .main li, .main label, .main span, .main small { color: #294B5A; }
        .main h1 { color: #124D68 !important; }
        .main h2 { color: #116C73 !important; }
        .main h3, .main h4 { color: #3F559E !important; }
        [data-testid="stSidebar"] p, [data-testid="stSidebar"] label,
        [data-testid="stSidebar"] span { color: #21495B !important; }
        [data-testid="stExpander"] summary, [data-testid="stExpander"] summary p { color: #174D68 !important; }
    }
</style>
""", unsafe_allow_html=True)


# Owner-controlled design tokens. Changes apply across the whole site.
custom_css = f"""
<style>
:root {{ color-scheme: light; }}
.stApp {{ background: {site_settings['background']} !important; color: {site_settings['text']} !important;
  --cl-owner-surface: {site_settings['surface']}; --cl-owner-text: {site_settings['text']};
  --cl-owner-heading: {site_settings['heading']}; --cl-owner-accent: {site_settings['accent']};
  --cl-owner-border: {site_settings['border']}; --cl-owner-radius: {int(site_settings['box_radius'])}px;
  --cl-owner-padding: {int(site_settings['box_padding'])}px; font-family: {site_settings['font_family']}, sans-serif; }}
[data-testid="stSidebar"] {{ background: {site_settings['sidebar_background']} !important; }}
[data-testid="stSidebar"] p, [data-testid="stSidebar"] label, [data-testid="stSidebar"] span {{ color: {site_settings['sidebar_text']} !important; }}
.stApp a {{ color: {site_settings['link']} !important; }}
.stApp h2 {{ font-size: {int(site_settings['h2_size'])}px !important; }}
.stApp h3, .stApp h4 {{ font-size: {int(site_settings['h3_size'])}px !important; }}
div.stButton > button, div.stDownloadButton > button {{ background: {site_settings['button_background']} !important; color: {site_settings['button_text']} !important; font-size: {int(site_settings['button_size'])}px !important; border-radius: var(--cl-owner-radius) !important; }}
[data-testid="stTextInput"] input, [data-testid="stTextArea"] textarea, [data-testid="stNumberInput"] input {{ font-size: {int(site_settings['input_size'])}px !important; }}
.main .block-container {{ max-width: {int(site_settings['content_width'])}px !important; }}
.stApp p, .stApp li, .stApp label, .stApp [data-testid="stMarkdownContainer"] {{
 color: {site_settings['text']} !important; font-size: {int(site_settings['body_size'])}px; }}
.stApp h1 {{ color: {site_settings['heading']} !important; font-size: {int(site_settings['heading_size'])}px !important; }}
.stApp h2 {{ color: {site_settings['heading']} !important; }}
.stApp h3, .stApp h4 {{ color: {site_settings['accent']} !important; }}
.stApp [data-testid="stCaptionContainer"], .stApp small {{ font-size: {int(site_settings['small_size'])}px; }}
[data-testid="stExpander"], [data-testid="stVerticalBlockBorderWrapper"] > div,
.feature-card, .callout, [data-testid="stMetric"] {{ border-radius: var(--cl-owner-radius) !important; }}
[data-testid="stExpander"], [data-testid="stVerticalBlockBorderWrapper"] > div {{ border-color: {site_settings['border']} !important; }}
[data-testid="stTextInput"] input, [data-testid="stTextArea"] textarea,
[data-testid="stNumberInput"] input {{ border-radius: max(6px, calc(var(--cl-owner-radius) / 2)) !important; }}
</style>
"""
st.markdown(custom_css, unsafe_allow_html=True)

PAGE_OPTIONS = ["Home", "Learning library", "Anatomical dictionary", "Community learning library", "Community contributions", "Website feedback", "Quick quiz", "About", "Owner login / studio", "Owner community studio"]

def sync_view_to_url():
    st.query_params["view"] = st.session_state["nav_page"]
    if st.session_state["nav_page"] != "Anatomical dictionary":
        st.query_params.pop("dict_page", None)

# Each main section has a stable, shareable URL, for example ?view=Anatomical+dictionary.
url_view = st.query_params.get("view", "Home")
if url_view not in PAGE_OPTIONS:
    url_view = "Home"
if st.session_state.get("nav_page") != url_view:
    st.session_state["nav_page"] = url_view

with st.sidebar:
    st.title("🔬 Curiosity Lab")
    page = st.radio(
        "Explore", PAGE_OPTIONS,
        key="nav_page",
        on_change=sync_view_to_url,
        label_visibility="visible",
    )
    # The site's own theme is independent of the device/browser appearance.
    requested_theme = st.query_params.get("theme", "light").lower()
    if requested_theme not in ("light", "dark"):
        requested_theme = "light"
    if "cl_theme" not in st.session_state:
        st.session_state["cl_theme"] = requested_theme
    theme = st.session_state["cl_theme"]
    toggle_label = "🌙 Switch to dark theme" if theme == "Light" else "☀️ Switch to light theme"
    if st.button(toggle_label, key="cl_theme_toggle", use_container_width=True):
        theme = "Dark" if theme == "Light" else "Light"
        st.session_state["cl_theme"] = theme
        st.query_params["theme"] = theme.lower()
        st.rerun()
    st.caption(f"Current website theme: {theme}")
    st.divider()
    if is_owner():
        st.success("Owner session active")
        if st.button("Log out", use_container_width=True, key="owner_logout_sidebar"):
            st.session_state["cl_owner_authenticated"] = False
            st.session_state.pop("nav_page", None)
            st.query_params["view"] = "Home"
            st.rerun()
    else:
        st.caption("Owner tools are protected by login.")
    st.caption("A science learning project in development.")
    st.caption("Version 1.3.0 · Community learning platform")

# Complete site-wide theme layer. This is deliberately independent of the
# operating-system/browser preference and overrides older component styling.
if theme == "Dark":
    theme_css = r"""
    <style>
    :root { color-scheme: dark; }
    .stApp {
      --cl-bg: #101923; --cl-surface: #182634; --cl-surface-2: #203344;
      --cl-text: #E7F0F7; --cl-muted: #B5C6D3; --cl-heading: #A9E6DE;
      --cl-accent: #65C9C0; --cl-border: #385366; --cl-input: #172838;
      --cl-link: #8CCBFF; --cl-shadow: rgba(0,0,0,.22);
      background: var(--cl-bg) !important; color: var(--cl-text) !important;
    }
    .stApp, [data-testid="stAppViewContainer"], [data-testid="stMain"],
    [data-testid="stMainBlockContainer"], .main, section[data-testid="stMain"] {
      background: var(--cl-bg) !important; color: var(--cl-text) !important;
    }
    [data-testid="stHeader"] { background: rgba(16,25,35,.94) !important; }
    [data-testid="stSidebar"] { background: linear-gradient(180deg,#142B38,#20243A) !important; border-right:1px solid var(--cl-border) !important; }
    .stApp h1,.stApp h2,.stApp h3,.stApp h4,.stApp h5,.stApp h6,
    .stApp [data-testid="stMarkdownContainer"] h1,.stApp [data-testid="stMarkdownContainer"] h2,
    .stApp [data-testid="stMarkdownContainer"] h3 { color:var(--cl-heading) !important; }
    .stApp p,.stApp li,.stApp label,.stApp span,.stApp small,.stApp div,
    .stApp [data-testid="stMarkdownContainer"],.stApp [data-testid="stCaptionContainer"] { color:var(--cl-text); }
    .stApp [data-testid="stCaptionContainer"],.stApp .small-note { color:var(--cl-muted) !important; }
    .stApp a { color:var(--cl-link) !important; }
    [data-testid="stTextInput"] input,[data-testid="stTextArea"] textarea,
    [data-testid="stNumberInput"] input,[data-testid="stDateInput"] input,
    [data-baseweb="select"] > div,[data-baseweb="input"] > div {
      background:var(--cl-input) !important; color:var(--cl-text) !important;
      -webkit-text-fill-color:var(--cl-text) !important; border-color:var(--cl-border) !important;
    }
    input::placeholder,textarea::placeholder { color:#91A7B8 !important; -webkit-text-fill-color:#91A7B8 !important; }
    [data-baseweb="select"] *,[data-baseweb="popover"] *,[role="listbox"] * { color:var(--cl-text) !important; }
    [data-baseweb="popover"],[role="listbox"],[data-baseweb="menu"] { background:var(--cl-surface-2) !important; }
    [data-testid="stRadio"] label,[data-testid="stCheckbox"] label,[data-testid="stToggle"] label {
      color:var(--cl-text) !important; background:var(--cl-surface-2) !important; border-color:var(--cl-border) !important;
    }
    [data-testid="stExpander"], [data-testid="stForm"], [data-testid="stVerticalBlockBorderWrapper"] > div {
      background:var(--cl-surface) !important; border-color:var(--cl-border) !important;
    }
    [data-testid="stExpander"] summary,[data-testid="stExpander"] summary p { color:var(--cl-text) !important; }
    [data-testid="stAlert"] { background:var(--cl-surface-2) !important; border-color:var(--cl-border) !important; }
    [data-testid="stAlert"] * { color:var(--cl-text) !important; }
    [data-testid="stMetric"] { background:linear-gradient(145deg,#1B3540,#292B43) !important; border:1px solid var(--cl-border) !important; }
    [data-testid="stMetric"] * { color:var(--cl-text) !important; }
    .feature-card { background:linear-gradient(145deg,#1B3540,#292B43) !important; border-color:var(--cl-border) !important; }
    .feature-card h3 { color:#A9E6DE !important; } .feature-card p { color:#D1E0E9 !important; }
    .dictionary-intro { background:linear-gradient(110deg,#193A3D,#24364D,#352D4B) !important; color:#E7F0F7 !important; border-color:var(--cl-border) !important; }
    .term-chip { background:#294B58 !important; color:#DDF7F2 !important; }
    .callout { background:linear-gradient(100deg,#453B2B,#44313B) !important; color:#FFF0D6 !important; border-color:#6B5A43 !important; }
    .hero { background:linear-gradient(112deg,#075D68,#167D83 43%,#5357A8 78%,#7650A7) !important; }
    .hero h1,.hero p,.hero .hero-kicker { color:inherit !important; }
    [data-testid="stFileUploader"] section { background:var(--cl-surface-2) !important; border-color:var(--cl-border) !important; }
    [data-testid="stDataFrame"],[data-testid="stTable"] { background:var(--cl-surface) !important; border-color:var(--cl-border) !important; }
    [data-testid="stProgressBar"] { background:var(--cl-surface-2) !important; }
    div.stButton > button,div.stDownloadButton > button { background:var(--cl-surface-2) !important; color:var(--cl-text) !important; border:1px solid var(--cl-border) !important; }
    div.stButton > button[kind="primary"] { background:linear-gradient(100deg,#087F8C,#536BC4) !important; color:#fff !important; border:0 !important; }
    hr { border-color:var(--cl-border) !important; }

    /* v0.9 contrast repair: override older page-specific light-palette rules. */
    .stApp [data-testid="stMarkdownContainer"],
    .stApp [data-testid="stMarkdownContainer"] p,
    .stApp [data-testid="stMarkdownContainer"] li,
    .stApp [data-testid="stMarkdownContainer"] span,
    .stApp [data-testid="stMarkdownContainer"] strong,
    .stApp [data-testid="stMarkdownContainer"] em,
    .stApp [data-testid="stMarkdownContainer"] blockquote,
    .stApp [data-testid="stMarkdownContainer"] code,
    .stApp [data-testid="stCaptionContainer"],
    .stApp [data-testid="stCaptionContainer"] *,
    .stApp [data-testid="stWidgetLabel"],
    .stApp [data-testid="stWidgetLabel"] *,
    .stApp [data-testid="stRadio"] *,
    .stApp [data-testid="stCheckbox"] *,
    .stApp [data-testid="stToggle"] *,
    .stApp [data-testid="stSelectbox"] *,
    .stApp [data-testid="stMultiSelect"] *,
    .stApp [data-testid="stNumberInput"] *,
    .stApp [data-testid="stDateInput"] *,
    .stApp [data-testid="stTimeInput"] *,
    .stApp [data-testid="stTabs"] button,
    .stApp [data-testid="stExpander"] *,
    .stApp [data-testid="stForm"] *,
    .stApp [data-testid="stFileUploader"] *,
    .stApp [data-testid="stDownloadButton"] *,
    .stApp [data-testid="stDataFrame"] *,
    .stApp [data-testid="stTable"] *,
    .stApp [data-testid="stSidebar"] p,
    .stApp [data-testid="stSidebar"] span,
    .stApp [data-testid="stSidebar"] label,
    .stApp [data-testid="stSidebar"] small,
    .stApp [data-testid="stSidebar"] [data-testid="stMarkdownContainer"] * {
      color: var(--cl-text) !important;
    }
    .stApp [data-testid="stMarkdownContainer"] h1,
    .stApp [data-testid="stMarkdownContainer"] h2,
    .stApp [data-testid="stMarkdownContainer"] h3,
    .stApp [data-testid="stMarkdownContainer"] h4,
    .stApp [data-testid="stMarkdownContainer"] h5,
    .stApp [data-testid="stMarkdownContainer"] h6,
    .stApp [data-testid="stSidebar"] h1,
    .stApp [data-testid="stSidebar"] h2,
    .stApp [data-testid="stSidebar"] h3 { color: var(--cl-heading) !important; }
    .stApp [data-testid="stCaptionContainer"],
    .stApp [data-testid="stCaptionContainer"] * { color: var(--cl-muted) !important; }
    .stApp a, .stApp [data-testid="stMarkdownContainer"] a { color: var(--cl-link) !important; }
    .stApp input, .stApp textarea { color: var(--cl-text) !important; -webkit-text-fill-color: var(--cl-text) !important; }
    .stApp input::placeholder, .stApp textarea::placeholder { color: var(--cl-muted) !important; -webkit-text-fill-color: var(--cl-muted) !important; opacity: 1 !important; }
    .stApp [data-testid="stMetric"] *, .stApp .feature-card p,
    .stApp .feature-card h3, .stApp .dictionary-intro,
    .stApp .term-chip, .stApp .callout { color: var(--cl-text) !important; }
    .stApp .feature-card h3 { color: #A9E6DE !important; }
    .stApp .feature-card p { color: #D1E0E9 !important; }
    .stApp .term-chip { color: #DDF7F2 !important; }
    .stApp .callout { color: #FFF0D6 !important; }
    .stApp .hero, .stApp .hero * { color: #FFFFFF !important; }
    .stApp .hero .hero-kicker { color: #173F43 !important; }
    .stApp div.stButton > button, .stApp div.stDownloadButton > button { color: var(--cl-text) !important; }
    .stApp div.stButton > button[kind="primary"] { color: #FFFFFF !important; }
    </style>
    """
else:
    theme_css = r"""
    <style>
    :root { color-scheme: light; }
    .stApp {
      --cl-bg: #F4F8FC; --cl-surface: #FFFFFF; --cl-surface-2: #EAF3F8;
      --cl-text: #243F50; --cl-muted: #526C7B; --cl-heading: #14566A;
      --cl-accent: #087F8C; --cl-border: #C9DCE6; --cl-input: #FFFFFF;
      --cl-link: #075F9B; --cl-shadow: rgba(30,75,95,.08);
      background: var(--cl-bg) !important; color: var(--cl-text) !important;
    }
    .stApp, [data-testid="stAppViewContainer"], [data-testid="stMain"],
    [data-testid="stMainBlockContainer"], .main, section[data-testid="stMain"] {
      background: var(--cl-bg) !important; color: var(--cl-text) !important;
    }
    [data-testid="stHeader"] { background: rgba(244,248,252,.94) !important; }
    [data-testid="stSidebar"] { background:linear-gradient(180deg,#D9FFF1,#DDF4FF 48%,#F0E5FF) !important; border-right:1px solid var(--cl-border) !important; }
    .stApp h1,.stApp h2,.stApp h3,.stApp h4,.stApp h5,.stApp h6,
    .stApp [data-testid="stMarkdownContainer"] h1,.stApp [data-testid="stMarkdownContainer"] h2,
    .stApp [data-testid="stMarkdownContainer"] h3 { color:var(--cl-heading) !important; }
    .stApp p,.stApp li,.stApp label,.stApp span,.stApp small,.stApp div,
    .stApp [data-testid="stMarkdownContainer"],.stApp [data-testid="stCaptionContainer"] { color:var(--cl-text); }
    .stApp [data-testid="stCaptionContainer"],.stApp .small-note { color:var(--cl-muted) !important; }
    .stApp a { color:var(--cl-link) !important; }
    [data-testid="stTextInput"] input,[data-testid="stTextArea"] textarea,
    [data-testid="stNumberInput"] input,[data-testid="stDateInput"] input,
    [data-baseweb="select"] > div,[data-baseweb="input"] > div {
      background:var(--cl-input) !important; color:var(--cl-text) !important;
      -webkit-text-fill-color:var(--cl-text) !important; border-color:var(--cl-border) !important;
    }
    input::placeholder,textarea::placeholder { color:#718897 !important; -webkit-text-fill-color:#718897 !important; }
    [data-baseweb="select"] *,[data-baseweb="popover"] *,[role="listbox"] * { color:var(--cl-text) !important; }
    [data-baseweb="popover"],[role="listbox"],[data-baseweb="menu"] { background:var(--cl-surface) !important; }
    [data-testid="stRadio"] label,[data-testid="stCheckbox"] label,[data-testid="stToggle"] label {
      color:var(--cl-text) !important; background:var(--cl-surface-2) !important; border-color:var(--cl-border) !important;
    }
    [data-testid="stExpander"], [data-testid="stForm"], [data-testid="stVerticalBlockBorderWrapper"] > div {
      background:var(--cl-surface) !important; border-color:var(--cl-border) !important;
    }
    [data-testid="stExpander"] summary,[data-testid="stExpander"] summary p { color:var(--cl-text) !important; }
    [data-testid="stAlert"] { background:var(--cl-surface-2) !important; border-color:var(--cl-border) !important; }
    [data-testid="stAlert"] * { color:var(--cl-text) !important; }
    [data-testid="stMetric"] { background:linear-gradient(145deg,#E1FFF2,#E3F5FF 55%,#F0E8FF) !important; border:1px solid var(--cl-border) !important; }
    [data-testid="stMetric"] * { color:var(--cl-text) !important; }
    .feature-card { background:linear-gradient(145deg,#FFFFFF,#E8FBFF 55%,#F4ECFF) !important; border-color:var(--cl-border) !important; }
    .feature-card h3 { color:#174C66 !important; } .feature-card p { color:#38596A !important; }
    .dictionary-intro { background:linear-gradient(105deg,#D9FFF1,#DFF4FF 48%,#F0E5FF 78%,#FFF0E5) !important; color:#244E61 !important; border-color:var(--cl-border) !important; }
    .term-chip { background:#DDF4FF !important; color:#15536B !important; }
    .callout { background:linear-gradient(100deg,#FFF0B8,#FFE2D8 55%,#F2E5FF) !important; color:#59412C !important; border-color:#F5C9A9 !important; }
    .hero { background:linear-gradient(112deg,#087F8C 0%,#22A6A1 43%,#6B78D6 76%,#A46BD8 100%) !important; }
    .hero h1,.hero p { color:#fff !important; }
    [data-testid="stFileUploader"] section { background:linear-gradient(135deg,#E0FFF3,#E5F4FF 55%,#F2E9FF) !important; border-color:var(--cl-border) !important; }
    [data-testid="stDataFrame"],[data-testid="stTable"] { background:var(--cl-surface) !important; border-color:var(--cl-border) !important; }
    [data-testid="stProgressBar"] { background:var(--cl-surface-2) !important; }
    div.stButton > button,div.stDownloadButton > button { background:var(--cl-surface) !important; color:var(--cl-text) !important; border:1px solid var(--cl-border) !important; }
    div.stButton > button[kind="primary"] { background:linear-gradient(100deg,#078B91,#4778D8 58%,#9566D5) !important; color:#fff !important; border:0 !important; }
    hr { border-color:var(--cl-border) !important; }
    </style>
    """
st.markdown(theme_css, unsafe_allow_html=True)

if page == "Home":
    st.markdown("""
    <div class="hero">
      <div class="hero-kicker">Curiosity starts here</div>
      <h1>Science is better<br>when you explore it.</h1>
      <p>Big ideas. Clear explanations. A little wonder in every lesson. Discover how the world works, one question at a time.</p>
    </div>
    """, unsafe_allow_html=True)

    st.markdown('<div class="section-kicker">Your learning space</div>', unsafe_allow_html=True)
    st.subheader("A curious mind has no finish line")
    st.write("Build your understanding at your own pace — explore concepts, discover scientific words, and test what you know.")

    c1, c2, c3 = st.columns(3)
    c1.metric("Starter topics", len(terms))
    c2.metric("Anatomical terms", len(ta2_terms))
    c3.metric("Ways to explore", "Learn · Search · Quiz")

    st.markdown('<div class="section-kicker">Choose your next discovery</div>', unsafe_allow_html=True)
    st.subheader("Where will curiosity take you?")
    cards = [
        ("🧠", "Learn something new", "Explore clear, beginner-friendly explanations of scientific concepts."),
        ("🔎", "Explore the human body", "Search anatomical terminology in Latin and English, with synonyms."),
        ("⚡", "Put your knowledge to work", "Try quick questions and strengthen what you have just learned."),
    ]
    cols = st.columns(3)
    for col, (icon, title, description) in zip(cols, cards):
        with col:
            st.markdown(f'<div class="feature-card"><div class="feature-icon">{icon}</div><h3>{title}</h3><p>{description}</p></div>', unsafe_allow_html=True)

    st.markdown('<div class="callout"><strong>Stay curious.</strong> Every expert was once a beginner who kept asking questions.</div>', unsafe_allow_html=True)
    st.caption("Curiosity Lab is growing. More interactive lessons, practice activities and community learning features are on the way.")

elif page == "Learning library":
    st.title("Learning library")
    st.write("Search the starter glossary and open a term to study it.")

    query = st.text_input("Search terms", placeholder="Try cerebrum, neuron, homeostasis...")
    categories = ["All"] + sorted(set(t.get("category", "Unclassified") for t in terms))
    st.write("**Filter by subject**")
    selected_category = st.radio(
        "Choose a subject",
        categories,
        horizontal=True,
        label_visibility="collapsed",
        key="subject_filter",
    )

    filtered = []
    for term in terms:
        searchable = " ".join([
            term.get("name", ""), term.get("definition", ""),
            term.get("simple_explanation", ""), term.get("category", ""),
            " ".join(term.get("keywords", []))
        ]).lower()
        matches_query = query.lower().strip() in searchable
        matches_category = selected_category == "All" or term.get("category") == selected_category
        if matches_query and matches_category:
            filtered.append(term)

    st.caption(f"{len(filtered)} result(s)")
    if not filtered:
        st.warning("No matching terms. Try another search.")
    else:
        for term in filtered:
            with st.expander(f"{term['name']}  ·  {term['category']}"):
                st.markdown(f"**Definition**  \n{term['definition']}")
                st.markdown(f"**In simple words**  \n{term['simple_explanation']}")
                st.markdown(f"**Word parts / origin**  \n{term['word_origin']}")
                if term.get("related_terms"):
                    st.markdown("**Related terms:** " + ", ".join(term["related_terms"]))
                st.caption("Reference for further checking: " + term["source"])

    st.divider()
    st.subheader("Study materials")
    st.write("Open learning resources and study files shared by the Curiosity Lab owner.")
    if not study_materials:
        st.info("Study materials will appear here when the owner uploads them.")
    else:
        for material_no, material in enumerate(study_materials, start=1):
            with st.container(border=True):
                st.markdown(f"**{material_no}. {material.get('title', 'Untitled resource')}** · {material.get('kind', 'Resource')}")
                if material.get("description"):
                    st.write(material["description"])
                resource_url = material.get("url", "").strip()
                if resource_url:
                    st.markdown(f"[Open online resource]({resource_url})")
                file_value = material.get("file_path", "")
                file_on_disk = (BASE_DIR / file_value) if file_value else None
                if file_on_disk and file_on_disk.is_file():
                    st.download_button(
                        "Download study file",
                        data=file_on_disk.read_bytes(),
                        file_name=file_on_disk.name,
                        key=f"public_study_download_{material_no}",
                        use_container_width=False,
                    )
                elif not resource_url:
                    st.caption("The owner has not attached a file or web link to this resource yet.")

elif page == "Community learning library":
    render_community_library()

elif page == "Community contributions":
    render_contribution_page()

elif page == "Website feedback":
    render_site_feedback()

elif page == "Owner community studio":
    render_owner_community()

elif page == "Anatomical dictionary":
    st.title("Anatomical dictionary")
    st.markdown(
        '<div class="dictionary-intro"><strong>Explore human anatomy, one term at a time.</strong><br>'
        'Search in Latin or English, switch the display order, and browse the terminology by anatomical topic.</div>',
        unsafe_allow_html=True,
    )

    if not ta2_terms:
        st.info("No TA2 terms have been imported yet. Use the TA2 importer to add a reviewed JSON or CSV file.")
    else:
        display_language = st.radio(
            "Display terminology", ["Latin first", "English first"],
            horizontal=True, key="ta2_display_language",
        )
        query = st.text_input(
            "Search anatomical terms",
            placeholder="Search Latin, English, synonyms or descriptions...",
            key="ta2_search",
        )
        chapters = sorted(set(t.get("chapter_title", "Unspecified chapter") for t in ta2_terms))
        chosen_chapter = st.selectbox("Chapter", ["All chapters"] + chapters, key="ta2_chapter_filter")
        categories = sorted(set(t.get("category", "Unclassified") for t in ta2_terms))
        chosen_category = st.selectbox("Category", ["All categories"] + categories, key="ta2_category_filter")

        results = []
        for item in ta2_terms:
            chapter_match = chosen_chapter == "All chapters" or item.get("chapter_title") == chosen_chapter
            category_match = chosen_category == "All categories" or item.get("category") == chosen_category
            query_match = query.strip().lower() in searchable_text(item)
            if chapter_match and category_match and query_match:
                results.append(item)

        PAGE_SIZE = 50
        total_pages = max(1, (len(results) + PAGE_SIZE - 1) // PAGE_SIZE)
        try:
            url_dict_page = int(st.query_params.get("dict_page", "1"))
        except (TypeError, ValueError):
            url_dict_page = 1
        url_dict_page = min(max(url_dict_page, 1), total_pages)
        # Keep the widget's own state separate from URL/navigation state.
        # It is synchronized before the number_input is created on each rerun.
        if st.session_state.get("ta2_dict_page_input") != url_dict_page:
            st.session_state["ta2_dict_page_input"] = url_dict_page

        def update_dict_page():
            st.query_params["view"] = "Anatomical dictionary"
            st.query_params["dict_page"] = str(st.session_state["ta2_dict_page_input"])

        first_index = (url_dict_page - 1) * PAGE_SIZE
        visible_results = results[first_index:first_index + PAGE_SIZE]
        st.caption(f"Showing {first_index + 1 if results else 0}–{min(first_index + PAGE_SIZE, len(results))} of {len(results):,} matching records · {len(ta2_terms):,} total records")
        m1, m2, m3 = st.columns(3)
        m1.metric("Dictionary entries", f"{len(ta2_terms):,}")
        m2.metric("Matching results", f"{len(results):,}")
        m3.metric("Pages", f"{total_pages:,}")

        nav1, nav2, nav3 = st.columns([1, 2, 1])
        with nav1:
            if st.button("← Previous", disabled=url_dict_page <= 1, use_container_width=True):
                st.query_params["view"] = "Anatomical dictionary"
                st.query_params["dict_page"] = str(url_dict_page - 1)
                st.rerun()
        with nav2:
            st.number_input("Go to page", min_value=1, max_value=total_pages, step=1, key="ta2_dict_page_input", on_change=update_dict_page)
        with nav3:
            if st.button("Next →", disabled=url_dict_page >= total_pages, use_container_width=True):
                st.query_params["view"] = "Anatomical dictionary"
                st.query_params["dict_page"] = str(url_dict_page + 1)
                st.rerun()

        for item in visible_results:
            latin = item.get("latin_term", "Unnamed term")
            english = item.get("uk_english") or item.get("us_english") or (item.get("english_synonyms") or ["English equivalent unavailable"])[0]
            if display_language == "Latin first":
                heading, secondary = latin, english
            else:
                heading, secondary = english, latin

            number_label = f"TA2 #{item['number']}" if item.get("number") is not None else "TA2 number not supplied"
            with st.expander(f"{heading}  ·  {number_label}"):
                st.markdown(f"**{secondary}**")
                st.caption(
                    f"{item.get('chapter', '')}: {item.get('chapter_title', '')}  ·  "
                    f"{item.get('section', '')}: {item.get('section_title', '')}  ·  "
                    f"Category: {item.get('category', 'Unclassified')}"
                )
                if item.get("latin_synonyms"):
                    st.markdown("**Latin synonyms:** " + "; ".join(item["latin_synonyms"]))
                if item.get("uk_english"):
                    st.markdown(f"**UK English:** {item['uk_english']}")
                if item.get("us_english"):
                    st.markdown(f"**US English:** {item['us_english']}")
                if item.get("english_synonyms"):
                    st.markdown("**English synonyms:** " + "; ".join(item["english_synonyms"]))
                if item.get("other"):
                    st.markdown("**Other source information:** " + item["other"])
                if item.get("description"):
                    st.markdown("**Understand this term**")
                    st.write(item["description"])
                    if item.get("content_status", "").startswith("pilot") or item.get("content_status", "").endswith("pending"):
                        st.caption("General Anatomy pilot content · undergoing editorial review")
                else:
                    st.caption("Beginner-friendly educational description is not available yet.")
                if item.get("image_url"):
                    st.markdown("**Anatomical illustration**")
                    image_value = item["image_url"]
                    local_image = BASE_DIR / image_value if not image_value.startswith(("http://", "https://")) else None
                    if local_image and local_image.exists():
                        st.image(str(local_image), caption=item.get("image_caption") or None, use_container_width=True)
                    else:
                        st.image(image_value, caption=item.get("image_caption") or None, use_container_width=True)
                    if item.get("image_alt"):
                        st.caption("Image description: " + item["image_alt"])
                    if item.get("image_source_url"):
                        st.markdown("**Image source and attribution**")
                        if item.get("image_credit"):
                            st.caption(item["image_credit"])
                        if item.get("image_license"):
                            st.caption("Licence: " + item["image_license"])
                        st.markdown(f"[Open original image source and licence details]({item['image_source_url']})")
                elif item.get("description"):
                    st.caption("A suitable, verified illustration has not been added to this record yet.")
                if item.get("endnotes"):
                    st.caption("Endnotes: " + ", ".join(item["endnotes"]))

        st.caption(f"Page {url_dict_page} of {total_pages}. Use the page controls above to continue browsing all records.")

elif page == "TA2 importer":
    if not is_owner():
        st.warning("The terminology importer is available to the site owner only.")
        st.info("Open Owner login / studio and sign in first.")
    else:
        st.title("TA2 importer retired")
        st.info("All 7,113 TA2 records are already included. This importer has been retired.")
        st.warning(
            "This prototype saves imported records to a local JSON file on this computer. "
            "It is not yet a multi-user or production publishing system."
        )

        st.markdown("**Expected fields**")
        st.code(
            "number, latin_term, latin_synonyms, uk_english, us_english, "
            "english_synonyms, other, chapter, chapter_title, section, "
            "section_title, category, description, content_status, image_url, image_caption, image_alt, image_source_url, image_credit, image_license, endnotes, source",
            language="text",
        )
        st.caption("For CSV, separate multiple synonyms/endnotes with semicolons. JSON can use arrays.")

        uploaded = st.file_uploader("Choose a TA2 .csv or .json file", type=["csv", "json"])
        if uploaded is not None:
            try:
                imported = parse_upload(uploaded)
                st.session_state["ta2_import_preview"] = imported
                st.session_state["ta2_import_filename"] = uploaded.name
            except Exception as exc:
                st.error(f"Could not read this file: {exc}")
                st.session_state.pop("ta2_import_preview", None)

        preview = st.session_state.get("ta2_import_preview")
        if preview is not None:
            st.subheader("Import preview")
            st.caption(f"{len(preview)} valid record(s) from {st.session_state.get('ta2_import_filename', 'uploaded file')}")
            seen = set()
            duplicates_in_file = []
            for item in preview:
                key = (item.get("chapter"), item.get("number"), item.get("latin_term", "").casefold())
                if key in seen:
                    duplicates_in_file.append(item.get("latin_term"))
                seen.add(key)

            existing_keys = {
                (t.get("chapter"), t.get("number"), t.get("latin_term", "").casefold())
                for t in ta2_terms
            }
            duplicates_existing = [
                t for t in preview
                if (t.get("chapter"), t.get("number"), t.get("latin_term", "").casefold()) in existing_keys
            ]
            c1, c2, c3 = st.columns(3)
            c1.metric("Valid records", len(preview))
            c2.metric("Duplicates in file", len(duplicates_in_file))
            c3.metric("Already imported", len(duplicates_existing))

            st.dataframe(
                [
                    {
                        "No.": t.get("number"),
                        "Latin": t.get("latin_term"),
                        "UK English": t.get("uk_english"),
                        "US English": t.get("us_english"),
                        "Category": t.get("category"),
                        "Endnotes": "; ".join(t.get("endnotes", [])),
                    }
                    for t in preview
                ],
                use_container_width=True,
                hide_index=True,
            )

            replace_existing = st.checkbox("Replace matching existing records", value=False)
            if st.button("Approve and import records", type="primary"):
                combined = list(ta2_terms)
                added = 0
                replaced = 0
                for item in preview:
                    key = (item.get("chapter"), item.get("number"), item.get("latin_term", "").casefold())
                    match_index = next(
                        (
                            i for i, old in enumerate(combined)
                            if (old.get("chapter"), old.get("number"), old.get("latin_term", "").casefold()) == key
                        ),
                        None,
                    )
                    if match_index is not None:
                        if replace_existing:
                            combined[match_index] = item
                            replaced += 1
                    else:
                        combined.append(item)
                        added += 1
                save_ta2_terms(combined)
                st.session_state.pop("ta2_import_preview", None)
                st.success(f"Import complete: {added} new record(s), {replaced} replacement(s).")
                st.rerun()
elif page == "Owner login / studio":
    st.title("Owner login and control studio")
    if not owner_auth:
        st.subheader("Create your owner account")
        st.info("This is the first-time setup. Create your private owner ID and password, then save the recovery code somewhere safe. The recovery code is shown only once.")
        with st.form("owner_first_setup"):
            new_id = st.text_input("Owner ID", max_chars=64, help="Use a unique ID. It is not your public display name.")
            new_pw = st.text_input("Password", type="password", help="Use at least 12 characters.")
            confirm_pw = st.text_input("Confirm password", type="password")
            submitted = st.form_submit_button("Create owner account", type="primary")
        if submitted:
            if len(new_id.strip()) < 4:
                st.error("Owner ID must contain at least 4 characters.")
            elif len(new_pw) < 12:
                st.error("Use a password with at least 12 characters.")
            elif new_pw != confirm_pw:
                st.error("The passwords do not match.")
            else:
                recovery = make_recovery_code()
                write_json(AUTH_FILE, {"owner_id": new_id.strip(), "password": password_hash(new_pw), "recovery_hash": password_hash(recovery), "created": True})
                st.session_state["cl_owner_authenticated"] = True
                st.session_state["cl_new_recovery_code"] = recovery
                st.rerun()
        if st.session_state.get("cl_new_recovery_code"):
            st.warning("SAVE THIS RECOVERY CODE NOW. It cannot be displayed again after you leave this screen.")
            st.code(st.session_state["cl_new_recovery_code"])
            st.download_button("Download recovery code", st.session_state["cl_new_recovery_code"], file_name="curiosity_lab_recovery_code.txt")
    elif not is_owner():
        st.subheader("Owner sign in")
        with st.form("owner_login"):
            entered_id = st.text_input("Owner ID")
            entered_pw = st.text_input("Password", type="password")
            login = st.form_submit_button("Log in", type="primary")
        if login:
            current = auth_record()
            if entered_id.strip().casefold() == str(current.get("owner_id", "")).casefold() and password_matches(entered_pw, current.get("password", {})):
                st.session_state["cl_owner_authenticated"] = True
                st.success("Signed in successfully.")
                st.rerun()
            else:
                st.error("The owner ID or password is incorrect.")
        with st.expander("Forgot owner ID or password? Reset using recovery code"):
            st.warning("This replaces both the owner ID and password. You need the recovery code saved during account setup.")
            with st.form("owner_recovery_reset"):
                recovery_entered = st.text_input("Recovery code", type="password")
                reset_id = st.text_input("New owner ID")
                reset_pw = st.text_input("New password", type="password")
                reset_confirm = st.text_input("Confirm new password", type="password")
                reset_submit = st.form_submit_button("Reset owner ID and password")
            if reset_submit:
                current = auth_record()
                if not password_matches(recovery_entered.strip().upper(), current.get("recovery_hash", {})):
                    st.error("Recovery code is incorrect.")
                elif len(reset_id.strip()) < 4 or len(reset_pw) < 12:
                    st.error("New ID must have at least 4 characters and password at least 12 characters.")
                elif reset_pw != reset_confirm:
                    st.error("The new passwords do not match.")
                else:
                    recovery = make_recovery_code()
                    current.update({"owner_id": reset_id.strip(), "password": password_hash(reset_pw), "recovery_hash": password_hash(recovery)})
                    write_json(AUTH_FILE, current)
                    st.session_state["cl_owner_authenticated"] = True
                    st.session_state["cl_new_recovery_code"] = recovery
                    st.success("Owner credentials reset. Save your new recovery code.")
                    st.rerun()
    else:
        st.success("You are signed in as the site owner. Changes are saved to the local project files.")
        if st.session_state.get("cl_new_recovery_code"):
            st.warning("IMPORTANT: Save your new recovery code now. It is displayed only during this session.")
            st.code(st.session_state["cl_new_recovery_code"])
            st.download_button("Download recovery code", st.session_state["cl_new_recovery_code"], file_name="curiosity_lab_recovery_code.txt", key="first_recovery_download")
            if st.button("I have safely saved my recovery code"):
                st.session_state.pop("cl_new_recovery_code", None)
                st.rerun()
        st.caption("Owner tools below can edit the anatomy dictionary, manage study materials, upload images, reorder content and customize the site's appearance.")
        tabs = st.tabs(["Dashboard", "Anatomical records", "Learning library records", "Study materials", "Design studio", "Account & backup"])

        with tabs[0]:
            st.subheader("Site dashboard")
            d1, d2, d3 = st.columns(3)
            d1.metric("Anatomical records", f"{len(ta2_terms):,}")
            d2.metric("Study materials", len(study_materials))
            d3.metric("Uploaded images", len(list(IMAGE_DIR.glob('*'))) if IMAGE_DIR.exists() else 0)
            st.markdown("**Owner permissions**")
            st.write("Edit and create records · delete records · change record order · upload illustrations · maintain image credits · manage learning resources · customize global typography, colours and layout · export data backups.")
            st.download_button("Download full anatomical dictionary backup", json.dumps(ta2_terms, ensure_ascii=False, indent=2), file_name="curiosity_lab_ta2_backup.json", mime="application/json")

        with tabs[1]:
            st.subheader("Anatomical record manager")
            st.caption("Select an existing record to edit, or create a new one. Record order is preserved as stored; use the move controls to change it.")
            mode = st.radio("Action", ["Edit existing record", "Add new record"], horizontal=True, key="owner_record_mode")
            record_index = None
            if mode == "Edit existing record" and ta2_terms:
                labels = [f"{i+1}. {r.get('latin_term','Untitled')} · #{r.get('number','—')}" for i,r in enumerate(ta2_terms)]
                selected_label = st.selectbox("Choose record", labels, key="owner_record_pick")
                record_index = labels.index(selected_label)
                original = dict(ta2_terms[record_index])
                with st.expander("Change this record's position"):
                    p1,p2=st.columns(2)
                    if p1.button("Move one position up", disabled=record_index==0, use_container_width=True):
                        ta2_terms[record_index-1],ta2_terms[record_index]=ta2_terms[record_index],ta2_terms[record_index-1]
                        save_ta2_terms(ta2_terms); st.success("Record moved up."); st.rerun()
                    if p2.button("Move one position down", disabled=record_index==len(ta2_terms)-1, use_container_width=True):
                        ta2_terms[record_index+1],ta2_terms[record_index]=ta2_terms[record_index],ta2_terms[record_index+1]
                        save_ta2_terms(ta2_terms); st.success("Record moved down."); st.rerun()
            elif mode == "Add new record":
                original = {"number":None,"latin_term":"","latin_synonyms":[],"uk_english":"","us_english":"","english_synonyms":[],"other":"","chapter":"Caput I","chapter_title":"ANATOMIA GENERALIS","section":"Chapter 1","section_title":"GENERAL ANATOMY","category":"Unclassified","description":"","content_status":"owner_added","image_url":"","image_caption":"","image_alt":"","image_source_url":"","image_credit":"","image_license":"","endnotes":[],"source":"Owner-added educational content","source_page":None}
            else:
                original = None
                st.info("No records found. Add a new record to begin.")
            if original is not None:
                with st.form("owner_record_editor"):
                    latin = st.text_input("Latin term", value=original.get("latin_term", ""))
                    number_text = st.text_input("TA2 number (optional)", value="" if original.get("number") is None else str(original.get("number")))
                    uk = st.text_input("UK English", value=original.get("uk_english", ""))
                    us = st.text_input("US English", value=original.get("us_english", ""))
                    latin_syn = st.text_area("Latin synonyms (one per line)", value="\n".join(original.get("latin_synonyms", [])))
                    english_syn = st.text_area("English synonyms (one per line)", value="\n".join(original.get("english_synonyms", [])))
                    chapter = st.text_input("Chapter code", value=original.get("chapter", ""))
                    chapter_title = st.text_input("Chapter title", value=original.get("chapter_title", ""))
                    section = st.text_input("Section code", value=original.get("section", ""))
                    section_title = st.text_input("Section title", value=original.get("section_title", ""))
                    category = st.text_input("Category", value=original.get("category", ""))
                    description = st.text_area("Beginner-friendly educational description", value=original.get("description", ""), height=130)
                    other = st.text_area("Other source information", value=original.get("other", ""))
                    endnotes = st.text_area("Endnotes (one per line)", value="\n".join(original.get("endnotes", [])))
                    image_url = st.text_input("Image URL (optional)", value=original.get("image_url", ""))
                    image_caption = st.text_input("Image caption", value=original.get("image_caption", ""))
                    image_alt = st.text_input("Image description / alt text", value=original.get("image_alt", ""))
                    image_source = st.text_input("Original image source URL", value=original.get("image_source_url", ""))
                    image_credit = st.text_input("Creator / attribution", value=original.get("image_credit", ""))
                    image_license = st.text_input("Image licence", value=original.get("image_license", ""))
                    uploaded_image = st.file_uploader("Upload an image for this record", type=["png","jpg","jpeg","webp"], key=f"owner_image_{record_index if record_index is not None else 'new'}")
                    save_record = st.form_submit_button("Save record", type="primary")
                if save_record:
                    if not latin.strip():
                        st.error("Latin term is required.")
                    else:
                        updated = dict(original)
                        try:
                            updated.update({"number": int(number_text) if number_text.strip() else None})
                        except ValueError:
                            st.error("TA2 number must be a whole number.")
                            st.stop()
                        updated.update({"latin_term":latin.strip(),"uk_english":uk.strip(),"us_english":us.strip(),"latin_synonyms":[x.strip() for x in latin_syn.splitlines() if x.strip()],"english_synonyms":[x.strip() for x in english_syn.splitlines() if x.strip()],"chapter":chapter.strip(),"chapter_title":chapter_title.strip(),"section":section.strip(),"section_title":section_title.strip(),"category":category.strip(),"description":description.strip(),"other":other.strip(),"endnotes":[x.strip() for x in endnotes.splitlines() if x.strip()],"image_url":image_url.strip(),"image_caption":image_caption.strip(),"image_alt":image_alt.strip(),"image_source_url":image_source.strip(),"image_credit":image_credit.strip(),"image_license":image_license.strip()})
                        if uploaded_image is not None:
                            IMAGE_DIR.mkdir(parents=True, exist_ok=True)
                            safe_name = re.sub(r'[^A-Za-z0-9_.-]+','_',uploaded_image.name)
                            saved_path = IMAGE_DIR / f"{secrets.token_hex(5)}_{safe_name}"
                            saved_path.write_bytes(uploaded_image.getvalue())
                            updated["image_url"] = str(saved_path.relative_to(BASE_DIR)).replace('\\','/')
                        if record_index is None:
                            ta2_terms.append(updated)
                            save_ta2_terms(ta2_terms)
                            st.success("New record added.")
                        else:
                            ta2_terms[record_index] = updated
                            save_ta2_terms(ta2_terms)
                            st.success("Record updated.")
                        st.rerun()
                if record_index is not None:
                    st.divider()
                    confirm_delete = st.checkbox("I understand that deleting this record is permanent unless I restore a backup.", key=f"delete_confirm_{record_index}")
                    if st.button("Delete selected record", type="secondary", disabled=not confirm_delete):
                        deleted = ta2_terms.pop(record_index)
                        save_ta2_terms(ta2_terms)
                        st.success(f"Deleted: {deleted.get('latin_term','record')}")
                        st.rerun()

        with tabs[2]:
            st.subheader("Learning library record manager")
            st.caption("These are the glossary records shown on the public Learning library page. This is separate from the 7,113-record anatomical dictionary.")
            glossary_mode = st.radio("Glossary action", ["Edit existing record", "Add new record"], horizontal=True, key="glossary_record_mode")
            glossary_index = None
            if glossary_mode == "Edit existing record" and terms:
                glossary_labels = [f"{i+1}. {t.get('name', 'Untitled')} · {t.get('category', 'Uncategorised')}" for i, t in enumerate(terms)]
                glossary_choice = st.selectbox("Choose a learning library record", glossary_labels, key="glossary_record_pick")
                glossary_index = glossary_labels.index(glossary_choice)
                glossary_original = dict(terms[glossary_index])
                with st.expander("Change this record's position"):
                    g_up, g_down = st.columns(2)
                    if g_up.button("Move one position up", key="glossary_move_up", disabled=glossary_index == 0, use_container_width=True):
                        terms[glossary_index-1], terms[glossary_index] = terms[glossary_index], terms[glossary_index-1]
                        write_json(DATA_FILE, terms); load_json_file.clear(); st.rerun()
                    if g_down.button("Move one position down", key="glossary_move_down", disabled=glossary_index == len(terms)-1, use_container_width=True):
                        terms[glossary_index+1], terms[glossary_index] = terms[glossary_index], terms[glossary_index+1]
                        write_json(DATA_FILE, terms); load_json_file.clear(); st.rerun()
            elif glossary_mode == "Add new record":
                glossary_original = {"name":"", "category":"General science", "definition":"", "simple_explanation":"", "word_origin":"", "related_terms":[], "keywords":[], "source":""}
            else:
                glossary_original = None
                st.info("No learning library records exist yet. Choose Add new record to create one.")
            if glossary_original is not None:
                with st.form("glossary_record_editor"):
                    gl_name = st.text_input("Record title", value=glossary_original.get("name", ""))
                    gl_category = st.text_input("Subject / category", value=glossary_original.get("category", ""))
                    gl_definition = st.text_area("Definition", value=glossary_original.get("definition", ""), height=100)
                    gl_simple = st.text_area("Explanation in simple words", value=glossary_original.get("simple_explanation", ""), height=130)
                    gl_origin = st.text_area("Word origin / terminology", value=glossary_original.get("word_origin", ""), height=90)
                    gl_related = st.text_area("Related terms (one per line)", value="\n".join(as_list(glossary_original.get("related_terms", []))))
                    gl_keywords = st.text_area("Search keywords (one per line)", value="\n".join(as_list(glossary_original.get("keywords", []))))
                    gl_source = st.text_input("Source / reference", value=glossary_original.get("source", ""))
                    gl_save = st.form_submit_button("Save learning library record", type="primary")
                if gl_save:
                    if not gl_name.strip():
                        st.error("A record title is required.")
                    else:
                        new_glossary_record = {"name":gl_name.strip(), "category":gl_category.strip() or "Uncategorised", "definition":gl_definition.strip(), "simple_explanation":gl_simple.strip(), "word_origin":gl_origin.strip(), "related_terms":[x.strip() for x in gl_related.splitlines() if x.strip()], "keywords":[x.strip() for x in gl_keywords.splitlines() if x.strip()], "source":gl_source.strip()}
                        if glossary_index is None:
                            terms.append(new_glossary_record)
                        else:
                            terms[glossary_index] = new_glossary_record
                        write_json(DATA_FILE, terms); load_json_file.clear()
                        st.success("Learning library record saved."); st.rerun()
                if glossary_index is not None:
                    st.divider()
                    gl_confirm = st.checkbox("I understand this permanently deletes the selected learning library record unless I have a backup.", key=f"glossary_delete_confirm_{glossary_index}")
                    if st.button("Delete learning library record", disabled=not gl_confirm, key=f"glossary_delete_{glossary_index}"):
                        removed = terms.pop(glossary_index)
                        write_json(DATA_FILE, terms); load_json_file.clear()
                        st.success(f"Deleted: {removed.get('name', 'record')}"); st.rerun()
            st.download_button("Download learning library records backup", json.dumps(terms, ensure_ascii=False, indent=2), file_name="curiosity_lab_learning_library_backup.json", mime="application/json")

        with tabs[3]:
            st.subheader("Study material manager")
            st.caption("Add and maintain study notes, PDFs, videos, external resources and other learning materials.")
            material_action = st.radio("Material action", ["Add material", "Edit / delete material"], horizontal=True, key="material_action")
            material_index = None
            if material_action == "Edit / delete material" and study_materials:
                material_names = [f"{i+1}. {m.get('title','Untitled')}" for i,m in enumerate(study_materials)]
                material_index = material_names.index(st.selectbox("Choose material", material_names, key="material_pick"))
                material = dict(study_materials[material_index])
            elif material_action == "Add material":
                material = {"title":"","kind":"Notes","description":"","url":"","file_path":""}
            else:
                material = None
                st.info("No study materials have been added yet.")
            if material is not None:
                with st.form("study_material_form"):
                    mt_title = st.text_input("Title", value=material.get("title",""))
                    mt_kind = st.selectbox("Type", ["Notes","PDF / document","Video","External website","Presentation","Other"], index=["Notes","PDF / document","Video","External website","Presentation","Other"].index(material.get("kind","Notes")) if material.get("kind") in ["Notes","PDF / document","Video","External website","Presentation","Other"] else 0)
                    mt_desc = st.text_area("Description", value=material.get("description",""))
                    mt_url = st.text_input("Resource URL (optional)", value=material.get("url",""))
                    mt_file = st.file_uploader("Upload a study file (optional)", type=["pdf","docx","pptx","txt","md","png","jpg","jpeg"], key=f"material_file_{material_index if material_index is not None else 'new'}")
                    mt_save = st.form_submit_button("Save study material", type="primary")
                if mt_save and mt_title.strip():
                    item={"title":mt_title.strip(),"kind":mt_kind,"description":mt_desc.strip(),"url":mt_url.strip(),"file_path":material.get("file_path","")}
                    if mt_file:
                        target=BASE_DIR/'assets'/'study_materials'; target.mkdir(parents=True,exist_ok=True)
                        safe=re.sub(r'[^A-Za-z0-9_.-]+','_',mt_file.name); dest=target/f"{secrets.token_hex(5)}_{safe}"; dest.write_bytes(mt_file.getvalue()); item['file_path']=str(dest.relative_to(BASE_DIR)).replace('\\','/')
                    if material_index is None: study_materials.append(item)
                    else: study_materials[material_index]=item
                    write_json(MATERIALS_FILE,study_materials); st.success("Study material saved."); st.rerun()
                if material_index is not None and st.button("Delete this study material"):
                    study_materials.pop(material_index); write_json(MATERIALS_FILE,study_materials); st.success("Study material deleted."); st.rerun()
            if study_materials:
                st.markdown("**Current materials**")
                for m in study_materials:
                    st.markdown(f"- **{m.get('title')}** · {m.get('kind')} — {m.get('description','')}")
                    if m.get('url'): st.markdown(f"  [Open resource]({m['url']})")
                    if m.get('file_path') and (BASE_DIR/m['file_path']).exists():
                        st.download_button(f"Download {m.get('title')}",(BASE_DIR/m['file_path']).read_bytes(),file_name=Path(m['file_path']).name,key=f"dl_{study_materials.index(m)}")

        with tabs[4]:
            st.subheader("Site-wide design studio")
            st.write("Change the colours, text sizes, typography, box shapes, spacing and content width. These settings apply across the whole site.")
            with st.form("design_settings_form"):
                c1,c2,c3=st.columns(3)
                settings_new=dict(site_settings)
                colour_fields=[("background","Page background"),("surface","Card / panel background"),("text","Body text"),("heading","Main heading text"),("accent","Secondary heading / accent"),("border","Borders"),("sidebar_background","Sidebar background"),("sidebar_text","Sidebar text"),("link","Links"),("button_background","Button background"),("button_text","Button text")]
                for idx,(key,label) in enumerate(colour_fields):
                    with [c1,c2,c3][idx%3]:
                        settings_new[key]=st.color_picker(label, value=site_settings.get(key,DEFAULT_SETTINGS[key]), key=f"design_{key}")
                settings_new["font_family"]=st.selectbox("Font family",["Arial","Verdana","Georgia","Trebuchet MS","Tahoma","Courier New"],index=["Arial","Verdana","Georgia","Trebuchet MS","Tahoma","Courier New"].index(site_settings.get("font_family","Arial")))
                a,b,c=st.columns(3)
                settings_new["body_size"]=a.slider("Body text size",12,24,int(site_settings["body_size"]))
                settings_new["heading_size"]=b.slider("Main heading (H1) size",22,48,int(site_settings["heading_size"]))
                settings_new["small_size"]=c.slider("Small / caption text size",10,18,int(site_settings["small_size"]))
                a,b,c=st.columns(3)
                settings_new["h2_size"]=a.slider("Section heading (H2) size",18,38,int(site_settings["h2_size"]))
                settings_new["h3_size"]=b.slider("Subheading (H3) size",16,32,int(site_settings["h3_size"]))
                settings_new["button_size"]=c.slider("Button text size",12,22,int(site_settings["button_size"]))
                a,b,c=st.columns(3)
                settings_new["input_size"]=a.slider("Input text size",12,22,int(site_settings["input_size"]))
                settings_new["box_radius"]=b.slider("Box corner roundness",0,32,int(site_settings["box_radius"]))
                settings_new["box_padding"]=c.slider("Box inner spacing",8,36,int(site_settings["box_padding"]))
                settings_new["content_width"]=st.slider("Content width",800,1600,int(site_settings["content_width"]))
                apply_design=st.form_submit_button("Save site design",type="primary")
            if apply_design:
                write_json(SETTINGS_FILE,settings_new); st.success("Design settings saved."); st.rerun()
            if st.button("Reset design to default colours and sizes"):
                write_json(SETTINGS_FILE,DEFAULT_SETTINGS); st.success("Default design restored."); st.rerun()

        with tabs[5]:
            st.subheader("Owner ID, password and recovery")
            with st.form("change_owner_credentials"):
                old_password=st.text_input("Current password",type="password")
                change_id=st.text_input("New owner ID (leave blank to keep current)")
                change_pw=st.text_input("New password (leave blank to keep current)",type="password")
                change_pw2=st.text_input("Confirm new password",type="password")
                change_submit=st.form_submit_button("Update owner account")
            if change_submit:
                current=auth_record()
                if not password_matches(old_password,current.get("password",{})): st.error("Current password is incorrect.")
                elif change_id.strip() and len(change_id.strip())<4: st.error("Owner ID must contain at least 4 characters.")
                elif change_pw and (len(change_pw)<12 or change_pw!=change_pw2): st.error("New password must be at least 12 characters and both entries must match.")
                else:
                    if change_id.strip(): current['owner_id']=change_id.strip()
                    if change_pw: current['password']=password_hash(change_pw)
                    write_json(AUTH_FILE,current); st.success("Owner account updated.")
            st.warning("Keep your recovery code private. If you lose it, you can still change your password while signed in, but you cannot use the forgotten-account reset process without it.")
            if st.button("Generate a new recovery code"):
                current=auth_record(); code=make_recovery_code(); current['recovery_hash']=password_hash(code); write_json(AUTH_FILE,current); st.session_state['cl_new_recovery_code']=code; st.rerun()
            if st.session_state.get('cl_new_recovery_code'):
                st.code(st.session_state['cl_new_recovery_code'])
                st.download_button("Download recovery code",st.session_state['cl_new_recovery_code'],file_name="curiosity_lab_recovery_code.txt",key="recovery_download_owner")
            st.divider()
            st.subheader("Backups")
            st.download_button("Download TA2 dictionary JSON",json.dumps(ta2_terms,ensure_ascii=False,indent=2),file_name="ta2_terms_backup.json",mime="application/json")
            st.download_button("Download study materials JSON",json.dumps(study_materials,ensure_ascii=False,indent=2),file_name="study_materials_backup.json",mime="application/json")
            restore_file=st.file_uploader("Restore dictionary from a JSON backup",type=["json"],key="restore_ta2_json")
            if restore_file and st.checkbox("I understand this replaces the current dictionary",key="restore_confirm"):
                if st.button("Restore dictionary backup",type="secondary"):
                    restored=json.loads(restore_file.getvalue().decode('utf-8-sig'))
                    if isinstance(restored,list) and all(isinstance(x,dict) for x in restored):
                        save_ta2_terms(restored); st.success(f"Restored {len(restored):,} records."); st.rerun()
                    else: st.error("Backup format is not a list of records.")

elif page == "Quick quiz":
    st.title("Quiz journey")
    st.write("Climb through levels as the anatomical dictionary grows. Every level contains three short quizzes.")
    if not ta2_terms:
        st.info("Add anatomical terms first. Levels will appear automatically as the dictionary grows.")
    else:
        # Each level covers 15 consecutive dictionary entries; each level has 3 quizzes.
        # This means new levels appear automatically whenever enough new terms are imported.
        level_size = 15
        quiz_count = 3
        levels = []
        ordered = sorted(ta2_terms, key=lambda x: (x.get("number") is None, x.get("number") or 0))
        for offset in range(0, len(ordered), level_size):
            batch = ordered[offset:offset + level_size]
            quizzes = [batch[i::quiz_count] for i in range(quiz_count)]
            levels.append({"number": len(levels) + 1, "terms": batch, "quizzes": quizzes})

        st.markdown(
            f'<div class="dictionary-intro"><strong>🌈 {len(levels)} level(s) available</strong><br>'
            f'{len(ordered)} terms loaded · 15 terms per level · 3 quizzes per level. '
            'The final level can be shorter until more terms are added.</div>',
            unsafe_allow_html=True,
        )
        level_labels = [f"Level {lv['number']} · TA2 #{lv['terms'][0].get('number')}–#{lv['terms'][-1].get('number')}" for lv in levels]
        selected_level_label = st.selectbox("Choose a level", level_labels, key="ta2_quiz_level")
        level_index = level_labels.index(selected_level_label)
        selected_level = levels[level_index]
        quiz_labels = [f"Quiz {i+1} · {len(qset)} questions" for i, qset in enumerate(selected_level["quizzes"])]
        selected_quiz_label = st.radio("Choose one of the three quizzes", quiz_labels, horizontal=True, key=f"ta2_quiz_pick_{level_index}")
        quiz_index = quiz_labels.index(selected_quiz_label)
        quiz_terms = selected_level["quizzes"][quiz_index]

        def answer_for(item):
            return item.get("uk_english") or item.get("us_english") or ((item.get("english_synonyms") or [""])[0])

        def build_question(item, pool, index):
            correct = answer_for(item)
            distractors = []
            for other_item in pool:
                candidate = answer_for(other_item)
                if candidate and candidate.casefold() != correct.casefold() and candidate not in distractors:
                    distractors.append(candidate)
            # Add alternatives from the wider dictionary if a small final quiz needs them.
            for other_item in ordered:
                candidate = answer_for(other_item)
                if candidate and candidate.casefold() != correct.casefold() and candidate not in distractors:
                    distractors.append(candidate)
                if len(distractors) >= 3:
                    break
            options = [correct] + distractors[:3]
            # Stable ordering per item; correct answer position varies without random dependencies.
            shift = (int(item.get("number") or index) % len(options))
            options = options[shift:] + options[:shift]
            return {"prompt": f"What is the English equivalent of ‘{item.get('latin_term', '')}’?", "answer": correct, "options": options, "term": item}

        questions = [build_question(item, quiz_terms, i) for i, item in enumerate(quiz_terms) if answer_for(item)]
        if not questions:
            st.warning("This quiz has no terms with an English equivalent yet.")
        else:
            state_key = f"ta2_quiz_state_{level_index}_{quiz_index}"
            if state_key not in st.session_state:
                st.session_state[state_key] = {"index": 0, "score": 0, "answered": False, "complete": False}
            state = st.session_state[state_key]
            st.progress((state["index"] + (1 if state["answered"] else 0)) / len(questions))
            st.caption(f"Level {level_index+1} · Quiz {quiz_index+1} · {len(questions)} question(s)")
            if state["complete"]:
                st.success(f"Quiz completed! Score: {state['score']}/{len(questions)}")
                st.button("Try this quiz again", type="primary", on_click=lambda: st.session_state.__setitem__(state_key, {"index": 0, "score": 0, "answered": False, "complete": False}))
            else:
                q = questions[state["index"]]
                st.subheader(f"Question {state['index']+1} of {len(questions)}")
                st.markdown(f"### {q['prompt']}")
                st.caption(f"TA2 term number {q['term'].get('number')}")
                answer_key = f"answer_{level_index}_{quiz_index}_{state['index']}"
                choice = st.radio("Select the correct answer", q["options"], key=answer_key)
                if not state["answered"]:
                    if st.button("Check answer", type="primary"):
                        state["answered"] = True
                        if choice == q["answer"]:
                            state["score"] += 1
                        st.rerun()
                else:
                    if choice == q["answer"]:
                        st.success("Correct! Great work.")
                    else:
                        st.error(f"Correct answer: {q['answer']}")
                    st.info(f"Latin term: {q['term']['latin_term']} · English equivalent: {q['answer']}")
                    if state["index"] < len(questions) - 1:
                        if st.button("Next question", type="primary"):
                            state["index"] += 1
                            state["answered"] = False
                            st.rerun()
                    else:
                        if st.button("See my result", type="primary"):
                            state["complete"] = True
                            st.rerun()

elif page == "About":
    st.title("About Curiosity Lab")
    st.write(
        "Curiosity Lab is an independent educational project designed to make "
        "scientific concepts easier to explore through clear explanations and practice."
    )
    st.warning(
        "This is an early prototype. Content is for general education, not diagnosis "
        "or medical decision-making. We are reviewing references and improving the "
        "content before a public launch."
    )
    st.subheader("Our content principles")
    st.markdown("""
    - Prefer reputable textbooks and scientific institutions.
    - Keep definitions and simplified explanations distinct.
    - Provide references so learners can investigate further.
    - Correct errors transparently.
    - Preserve source attribution and check permissions before redistributing source material.
    """)
    st.caption("Contact: Add a dedicated project email before public launch.")
