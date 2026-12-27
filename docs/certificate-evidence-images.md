# Admin certificate evidence images

In a candidate's Activity tab, certificates appear before achievements. Editors see evidence thumbnails in each certificate card. Evidence remains in the private bucket and the existing permission/audit checks still apply.

New admin uploads:

- JPEG, PNG and WebP are uploaded unchanged, after type/size/signature checks.
- PDF is converted on the admin's device with PDF.js, loaded only on demand.
- All pages, in order, are combined into a single white-backed WebP image (PNG fallback if the browser cannot encode WebP).
- Limits: input/output 10 MB, 1–10 PDF pages, canvas up to 12 million pixels and 16,000 px in height. Oversized or password-protected PDFs fail before upload; the prior evidence stays intact.
- Only the resulting image is signed/uploaded/confirmed; the admin upload API rejects raw PDF. The cabinet's existing upload workflow and shared legacy PDF rules are unchanged.
- No PDF rendering occurs on Vercel for these new image uploads. The main website already serves image evidence directly, so no main-site change or schema migration is needed.

Existing PDFs remain unchanged. Admin cards lazily render their previews on the device, at most two concurrently. These temporary previews are not persisted. The main website's existing legacy PDF handling remains available.

`scripts/prepare-pdfjs-assets.mjs` creates version-matched same-origin PDF.js worker, font, CMap and decoder assets. It runs on install, before development and before build. Generated files in `public/vendor/pdfjs/` are ignored by Git. No CDN or external converter receives the documents.

Validation: `node --test tests/evidence-image-layout.test.ts tests/certificate-evidence.test.ts`, TypeScript, ESLint and production build. A browser smoke test additionally verifies multipage order, raster colors, image pass-through and rejection of invalid/excessive-page files without production writes.
