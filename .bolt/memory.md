# Project memory

## Product intent & audience

- App: "Worship Presenter" — a church presentation tool for live services.
- Audience: church tech/AV operators controlling projector/stream outputs during a service from a separate operator screen.
- Core use cases: songs, sermon slides, announcements, countdowns, scripture, media-driven presentations.

## Brand personality & voice

- Not yet established; product tone in UI seems practical, operator-focused.

## Visual design & UX direction

- Operator view: color-coded slide grid, live preview, keyboard shortcuts, searchable "jump to anything" bar, edit-while-live, undo/redo.
- Output pages support fade transitions and configurable screen shapes (16:9, lower-third transparent overlay for streaming software, stage monitor, backup outputs).
- UX emphasis on reliability during live services (offline caching, autosave, version history, merge on concurrent edits).

## Decisions, constraints & rationale

- Architecture: standalone Node server (must be started manually, served at a local address); not connected to workspace Supabase — uses a local file-based database. Candidate next step: migrate data to Supabase.
- Team accounts: first login creates church account + admin; admin adds team members. Keep authentication requirements referenced only; no credentials stored in memory.
- Outputs: multiple separate output pages, each with a private link. Keep links/tokens out of memory.
- Feature status (per README, verified in code — done): team accounts, song library (auto section detection Verse/Chorus/Bridge, reorderable), service builder (songs, sermon, looping slides, announcements, welcome, countdown), operator view, multi-output projector/stream pages, scripture (bundled public-domain Bible, reference parsing like "John 3:16-18", importable translations), media library (images/videos/music as slides/backgrounds), QR-code phone remote (next/prev, blank, logo, volumes), collaboration (autosave, version history, merge), offline caching, import (PowerPoint, Google Slides links, bulk text-file song import).
- Not yet built (planned): NDI output, chords/lead sheets, CCLI reporting.

## Open questions & assumptions

- Whether to migrate storage from local file DB to Supabase.
- Which remaining feature (NDI, chords, CCLI) to prioritize next.
- No explicit user goals stated this turn beyond asking for status.