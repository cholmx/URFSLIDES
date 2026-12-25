# Worship Presenter

Simple, cloud-based presentation software for church services: songs, sermon slides, looping
slides and announcements, with a live operator view and a separate projector output.

**Status: Phase 2 (songs, themes, text fit).** See the product plan for the full roadmap.

## What works now
- Team login (first visitor creates the church account and becomes admin; admin adds members)
- Shared song library: paste lyrics, sections (Verse / Chorus / Bridge…) are detected automatically
- Services made of typed groups: Song, Sermon, Looping, Announcements, Welcome
- Operator view: color-coded slide grid (colors are operator-only), live preview, next-up line
- Live controls: click or arrow keys / Space to advance, `B` blank, `L` logo, `F` hold, `U` undo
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

## Added in phase 4

- **Multiple outputs** (Output button): add as many as you need, each with its own private link, name, type and aspect ratio (16:9, 16:10, 4:3). Pictures/video are letterboxed when they don't match. "New link" revokes an old link instantly.
- **Stream / overflow overlay**: optional transparent background (text only; pictures and video stay solid). Text sits in a top, middle or bottom band with presets (lower third, wide lower, top banner, upper third, full frame) and sliders for height, edge distance and width, with a live preview. Use it as an OBS/vMix browser source.
- **Stage monitor**: current slide, next slide and a clock.
- Each output can be silent (default for stream and stage) or play sound.
- Settings changes reach open output pages immediately and are remembered for offline use.
- **Video backgrounds**: themes can use a looping, muted MP4/WebM behind the text, with a darken slider.

## Added in phase 5

- **Looping items**: click a slide and the item advances by itself (seconds per slide are adjustable) until you move on. Announcement and looping slides can have a "show from / until" date; slides outside their dates are skipped.
- **Countdown**: a corner overlay on every output while a looping or announcements item is live, or a large centered **Countdown** item. Count down to a time (weekly on chosen days, or a one-off date) or for a set length. At zero it jumps to the **Welcome** item (music fades out), or stays put if you prefer. Note: the operator's browser tab runs the timers, so keep it open during the service.
- **Welcome**: hotkey `W` jumps there any time.
- **Search anywhere** (`/` or `Ctrl+K`): slides in the service (Enter goes live), items, songs (Enter adds), media, and typed scripture references (Enter adds the passage).
- **Customizable hotkeys** (keyboard button in the top bar); `1`-`9` jump to that item.
- **Undo / redo of edits** (`Ctrl+Z` / `Ctrl+Shift+Z`), separate from "Back" (`U`) which returns to the previously live slide.
- Text now shrinks to fit a long single word instead of breaking it mid-word.

## Added in phase 6

- **Automatic merging**: if two people (or one person who was offline) edit the same service, the server combines the changes item by item. Only when both changed the *same* item differently are you asked to choose, per item, which version to keep. Version history (last 100) is the safety net.
- **Pre-service checklist** (Checklist button): saved and synced, server connection, which outputs have a page open, app and media saved for offline, missing media or fonts, empty items, countdown sanity (past dates, no Welcome item), whether the browser may clear stored data, plus a manual "before you start" list.
- **Backup outputs**: any output can be "a backup of" another and follows its layout exactly; the Outputs window shows which ones are connected right now. Keep a backup's link open on a second computer.
- **Backups you can keep**: download one service as a file, import it again, or (admin) download everything as JSON. Media files stay in the media library folder on the server.
- Existing safety: edits are saved on the device first and sync when the connection returns; outputs keep running from their last slide, and same-computer outputs need no internet.

## Added in phase 7: phone remote

- **Remote button** shows a QR code and a private link. Scan it with a phone camera: big **Next / Previous**, Blank, Logo, Hold, Back, Welcome, a tappable **slide list** (current slide highlighted), and music / video volume and playback. Swipe the slide card to go forward or back.
- The phone drives the **operator screen that was used most recently**, so only one computer reacts even if several are open. Keep the app open on that computer. The remote shows when no computer is open.
- "New link" instantly disconnects every phone on the old link. Commands are validated and rate-limited; a phone cannot change content, only move through it.
- The phone needs an internet connection (it talks to the server like the other screens).
- The QR generator is built in (no external service), so the link never leaves your server.

## Added in phase 8: Google Slides / PowerPoint import

- **Import slides** (Home tile, or the Import button inside any non-song item): choose a `.pptx` file, or paste a Google Slides link whose sharing is "Anyone with the link" (Viewer). In Google Slides you can also use File → Download → Microsoft PowerPoint (.pptx).
- You get a preview of every slide with tick boxes. Text becomes a text slide (the slide title becomes its label); pictures become full-screen picture slides (and are added to the media library, de-duplicated). Choose a new item type (Announcements, Sermon, Looping) or append to the open item.
- The file is read in your browser. The server only fetches the link from Google, and only from google.com hosts. Private decks get a clear "set sharing" message.
- Not imported: layouts/backgrounds, animations, videos, charts, and pictures that are not JPG/PNG/GIF/WebP. Slides that mix text and a picture become a text slide followed by a picture slide.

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

## Added: slide fade and service templates

- **Slide fade**: each output has a *When the slide changes* setting (Instant, Quick fade — the default, Smooth, Slow).
- **Service templates**: use *Save as template* in the service tools to keep a service's order of items (no dates). Choose it under *Start from → Templates* when making a new service; delete it from the same dialog.

## Added: bulk song import

- Songs tab → **Import songs**: pick many files at once (plain text, ChordPro, OpenSong) or paste several songs separated by a `---` line. Chords are removed, and a preview lets you rename or untick songs before importing. Titles already in the library are unticked.

## Running on Bolt + Supabase (phase 1)

The app now has a second backend. With a Supabase project connected it runs as a plain static site; without one, `npm start` still runs the original Node server.

**Set up**
1. In Bolt, connect the project to Supabase (Bolt Database). Bolt provides `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
2. Run the migrations in `supabase/migrations/`, in order (`…foundation.sql`, `…outputs.sql`, `…media_fonts.sql`, then `…bible_imports.sql`, then `…service_time.sql`).
3. In Supabase → Authentication, turn **off** "Confirm email" (otherwise new people must click an email link before they can sign in).
4. Publish. Bolt runs `npm run build`, which writes the site to `dist/`.
5. Open the site. The first person to sign up becomes the administrator. After that, only invited emails can sign up (Team → Invite, then they choose "I was invited — create my account").

**Updating a site that is already running on Bolt**
1. In Bolt, pull the latest `main` from GitHub (cholmx/urfslides).
2. If a new file has appeared in `supabase/migrations/` since you last looked, run it in Supabase → SQL Editor. The latest is `20260105000000_service_time.sql` (adds the service time). Running one twice is harmless to existing data; skip any you have already run.
3. Publish again. Bolt rebuilds `dist/`, which now includes the PDF reader in `vendor/pdfjs`.
4. On every computer that uses the app, hard-refresh (Ctrl+Shift+R, or Cmd+Shift+R on a Mac), because the page is cached for offline use. Then close and reopen the projector, stream and stage windows so they load the new version.

No database change was needed for media folders, the movable text box, the stream overlay font and colour, or PDF / picture-folder import.

**Moved so far:** sign-in and team, songs (including bulk import), services with version history and conflict merging, templates, themes, church settings, **output screens (projector, stream overlay, stage monitor), live sync, and the phone remote**.
**Also moved:** the media library (pictures, video, music) and imported Google fonts. Files are kept in two public Supabase Storage buckets, `media` and `fonts`, under unguessable names (so the projector pages need no login). Uploads are limited by your Supabase plan: the free plan allows 50 MB per file; raise it under Supabase → Storage → Settings for bigger videos.
**Also moved (phase 4):** scripture and Google Slides import.
- The World English Bible is a file that ships with the site (`bible-web.bin`); the browser reads it directly, so lookups and search are instant and keep working offline once it has loaded. Translations the team imports are stored in the `bible_imports` table.
- Google Slides links need one small server-side helper, because Google doesn't let a web page fetch a deck directly. Deploy the Edge Function in `supabase/functions/google-slides` (Bolt: ask it to deploy that function). Uploading a `.pptx` file works without it.

**Everything in the app now runs on Supabase.** The original Node server (`npm start`) still works on its own for local use.

**How live sync works on Supabase:** it uses Realtime *broadcast* channels. Each output screen listens on its own channel named after its secret link, the phone remote on one named after the remote link, and operators on a team channel named by a key only team members can read. Regenerating a link retires its channel. If two computers have the operator screen open, the phone drives the one used most recently. Slides still reach the projector with no internet when it runs on the same computer as the operator screen.

**Local checks**: `npm run dev` builds and serves `dist/`. `supabase/tests/` holds the SQL access-rule test, a small fake Supabase used to test the app without a real project, and the adapter test.

## Not built yet
NDI output, chords / lead sheets, CCLI reporting.

## Before you go live on Supabase (checklist)

1. Run the four migrations in `supabase/migrations/` in order (they are safe to run twice).
2. Supabase → Authentication: turn **Confirm email** off, and make sure **Realtime** is enabled.
3. Deploy the `google-slides` Edge Function (only needed for Google Slides links).
4. Raise the Storage upload limit if you use large videos (Storage → Settings).
5. Open the site and create the first account — it becomes the admin. Everyone else joins through an invite from Team.
6. Run `supabase/tests/audit.sql` in the SQL editor: every line should start with `ok`. It checks that signed-out visitors can touch nothing, every table is protected, and uploads can't carry scripts.

Checked with a local stand-in for Supabase: sign-in, saving with conflict merge, live sync to projector/stage/phone, uploads, fonts, scripture, offline start, and editing offline then syncing on reconnect. Not yet checked on a real Supabase project: do one test service end to end before Sunday.
