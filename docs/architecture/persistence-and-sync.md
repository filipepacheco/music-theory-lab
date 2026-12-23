# Persistence and cloud sync

## Local database (sql.js)

- `src/services/db.ts` manages a sql.js SQLite database. It is stored in IndexedDB as one binary blob.
- `src/services/savedLibrary.ts` is the stable CRUD façade. Hooks and the store use the façade, never `db.ts`.
- `initDB()` is a module-level singleton. It initializes lazily and seeds the example progressions from `PROGRESSION_EXAMPLES`.
- The WASM binary is served from `/sql-wasm.wasm`. The `postinstall` script copies it to `public/`.

| Table | Content | Access |
|---|---|---|
| progressions | Saved progressions. Examples are seeded one time with `is_example = 1`, and users cannot delete them. | `useSavedProgressions` |
| `songs` | Transcriptions: title, artist, key, mode, BPM, preset ID, sections as JSON. | `useSongs` |
| structures | Arrangements: title, artist, bars as JSON, sections as JSON. | The structures façade, called from the store. |

## API routes (`api/`, Vercel serverless, Turso/LibSQL)

| Route | Methods | Scope |
|---|---|---|
| `api/progressions.ts` | GET, POST, DELETE | Device: rows are owned by `device_id`. |
| `api/songs.ts` | GET, POST, DELETE | Global: `GET` returns the rows of each device, `DELETE` removes by id only. |
| `api/structures.ts` | GET, POST, DELETE | Global, same as songs. |
| `api/chart-audio.ts` | GET, PUT, POST | Global: the recordings of the Biblioteca charts. |

- Each route inlines its Turso client. There is no shared module.
- POST is a batch upsert.
- The routes need `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN`.
- Songs and structures have no authentication: all devices see and manage the same libraries.

## Client sync (`src/services/sync.ts`)

- `syncAll()` runs on the first library use, and again when the tab gets focus, with a 30 s cooldown.
- Each upsert and push is an idempotent `INSERT OR REPLACE`. A second run is safe and retries a push that failed.
- `useCollection` hooks read their lists again on the same focus event, so a mounted list updates without a reload.

| Collection | Merge | Pull |
|---|---|---|
| Progressions | Union: each side pushes its local-only records. | Scoped by `device_id`. |
| Songs | Last write wins by `updated_at`. | `pullSongs` sends no `device_id`. |
| Structures | Last write wins by `updated_at`. | `pullStructures` sends no `device_id`. |

The push helpers (`pushProgression`, `pushSong`, `pushStructure`, `pushDelete*`) are fire-and-forget. They swallow errors, so a sync failure never blocks the UI.

## Chart recordings (`src/services/chartAudioSync.ts`)

- The recording of an imported chart (from a package, or attached by the user) goes to Turso. The recordings of the analysed tracks (`localAudioSource.ts`) stay in the browser.
- `compressRecording.ts` makes a WAV (Rock Band, Guitar Hero stems) a 192 kbit/s MP3 before the upload. The browser of the import keeps the WAV. LAME adds 1105 frames of delay, so the same count is cut from the start; without that, the recording is 25 ms behind the chart.
- A Vercel function takes at most 4.5 MB, so a recording travels in 1 MB chunks: a `PUT` for each chunk, then a `POST` that lists the recording only when all of its bytes are there. A recording above 64 MB is not sent.
- The version is `updatedAt`, and the last write wins. A recording linked before versions existed is sent when the cloud has none, and is never replaced by the one of another device.
- The upload runs after the chart sync, because the route takes a recording only for a chart that is not deleted. The list `GET` drops the recordings of deleted charts.
- A download runs only when a chart opens with no local recording. It is then kept in IndexedDB.
- `.vercelignore` keeps `api/**/*.test.ts` out of the deployment, so a test does not count as a function.
