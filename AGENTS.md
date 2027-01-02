# pi-squire

A Pi extension that hands a task to a delegate Pi session in a background tmux
window: the `/delegate` command and the `delegate`, `delegation_status` and
`delegation_close` tools. It needs a `message:*` provider such as
[pi-session-mail](https://github.com/gvanderclay/pi-session-mail).

## Layout

- The extension is the `.ts` files in `src/`. `src/index.ts` is the entry Pi
  loads; `child.ts` is what a delegate itself registers, `agents.ts` reads
  the roster and the `delegateTools` setting, `results.ts` handles replies and works out a delegation's
  state (`result-message.ts` words the result; `result-restore.ts` restores
  semantic records fail-closed); `session-usage.ts` reads and formats session token/cost totals, `render.ts` draws the
  delegate messages, `current-window.ts` answers which window a delegation
  is in now for the navigator and widget, `tracking.ts` holds the status and close
  tools, `tracking-text.ts` their full and compact status text, `poll.ts` the poll (with `window-state.ts`, which answers and closes a delegation's window), `navigator.ts`
  `/delegate-open` and the compact widget close action, `new-delegate.ts` the new-delegate
  form, `delegate-start.ts` owns the shared launch/resume/fork start sequence,
  `delegate-start-mail.ts` its task-mail failure rollback,
  `host-admission.ts` freezes the call-time host and placement,
  `resume-picker.ts` the resume picker, `resume.ts` the resume launch (`resume-checks.ts` the checks the picker shares) and the `delegation_resume` tool, `workspace.ts` resolves a
  delegate's directory, its Git checkout at launch and its project trust,
  `trust-prompt.ts` serializes local/root trust choices, `trust-control.ts`
  owns root control lifecycle and `trust-wire.ts` carries bounded loopback requests,
  `snapshot.ts` observes that checkout read-only for results and status,
  `git.ts` contains read-only Git identity and path parsing, `worktree.ts`
  plans/creates/rolls back managed worktrees; `cleanup.ts` discovers and cleans descendant managed worktrees through
  the deferred `delegation_cleanup` tool; `cleanup-git.ts` proves their Git identity, cleanliness and merge before non-forced removal;
  `cleanup-paseo.ts` verifies and archives receipt-proved Squire-created Paseo workspaces before the final Git re-check;
  `cleanup-command.ts` owns the interactive preview and confirmed cleanup overrides;
  `worktree-placement.ts` resolves
  call-time placement settings, `tool-names.ts` holds tool-name matching and
  the parent's available tools, `tool-bundles.ts` reads the `toolBundles`
  setting, and `tmux.ts` talks to tmux (`tmux-locator.ts` owns its opaque locator encoding and matching,
  `tmux-command.ts` runs each tmux command and escapes its arguments for tmux's own parser);
  `rex.ts` is the Rex terminal host, `rex-launch.ts` stages its launch file and
  runner status, `rex-companions.ts` owns Rex companion receipts and
  acquisition (`companion-names.ts` holds the numbering tmux and Rex share),
  and `rex-locator.ts` owns its block identity;
  `paseo-locator.ts` owns the Paseo agent locator, `paseo-api.ts` talks to the
  Paseo daemon and CLI and loads both only inside a call, `paseo-resume-api.ts`
  verifies native reload and confirmed rollback, `paseo-availability.ts`
  classifies absent, reachable and ambiguous daemon state before SDK loading, `paseo-launch.ts` reads
  a delegate's launch argv as agent fields and environment variables, `paseo.ts`
  is the Paseo delegate host, and `paseo-child.ts` gives a Paseo delegate its
  tool list and project-trust answer, which its host cannot pass as flags.
- `src/task-replies.ts` owns task takeover/retries, `task-settlement.ts` the
  request settlement wording, and `task-store.ts` the durable answer outbox.
- `src/tree-registry.ts` owns shared per-root structural facts and admission;
  `tree-types.ts` its schema, `tree-settings.ts` call-time caps, and `tree-lock.ts`
  cross-process arbitration. `tree-close.ts` is the shared explicit subtree-close
  runner and `tree-fence.ts` composes close/resume admission; `result-close.ts`
  words missing/canceled work for the direct parent's processing inbox. `session-owner.ts` owns exact-session process
  arbitration and staged Squire ingress (`owner-refusal.ts` words a duplicate's refusal); `tree-view.ts` projects descendants
  read-only. Local result
  processing stays in `child-tasks.ts`.
  `test/tree-process-harness.ts` and `test/fixtures/tree-coordinator.ts` provide
  isolated separate-process contention/crash controls for caps and close tests.
- Tests and their helpers (`harness.ts`, `fake-tmux.ts`) are in `test/`.
  `test/mail-harness.ts` runs real-provider instances over an isolated mail root.
  Nothing under `test/` is published; `scripts/check-pack.mjs` enforces that.

## Checks

- `pnpm check` runs lint (`biome ci .`), typecheck (`tsc -p .`) and the
  tests. Run it before every commit; CI runs the same on Node 22.19 and 24,
  with a fresh `HOME` and no `PI_CODING_AGENT_DIR`.
- A single file: `node --test test/hooks.test.ts`.
- `node scripts/check-pack.mjs` after changing `package.json` `files`, adding
  a file under `src/`, or adding or renaming a page in `docs/`. Every `.ts` file
  under `src/` and every top-level `docs/*.md` page must be packed, and nothing
  under a `docs/` subfolder may be. It also packs the bundle and loads it into
  the project's Pi, so run `pnpm install` first.
- To prove a change in a real Pi, use the `verify-pi-squire` skill in
  `.pi/skills/verify-pi-squire/`. It drives this checkout with
  pi-session-mail in a private tmux server on a cheap model, and needs
  `OPENCODE_API_KEY`.
- `biome.json` relaxes some rules for the files that predate this repository
  (one override per file). New files get the full rules; do not add a file to
  an override to get past a rule.

## Changes

- Never commit to `main`: a ruleset refuses pushes there. Work on a branch,
  open a pull request with `gh pr create`, and merge with
  `gh pr merge --squash --auto`; it merges once the `check` and `pack` jobs
  pass. The pull request title becomes the commit message.
- Repository settings and rulesets live in `.github/repo-settings.json`.
  Change them there, in a pull request, then apply them with
  `node scripts/repo-settings.mjs` (`--dry-run` first); never in GitHub's UI.
- Fill in `.github/pull_request_template.md`. `CONTRIBUTING.md` is the
  human-facing copy of these rules; keep the two in step.
- Add each user-visible change under `## [Unreleased]` in `CHANGELOG.md` as
  it lands. Never edit `version` or tag by hand; see Releases.

## Releases

- Release with `pnpm release patch` (or `minor`, `major`) on an up-to-date
  `main`: it bumps the version, moves the CHANGELOG entries and opens a
  release pull request set to auto-merge. It refuses when `[Unreleased]` is
  empty. Once that merges, `release.yml` sees an untagged version on `main`,
  checks, tags, publishes to npm by trusted publishing, and makes the GitHub
  release.
- Use the GitHub Actions `Release` run as the final release status. Do not
  query npm separately to verify publication.

## Rules

- The tests pin current behaviour. A change that makes one fail changes
  behaviour: update the test only when the change is deliberate, and say so
  in the commit and in `CHANGELOG.md`.
- `test/hooks.test.ts` runs every ```` ```js <name> ```` code fence in
  `README.md` against the extension, and fails on a fence it has no runner
  for. The README examples are therefore the hook contract: editing one is a
  contract change for every extension that uses the hook, not a docs fix.
- `session:launch` is a contract this package provides; the `message:*` hooks
  are contracts it consumes, owned by the provider's README.
- The `delegate` tool, the `/delegate` command and the `[delegate]` result
  text keep their names; the package is `pi-squire`.
