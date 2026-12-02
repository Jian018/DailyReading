# Original source inventory

Actual input: the user's local `Docking (1)` folder, containing 41 JPG files, 144,699,020 bytes. No ZIP was supplied. All originals were copied unchanged into the private library, outside the public repository. SHA-256 validation of all 41 private copies passed.

The authoritative file-level inventory is private `source-inventory.json`: filename, type, bytes, SHA-256, pages, dimensions/orientation, module, OCR text, caption candidates, duplicate relationship, asset IDs, quality/uncertainty and processing state. Raw OCR JSON, word bounding boxes and source-library records are retained alongside it. Do not commit these inventories: they contain private source text.

Photographs cover 78 unique identified printed pages through page 86. Missing in the supplied extract: 1, 2, 3, 4, 5, 6, 40, 41. `IMG_9447.JPG` and `IMG_9448.JPG` visibly repeat pages 56–57; the bytes differ and both originals are preserved. Page mappings are dataset-specific, not inferred for future arbitrary uploads. The book title and edition could not be reliably established.

All 41 files produced local Windows English OCR. OCR includes errors and must be compared with photographs before quoting labels or using technical numbers. Orientation is corrected in derivatives; outer margins are trimmed and pages approximately split. Perspective/book curvature is retained; no dewarping or reconstructed label is represented as original evidence.

Recheck with `node scripts/docking/verify-library.mjs PRIVATE_DIRECTORY`. The command reads hashes and references without printing source text or making network requests.
