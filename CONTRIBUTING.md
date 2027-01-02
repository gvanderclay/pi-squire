# Contributing

Bug reports and pull requests are welcome. Report a security problem
privately, as [SECURITY.md](SECURITY.md) explains, not in an issue.

## Setup

Node 22.19 or later and pnpm:

```sh
pnpm install
pnpm check   # lint, typecheck and tests, as CI runs them
```

The package has no build step. The tests under
`test/` are not loaded by Pi and not published to npm. Run one test file with
`node --test test/hooks.test.ts` or `pnpm test test/hooks.test.ts`.

Use `scratchDir` from `test/scratch.ts` for filesystem fixtures. A test run
owns a fresh home and temporary directory under `.scratch/tmp/run-*`, shared
with its subprocesses and removed on exit. After a hard crash, remove only
the abandoned run’s directory, not the shared `.scratch/tmp/` folder.

After changing `package.json` `files`,
adding a file under `src/`, or adding or renaming a page in `docs/`, run
`node scripts/check-pack.mjs`: it checks the file list `npm pack` would
publish (every top-level `docs/*.md` page, nothing under a `docs/` subfolder),
then loads the packed bundle into Pi, so run `pnpm install` first. To try a
change in Pi, load your checkout: `pi -e <path to this checkout>`. To prove
one end to end in a real Pi, follow `.pi/skills/verify-pi-squire/SKILL.md`; it
needs `OPENCODE_API_KEY`.

## Pull requests

Every change reaches `main` through a pull request, and CI must pass before it
merges. Pull requests are squashed, so the title becomes the commit message:
say what changes for someone using pi-squire.

- Add a user-visible change under `## [Unreleased]` in `CHANGELOG.md`. Leave
  `version` alone; releases set it.
- The tests pin current behaviour. If your change makes one fail on purpose,
  update the test and say so in the pull request and in `CHANGELOG.md`.
- The hook examples in `README.md` are the hook contract:
  `test/hooks.test.ts` runs them. Changing one changes the contract that
  other extensions rely on, so say so in the pull request.

## Releases

From up-to-date `main`, run `pnpm release patch` (or `minor`, `major`). The
release pull request auto-merges after CI passes. Use the GitHub Actions
`Release` run as the final status; no separate npm lookup is needed.
