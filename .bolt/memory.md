# Project memory

## Product intent & audience

- App: "Worship Presenter" — a church presentation tool for live services.
- Audience: church tech/AV operators controlling projector/stream outputs during a service from a separate operator screen.
- Core use cases: songs, sermon slides, announcements, countdowns, scripture, media-driven presentations.

## Brand personality & voice

- Not yet established; product tone in UI seems practical, operator-focused.

## Visual design & UX direction

- Operator view: color-coded slide grid, live preview, keyboard shortcuts, searchable "jump to anything" bar, edit-while-live, undo/redo.
- Output pages support fade transitions and configurable screen shapes (16:9, lower-third transparent overlay, stage monitor, backup outputs).
- UX emphasis on reliability during live services (offline caching, autosave, version history, merge on concurrent edits).

## Decisions, constraints & rationale

- Supabase database is set up and verified (4 migrations applied; 13 tables: church account, team members/invites, songs, services with version history + templates, themes, outputs, media, fonts, Bible translations). RLS enabled on all tables; church row seeded; outputs empty as starting state. Supabase is now the data layer (earlier local-file DB / manual Node server approach superseded).
- Security scanner shows 29 warnings, mostly unauthenticated-callable helper functions — assessed as intentional because public output pages and the phone remote must read data via private links without team login. Left as-is unless user requests a deeper security pass.
- Team accounts: first login creates church account + admin; admin adds team members. Keep authentication requirements referenced only; no credentials stored in memory.
- Outputs: multiple separate output pages, each with a private link. Keep links/tokens out of memory.
- Feature status (done, verified in code): team accounts, song library (auto section detection Verse/Chorus/Bridge, reorderable), service builder (songs, sermon, looping slides, announcements, welcome, countdown), operator view, multi-output projector/stream pages, scripture (bundled public-domain Bible, reference parsing like "John 3:16-18", importable translations), media library (images/videos/music as slides/backgrounds), QR-code phone remote (next/prev, blank, logo, volumes), collaboration (autosave, version history, merge), offline caching, import (PowerPoint, Google Slides links, bulk text-file song import).
- Not yet built (planned): NDI output, chords/lead sheets, CCLI reporting.

## Open questions & assumptions

- Whether to do a deeper security pass on the unauthenticated-callable helper functions (currently intentionally left).
- Which remaining feature (NDI, chords, CCLI) to prioritize next.
- User should report any empty/broken behavior in the app for tracing, since the database was verified rather than rebuilt.