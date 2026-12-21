# Worship Presenter

Simple, cloud-based presentation software for church services: songs, sermon slides, looping
slides and announcements, with a live operator view and a separate projector output.

**Status: Phase 2 (songs, themes, text fit).** See the product plan for the full roadmap.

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

## Added in phase 2
- **Themes:** 8 presets plus your own (gradient or solid background, font, weight, size margin,
  alignment, vertical position, shadow, ALL CAPS). Set a church default, override it per service
  or per item. Every output follows the theme of the item that is live.
- **Google Fonts import:** type a font name and the server downloads it once and stores it with
  your data (`data/fonts`). Outputs load it from your own server and the offline cache, with no live
  calls to Google on Sunday. Only Google's two font hosts are ever contacted.
- **Song arrangements:** play sections in any order and repeat them (Verse 1, Chorus, Verse 2,
  Chorus, Bridge, Chorus) without duplicating lyrics. Choose 2–8 lines per slide.
  "Update from song" rebuilds an item's slides from the library version.
- **Paste-and-go** for Sermon, Looping, Announcements and Welcome items: paste text and split it
  into slides by blank line, by line, or every 2–4 lines.
- **Text-size warning** on slides with so much text that it will be small on screen.

## Added in phase 3

- **Scripture**: bundled World English Bible (public domain). Type a reference ("John 3:16-18"), choose verse numbers and slide size, and it splits into slides with the reference shown below the text. Keyword search; import other translations (text, CSV, JSON, Zefania, OSIS) with a required license note.
- **Media library**: upload images, videos and music (drag and drop, progress, rename, delete). Files are content-addressed, type-checked by their bytes, and streamed to disk.
- **Media slides** (images/video, fit or fill, loop, mute) and **picture backgrounds** in themes.
- **Background music** per item: fades in on go-live, keeps playing under the slides, fades out when you move on; manual play/stop, music and video volume, video pause/restart, music ducks under video with sound.
- **Offline media**: every file a service uses is saved on this device when you open it ("Media saved for offline").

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
