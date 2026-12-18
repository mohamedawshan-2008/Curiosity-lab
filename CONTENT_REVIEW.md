# Content review — Curiosity Lab v0.6

## TA2 dictionary status
- Expected numbered records: 7,113
- Imported records: 7,113
- ID range: 1–7,113
- Missing IDs: 0
- Duplicate IDs: 0
- First 350 records: retained from the existing Curiosity Lab dataset, including its metadata and additions.
- Records 351–7,113: extracted from the supplied FIPAT TA2 PDF and assigned chapter metadata using the chapter headings on table pages.
- Blank source fields: retained as blank.
- Definitions/descriptions: not generated.
- Source page: stored per record.

## Review still required
The extraction is text-based. Review wrapped/multi-line cells and any unusual table alignment against the original PDF before public publication. Do not treat the successful record-number validation as proof that every cell has been visually verified.

## Attribution and permissions
FIPAT. *Terminologia Anatomica*. 2nd ed. FIPAT.library.dal.ca. Federative International Programme for Anatomical Terminology, 2019. The source PDF states CC BY-ND 4.0 and notes that individual terms are public domain. Confirm requirements for any derivative presentation, translations, or redistribution before release.

## Product limitations
This version is still a local prototype, not a production multi-user service. Authentication, per-user private notes, contribution review workflows, secure hosting, payments, and marketplace features are not implemented.


## v1.0 interface note
The site now has an explicit website-level Light/Dark theme toggle. Both themes apply coordinated styling across the full interface and are persisted in the URL (`theme=light` or `theme=dark`). Browser/OS appearance should not override the selected site theme.

## v1.0 update
- Improved dark-theme text contrast across Markdown, captions, widget labels, form controls, expanders, tabs, sidebar navigation, and data displays.
- Added higher-specificity theme rules so older light-theme styles cannot make dark-theme text difficult to read.


## v1.0 learning-content pilot

Records 1–60 in General Anatomy now have plain-English educational descriptions. Records 2–45 share the licensed Standard Anatomical Positions diagram where relevant; records 46–52 share the licensed Human Anatomy Planes diagram. Records 53–60 have descriptions but are awaiting a suitable dedicated or grouped image. These are pilot drafts and should be editorially checked before public release. Image attributions and CC BY-SA 4.0 licence links are stored on each record. The other 7,053 records remain untouched and are not represented as complete.


## Image sourcing standard (v1.1)

- Use clear, textbook-style anatomical illustrations with a plain white or light-neutral background and accurate proportions.
- Show only images that match the specific term or a clearly stated introductory concept; do not reuse an unrelated image merely to fill space.
- Display image title/caption, descriptive alt text, creator/source, licence, and a clickable source page immediately below the image.
- Older editions may be considered, but age and a visible credit do not remove copyright restrictions. Use copyrighted Saladin or Ross & Wilson figures only with permission or another documented reuse right.
- Prefer CC BY, CC0, or public-domain material for a future commercial platform. Check each individual image's licence; do not assume a whole textbook or site has one licence.
- If no suitable image with compatible rights is verified, leave the record as illustration pending.

### Verified image added in v1.1

- Record: 1 — *Termini generales* (General terms), used as a chapter-level introductory reference to standard anatomical position.
- Illustration: Human Bio Media, “Anatomical Position” (male figure).
- Source page: https://www.humanbiomedia.org/anatomical-position-media/
- Direct image: https://www.humanbiomedia.org/illustrations/body-introduction/anatomical-position/male-anatomical-position.png
- Licence: CC BY 4.0. Required attribution: “Access for free at https://humanbiomedia.org/”.
- This is a single introductory illustration, not a claim that all 60 pilot records have images. Other records remain pending until a suitable image is verified.


### Additional verified plane illustration

- Records: 46–52, the reference and named anatomical planes.
- Illustration: David Richfield (2014), “Human anatomy planes”, Wikimedia Commons.
- Source: https://commons.wikimedia.org/wiki/File:Human_anatomy_planes.jpg
- Licence: CC BY-SA 4.0 (also offered under other listed licences on the file page); reused unchanged.
- The earlier generic directional-position image has been removed from records 2–45 because it was being repeated where it did not clearly illustrate each individual term. Those records now correctly show “illustration pending”.


## Owner tools review (v1.2)
- Owner studio access is restricted to authenticated Google accounts listed in the private Streamlit `[curiosity_lab].owner_emails` allowlist. No public first-run owner registration or password-recovery flow exists.
- Password and recovery code stored as salted PBKDF2-HMAC-SHA256 hashes.
- Owner-only record editor: add, edit, delete and move records up/down; attach images and attribution metadata.
- Study material add/edit/delete, optional file uploads and links.
- Global design controls for colours, font family, text sizes, box radius/padding and content width.
- JSON dictionary/material backups and dictionary restore.
- Local owner gate only; not suitable as a public internet SaaS authentication system without a hardened backend.
