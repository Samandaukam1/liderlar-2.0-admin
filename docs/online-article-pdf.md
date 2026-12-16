# Published article PDF

Published online articles have a **PDF yuklab olish** action. The dialog fetches the
current published title, author, excerpt/subtitle and complete content from the
server. No external ChatGPT visit, DOCX upload or pasted JSON is required for PDF
export. Source tables and committed inline figures are reused automatically.

The desktop dialog places a source preview / generated PDF on the left and optional
PDF-only fields on the right; on phones the fields appear above the preview.

- Author name starts from the candidate's saved name. Add university, faculty,
  direction, group or position one per line. Edit/remove the whole author block.
- Add, edit or remove a scientific supervisor, with the same multiline fields.
- Annotation starts from the article's saved excerpt (or subtitle). Expand it to a
  full annotation, remove it, or enter optional keywords. Nothing is invented from
  absent source fields. English/other-language sections already in the body remain.
- These fields affect this PDF only; they do not overwrite the publication or its
  candidate profile. The dialog retains edits while mounted, including close/reopen.
  Additional export metadata is not persisted to the database. No migration needed.
- Downloaded PDFs are not stored in Supabase. Figure assets remain in existing media
  storage. Older JSON extraction modules are retained for compatibility/tests but
  are no longer part of the PDF download flow.

## API and source integrity

`GET /api/admin/articles/journal-pdf?articleId=<uuid>` requires `articles.view` and
returns only a published article with initial PDF detail fields (`private, no-store`).
`POST` accepts `articleId`, the `updatedAt` source version and optional PDF `details`.
It does **not** accept user-provided title, content or article JSON. It reloads the
published record before generating, rejects stale versions with 409 and records an
`article.pdf_exported` audit event. It performs no article/profile database updates.

Only committed candidate-gallery figure URLs are loaded. No arbitrary remote URLs,
redirects, data or script URLs are fetched. Already-persisted figure references stay
usable if the article author was reassigned. Downloads cap source images at 32 MB
total; image decoding is limited to 40 million pixels and resized inside 1800px.

## Journal layout

The static template is `public/assets/journal/blank-journal-layout.pdf`. Page one is
reused as a background on as many A4 pages as needed, with new page numbers. Tinos
regular/bold is bundled as a Times New Roman metric equivalent, not Times New Roman.

Compact layout: main text 11.5 pt, exact 14.5 pt leading, 22 pt first-line indent,
5 pt paragraph gap; centered bold main title 12 pt, 13 pt after; balanced 57 pt side
margins, 85 pt top and 66 pt bottom. Author lines have 3 pt after, then 12 pt after the
name. Prose section headings run into their next paragraph in bold. Bibliography
headings remain separate; reference text is 10.5 pt / 13 pt leading, no first indent.
The banner, footer and page numbering retain the supplied journal artwork.

## Tables and inline images

Both projects use exactly the same `rich-text.ts` parser. No article migration or
backfill is needed. Existing plain paragraphs, headings, lists and quotes retain
public rendering; only explicit table/figure syntax receives new rendering.

- Tables use `| A | B |` rows and a `| --- | ---: |` separator. Empty cells and escaped
  `\|` survive. Limits: 24 columns / 500 body rows per table. Malformed/oversized
  tables stay literal text, never silently truncate. Merged DOCX cells must be
  faithfully flattened; visual row/column spans are not part of this format.
- Online article import accepts standalone `{{image:1}}` slots with optional
  `images: [{"id":"1","alt":"Description","caption":"Source caption"}]`.
  Each slot has one matching entry, at most 20 figures. Upload corresponding
  JPG/PNG/WebP through the existing signed-upload and media-commit endpoints, 8 MB
  each. Missing figures block publication. Existing four-field JSON still works.
- Before persistence slots become standalone internal directives:
  `::image {"id":"1","url":"https://…","alt":"…","caption":"…"}`.
  Reopening the editor restores editable slots and existing image URLs. Unrelated
  source text, CRLF and reference numbering are retained in content/revisions.
- Public/admin figures retain aspect ratio and captions. Mobile tables scroll
  inside their own container. PDF tables repeat headers across page breaks, split
  tall rows and split more than six columns into readable groups, repeating the
  first column. PDFs reuse saved figure images; no second upload is necessary.
- The editable article-creation prompt is extended on read when an older stored
  prompt lacks the new media protocol. Stored prompt text is not overwritten.
  Online summaries remain capped at 400 characters; PDF-only annotation can be full.

## Validation

`tests/journal-export.test.ts` exercises optional people/annotation fields, source
integrity, the real GET/POST handler with isolated auth/database dependencies,
publication and permission guards, stale-version rejection and tampered requests.
`journal-pdf`, `article-media`, existing import/edit/rich-text tests and public
article-media/reading tests cover rendering and backwards compatibility.

Browser review mounts the actual dialog with React and an isolated local article
fixture: edit author metadata, add/remove supervisor, remove author and download
both PDFs at desktop/mobile sizes, with no production database access. Renderer
review checks table scrolling without page overflow and real figure loading. PDF
review checks all 90 values in a long-table fixture, repeated headers, captions and
final references. Temporary review files and sample PDFs in `output/` are not
production content and should not be committed.
