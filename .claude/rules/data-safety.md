---
paths:
  - "js/db.js"
  - "js/state.js"
  - "js/backup.js"
  - "js/assets.js"
  - "js/annotations.js"
  - "js/scanner.js"
  - "js/sources.js"
  - "js/themes.js"
  - "js/replace-rules.js"
  - "js/storage-guard.js"
  - "js/vocabulary.js"
  - "js/reading-stats.js"
  - "js/dictionary.js"
---

# Data safety (saved libraries are real user data)

## Never rename
- IndexedDB name `web-reader`, its stores (`books`, `covers`, `roots`, `categories`, `annotations`, `locations`, `assets`, `vocabulary`, `readingDays`, `kv`), and `kv` keys (`settings`, `lastBackupAt`, `lastChangeAt`, `backupSnoozeUntil`).
- Backup app id `web-reader` and existing record fields. The app is shown as "Quire" (formerly "Bookshelf"), but every internal id stays `web-reader`. Renaming any of these loses data on installed devices.

## Adding data
- Every new settings field gets a default in `DEFAULT_SETTINGS` / `DEFAULT_READER_SETTINGS`, so `mergeSettings` fills it for old saves.
- Every new record field must work when missing (old records don't have it).
- New store or index: add it in the `onupgradeneeded` block and bump `DB_VERSION`. Never drop or recreate an existing store.
- Bump `BACKUP_FORMAT` only when old readers can't understand the new file. `validateBackup` must keep accepting every older format, and `planMerge` must handle it. Add a unit test that restores an old-format payload.

## Book files
- Read-only. Never copy them into IndexedDB and never write to them. Only metadata, thumbnails (max 160×240), handles, and relative paths are stored.

## Deleting
- Nothing is deleted automatically: files that aren't found are marked `missing`.
- Deleting user data (books, categories, annotations, themes, rules, assets, vocabulary words) always goes through the shared confirm dialog. The exceptions are one-tap toggles that show a toast with Undo or are redone with one tap: a bookmark, and the star (save) in the dictionary.
- Dictionary files (`data/dict/`) live in their own cache `web-reader-dict-<year>`, never in `ASSETS`. Bump the cache name when the data is rebuilt.
