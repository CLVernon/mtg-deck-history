## What changed

<!-- A few sentences on what this does and why. Link the issue if there is one. -->

Closes #

## How it was tested

- [ ] `npm run check` passes (typecheck, lint, unit tests)
- [ ] Web export (`npm run web:build`) checked at a phone width and a desktop width
- [ ] Tested on a device or simulator (say which)

## Checklist

- [ ] `README.md` updated if the app's behaviour changed; `docs/DEVELOPMENT.md` for technical changes
- [ ] Schema changes are a new forward-only migration in `lib/db.ts`, and the new fields flow through `lib/types.ts`, `lib/repo.ts`, `lib/backup.ts` and `tests/fixtures.ts`
- [ ] Logic lives in `lib/` with unit tests; screens stay thin
- [ ] Works offline and fails soft when Scryfall or GitHub cannot be reached
