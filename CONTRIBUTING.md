# Contributing

Bug reports, ideas and pull requests are welcome. For a large change, open an issue first so we can agree on the approach.

## Pull requests

1. Run `npm run build` and `npm test` before opening the pull request. CI runs the same checks, with the tests against the Docker image.
2. Add or update a test when you fix a bug or change behaviour. The mocked API is in `tests/mock-api.ts`.
3. If the interface changes visibly, attach a screenshot. `npm run screenshots` regenerates the README images.

**Never include real documents or personal data** in issues, tests or screenshots. Use the fictional documents from `tests/mock-api.ts`.

## Translations

The English text is the key: `t("Save")`. The other languages are in `src/i18n/`, one file each.

- **Fix a translation:** edit the text in `src/i18n/<language>.ts`.
- **Add a text:** use it with `t()`, then add it to `fr.ts`, `de.ts` and `es.ts`. The build fails if one is missing.
- **Add a language:** copy `de.ts`, translate it, and register it in `src/i18n/index.ts`.

Plurals are written `"{n} page|{n} pages"`: singular, then plural.

## Code layout

- `src/api.ts`: API client, with fallback to the offline copy
- `src/offline/`: IndexedDB storage, synchronisation, and the read-only API emulation used offline
- `src/pages/`, `src/components/`: the interface
- `src/prefs.ts`, `src/accent.ts`: display settings and main colour
- `src/i18n/`: translations
- `src/filters.ts`: page filters, API parameters and saved-view rules
- `deploy/`: nginx configuration of the Docker image

Many existing code comments are in French. New comments can be in English.
