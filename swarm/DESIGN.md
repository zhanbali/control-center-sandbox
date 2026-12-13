# Design: the monthly packet page (direction B, "Thread")

**What this is for:** how the monthly packet page looks and why. The picked page is `DESIGN-mockup-b.html` (from commit 7e30c1a35ec3 of `claude/cc-510-mockups`); the renderer reproduces its markup and styles with real data.
**Last made true:** 12 Dec 2026.

Direction picked by the owner (via the Front desk, 12 Dec 19:58 UTC): each uncertainty is a question heading; its experiments hang off a drawn branch; each result sits under its experiment with a shape plus a word (filled = worked, hollow = failed, half = inconclusive); a correction sits inside the result it corrects; an open experiment ends in a dashed amber ring. A side column holds month, counts, open items and the chain fingerprint (on top on phones).

Differences from the mockup that the contract requires: escape `'` as `&#39;`; no firm line (only the project name); strings from the packet only.

Kit rules applied (Thmic design kit, UI UX Pro Max ids): color-contrast, color-not-only (shape and word, never colour alone), heading-hierarchy (h1 project, h2 question), number-tabular, long-token-wrapping (`overflow-wrap:anywhere` on text and hashes), horizontal-scroll (none at 390), reduced-motion (no motion at all), line-length-control (max 62-66ch).
Not-AI-ish check: no gradient text, no glow, no hover lift, no emoji icons, no stock art, one accent colour (amber) used only for "still open".
