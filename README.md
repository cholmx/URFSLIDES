# Worship Presenter

Simple, cloud-based presentation software for church services: songs, sermon slides, looping
slides and announcements, with a live operator view and a separate projector output.

**Status: Phase 1 (foundation).** See the product plan for the full roadmap.

## What works now
- Team login (first visitor creates the church account and becomes admin; admin adds members)
- Shared song library: paste lyrics, sections (Verse / Chorus / Bridge…) are detected automatically
- Services made of typed groups: Song, Sermon, Looping, Announcements, Welcome
- Operator view: color-coded slide grid (colors are operator-only), live preview, next-up line
- Live controls: click or arrow keys / Space to advance, `B` blank, `L` logo, `F` freeze, `U` undo
- Edit a slide while it is live; the output updates without interruption
- Projector output page (`/output/<private-token>`) kept in sync over WebSocket
- Autosave, version history with restore, conflict detection between team members
- Offline safety: app shell is cached, services are cached locally, edits made offline are kept
  and synced on reconnect, and the output keeps following the operator on the same computer
  with no internet (BroadcastChannel)

## Run it
Requires Node 22.5+ (uses the built-in SQLite).

```bash
npm install
npm start          # http://localhost:3000
npm test
```

Environment variables: `PORT` (default 3000), `DB_FILE` (default `data/worship.db`).
Run it behind HTTPS in production so login cookies are marked secure.

## Layout
- `server/` Express API, SQLite storage, auth, live-sync WebSocket
- `public/` operator app (`app.js`), projector output (`output.js`), shared helpers (`lib.mjs`), service worker
- `test/` API, auth, sync and lyrics-parser tests

## Not built yet (later phases)
Scripture (WEB) and import, media and music, multiple outputs and the transparent stream overlay,
16:10 / 16:9 / 4:3 layouts, countdown overlay, looping playback, stage monitor.
