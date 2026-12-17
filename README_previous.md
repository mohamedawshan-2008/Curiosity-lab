# Curiosity Lab v0.6

A local Streamlit learning prototype. This update expands the TA2 anatomical dictionary to all **7,113 numbered records** from the supplied FIPAT *Terminologia Anatomica*, 2nd edition (2019).

## Included
- Existing learning library and quick quiz
- Anatomical dictionary with Latin-first / English-first display
- Search across Latin terms, English equivalents, synonyms and other source text
- Chapter and category filters
- TA2 CSV/JSON importer with preview and duplicate checks
- Complete TA2 record sequence 1–7,113 in `data/ta2_terms.json`

## Run on Windows

Open PowerShell in this folder, then run:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
python -m streamlit run app.py
```

To open on a tablet connected to the same Wi-Fi network:

```powershell
python -m streamlit run app.py --server.address 0.0.0.0 --server.port 8501
```

Then open `http://YOUR-LAPTOP-IP:8501` on the tablet.

## TA2 source and data notes

Source: FIPAT. *Terminologia Anatomica*. 2nd ed. FIPAT.library.dal.ca, 2019. The supplied PDF identifies the publication as CC BY-ND 4.0; it states that individual terminology terms are public domain, and asks users to cite the terminology when describing terms as part of the international standard. Review licensing and permission requirements before publishing a derivative arrangement or redistributing modified source material.

The first 350 records retain the existing Curiosity Lab metadata and user-reviewed additions. Records 351–7,113 were extracted from the supplied PDF table. Blank source cells remain blank; no definitions were invented. `source_page` records the PDF page for traceability. The original extraction files and extraction report are retained in `source_data/`.

The extraction report flags that wrapped table cells should be visually reviewed before public release. In particular, check multi-line cells against the PDF.

## Prototype limitations

This remains a local prototype. It does not provide user accounts, private per-user notes, multi-user moderation, secure public hosting, or payments. Do not expose the local importer publicly. Educational descriptions are blank intentionally and should be written and reviewed separately.


## Version 1.0 updates

- Each main section has its own URL using the `view` query parameter, so refreshing or sharing a section URL returns to that section.
- The anatomical dictionary displays 50 records per page instead of rendering all 7,113 expanders at once. Use Previous/Next or Go to page; the current dictionary page is stored in the URL as `dict_page`. Search and chapter/category filters apply before pagination.
- Added an in-app Light/Dark appearance selector with separate high-contrast colour palettes.

The TA2 dataset remains 7,113 records (numbered 1–7,113). This update changes how records are displayed, not the source data.


## v1.0 appearance update
- Added a website-controlled Light/Dark theme button in the sidebar.
- Theme selection is stored in the URL as `?theme=light` or `?theme=dark`, so it can be bookmarked and survives refreshes.
- Reworked the final theme layer to style the complete Streamlit page, sidebar, headings, text, inputs, dropdowns, expanders, alerts, metrics, tables, uploader, and buttons.
- Theme selection is independent of the operating-system/browser colour preference.

## v1.0 update
- Improved dark-theme text contrast across Markdown, captions, widget labels, form controls, expanders, tabs, sidebar navigation, and data displays.
- Added higher-specificity theme rules so older light-theme styles cannot make dark-theme text difficult to read.


## v1.0 — General Anatomy learning-content pilot

- Added beginner-friendly descriptions for TA2 records 1–60 (General Anatomy).
- Added licensed Wikimedia Commons anatomical illustrations for directional terms and body planes, with image credits, source links, and CC BY-SA 4.0 attribution.
- Added per-record content status and image metadata fields; records without a suitable verified illustration remain visibly pending.
- This is a pilot, not a claim that all 7,113 records are complete. Remaining records are intentionally left for chapter-by-chapter research and review.


## v1.1 image attribution update

Image credits and licence details are displayed clearly below each illustration. The pilot includes one verified CC BY 4.0 introductory anatomical-position illustration; other records remain pending until an accurate, suitably licensed image is identified.


## Owner account and control studio (v1.2)

Open **Owner login / studio** in the sidebar. On first launch, create your owner ID and a strong password (12+ characters). A recovery code is generated and shown once: download it and keep it somewhere private and separate from this project. The app stores salted PBKDF2 password hashes, not the plaintext password or recovery code. If you forget the owner ID or password, use the recovery code on the sign-in screen to replace both.

The owner studio provides record creation/editing/deletion/reordering, image uploads and source attribution fields, study-material management, global design controls, credential changes and JSON backups. Owner account data is stored in `data/owner_auth.json`; design settings in `data/site_settings.json`; study materials in `data/study_materials.json`; uploaded images/files in `assets/`. Keep these files and folders when updating the application.

**Security note:** this is a local/small private deployment owner gate, not a production-grade multi-user identity system. Do not expose the Streamlit development server directly to the public internet. For a public SaaS deployment, move authentication, password reset, uploads and database storage to a properly secured hosted backend with HTTPS, rate limiting, CSRF/session protections and email-based recovery. Anyone with direct filesystem access to the project can modify local files.
