# Changelog

All notable changes to this package are recorded here, in the
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) format. The package
follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.42.0] - 2027-01-02

### Added

- Routing profiles can opt into `standard`/`unknown` defaults for launch,
  resume and fork. Independent review still requires explicit authors.

### Changed

- Shortened the delegation roster, child instructions, task messages and
  start receipts. Reporting rules now live in the child’s current prompt
  instead of being repeated in its task history. Launch, resume and fork
  receipts tell the parent to end its turn to wait, including in the
  structured `delivery` field for codemode. Updated the wording and budget
  expectations in `agent-files.test.ts`, `auto-exit.test.ts`,
  `context-budget.test.ts`, `delegate-composition.test.ts`, `delegate.test.ts`,
  `fork.test.ts`, `herdr-parity.test.ts`, `host-capabilities.test.ts`,
  `nested-review.test.ts`, `resume.test.ts` and `tools.test.ts`.
- `delegation_resume` joins status, fork and cleanup as a deferred tool
  when codemode or cache-preserving tool search can reach it. The `delegate`
  description points to both resume and fork. Updated the tool inventories
  in `fork.test.ts`, `nested-tools.test.ts`, `parent-guidance-codemode.test.ts`
  and `tools.test.ts`.
- On checked tasks, result messages separate the child’s reply from Squire’s
  check and call out failed or outstanding verification. Updated the result
  expectations in `delegate-check.test.ts`.

### Fixed

- Rejected routing requests leave exited panes intact. Resume rechecks a
  retained pane after model selection and trust prompts before closing it.
- Restoring a coordinator’s grant restores deferred tools on its next turn
  when neither codemode nor cache-preserving tool search can reach them.
- Tool calls still accept optional null padding on unrouted roles and on
  routing fields without defaults. Explicit nulls cannot select a default.
- Delegates now wait for Pi's automatic retries before recording a usage
  limit. A temporary throttle with no eligible fallback gets one same-model
  continuation per launch if the provider gives a reset within 30 seconds.
  Explicit pins still hold. Recovery keeps completed tool results and omits
  the failed draft from the next request.
- Results report recorded recovery attempts instead of assuming a usage
  mark and a successful reply mean a model switch. Updated the `done` reply
  expectation in `test/usage-limits.test.ts`.

## [0.41.1] - 2026-12-27

### Added

- The Delegates widget shows each agent’s role between its name and status,
  for example `auth-fix · implementer · running`. On narrow rows the role
  takes priority over the model and last-active time. Updated the row
  expectations in `widget-data.test.ts`, `widget-render-navigation.test.ts`
  and `agent-files.test.ts`.

## [0.41.0] - 2026-12-27

### Added

- The Delegates widget keeps a `verifying` row after auto-exit. The parent
  shows the current check, step count and elapsed time. Press Right to expand
  individual checks. Successful checks appear briefly, and failed checks stay
  visible until the parent processes the result. The heading and fallback
  footer count verifying separately from running. Result cards and
  `delegation_status` distinguish check outcomes from the delegate's reply.
  Updated the heading expectations in `widget.test.ts`,
  `widget-activity-navigation.test.ts` and `widget-render-navigation.test.ts`
  to count delegates outside the viewport.

## [0.40.2] - 2026-12-22

### Fixed

- Usage-limit tracking now treats `google-ai-ultra` and `agy-native` as
  shared-quota subscription providers rather than per-model free tiers,
  classifies Google AI Ultra monthly allowance messages and day/hour
  compound reset delays (such as `Resets in 12d 4h`), and falls back on
  transient `agy-native` `RESOURCE_EXHAUSTED` / `Antigravity rate limited`
  errors without recording a quota mark.
- Cached usage snapshots in routing now match pool-prefixed window labels
  such as `Gemini 5h` and `Claude/GPT 7d` against the corresponding model
  families.

## [0.40.1] - 2026-12-14

### Fixed

- A delegate reply that starts a fresh Pi session's first turn now appears
  once in the transcript and in the model request. Squire no longer replays
  the reply while Pi is starting that same turn.

## [0.40.0] - 2026-12-07

### Added

- A delegate's result message has a `usage:` line under its header, such as
  `usage: 84852 tokens, 23.3s`, giving that run's assistant-message tokens
  and wall-clock time; details carry them as `totalTokens` and `durationMs`.
  A resumed or forked run counts only its own work. When the provider
  recorded no tokens the line says so instead of reporting 0. Start records
  gain `startedAt`; a malformed one blocks restoration. Tests that pinned
  the exact result text and start records now include the new line and field.

## [0.39.0] - 2026-11-27

### Changed

- `delegation_resume` and `delegation_fork` no longer repeat the full routing
  request schema: their `routing` parameter declares only `category` and
  `data` and points at `delegate`'s for the other fields, which are still
  accepted and validated as before. A parent with a routed roster saves about
  870 characters per request with resume declared. `ROUTED_BUDGET` in
  `test/context-budget.test.ts` drops from 8,600 to 7,700.
- Roster lines in the `delegate` description no longer list each agent's
  tools (`tools: …`, `no tools`, `this session's except …`); the lists
  misled about capabilities, and launch still applies the agent file's tool
  selection. Agent descriptions should state what an agent can do; the docs
  and README say so, and the starter scout's description now says read-only.
  Roster-text assertions in `test/delegate-composition.test.ts` and
  `test/agent-files.test.ts` were updated accordingly.

## [0.38.0] - 2026-11-27

### Changed

- `delegation_status` is deferred where reaching it keeps the prompt cache,
  saving about 720 tokens of description and schema in every request: with
  active `codemode`, which calls it by name, or with `tool_search` on a model
  Pi adds tools to in place (by its catalog's compat flags, as pi-web-access
  decides). Otherwise it stays declared, and switching to a model that
  resends its tools declares it. The `delegate` tool intro now names its
  `id` and `all` arguments. An opted-in coordinator likewise declares only
  `delegate`, `delegation_close` and `delegation_resume`.
- `delegation_cleanup` and `delegation_fork` follow the same rule: with only
  `tool_search`, a parent on a model that resends its tools now has them
  declared from the start instead of losing the prompt cache when it loads one.
  Updated the `tools`, `fork`, `context-budget`, `delegate-composition` and
  `parent-guidance-codemode` expectations deliberately.

### Fixed

- Paseo delegate roles now extend Pi's structured system addendum instead of
  flattening the entire prompt through Paseo's systemPrompt field. Providers
  can distinguish project and role context from generated harness sections.
  Recreate older Paseo delegates to use the new launch configuration.
  Updated `paseo-launch` and `paseo-api` expectations deliberately; added
  `paseo-child` coverage for preserving sections and avoiding duplicate roles.
- Antigravity `Individual quota reached` / `QUOTA_EXHAUSTED` errors now record
  usage limits, including `Resets in 1h11m59s` reset delays. Generic Agy
  `RESOURCE_EXHAUSTED (code 429)` errors select the next fallback without a
  quota mark. Added `usage-limits` regressions for both cases. This requires
  the provider to surface failed turns as errors.

## [0.37.0] - 2026-11-25

### Changed

- Slimmed the model-facing delegate result header (`resultText`) from ~11
  metadata lines to a single line (`[delegate] <agent> <id> · <status>`) on
  normal runs, omitting redundant model, usage, routing boilerplate, clean
  inherited `cwd`, full commit SHAs, and `Task:`/`Envelope:`/`Delegate session:`
  paths. Conditional lines still appear when actionable: model switch
  (`launched → finished`), `Usage limit:`, `Served:`, `Independent review:`,
  `cwd:` (for non-inherited workspaces, dirty trees, moved HEAD, or unknown Git
  state), approved `check` output, and truncated-reply notices. All full
  metadata remains in structured message details, the expanded view, and
  `delegation_status`.

### Fixed

- With `codemode.mode: "only"`, Pi hides the `delegate` tool's top-level
  declaration from the model while the tool stays active and callable from a
  script. The `squire_parent_delegation` section and the roster description
  refresh are now kept for such a run instead of being dropped. Deliberate test
  changes: `test/delegate-composition.test.ts` and `test/tools.test.ts` treat a
  hidden declaration as active, and `test/parent-guidance-codemode.test.ts`
  checks the section in a real Pi with codemode in mode `only`.

## [0.36.1] - 2026-11-24

### Fixed

- Delegate outcomes are written to the session once instead of being appended
  to each model request. A request's prefix no longer changes between calls,
  so a provider that binds signed reasoning to the exact earlier prefix keeps
  it. A model-initiated `delegation_close` leaves its tool result as the
  report and writes nothing else; if Pi never saved that result, one
  cancellation is written on reopen.
- A `delegation_close` a codemode script calls appends its close report to that
  script's own tool result before Pi saves it, and the result is the close
  receipt: the model sees what closed, with no separate notice, wake or
  cancellation copy. If Pi never saved that result, the fallback still writes
  the close once on reopen.
- A `check` no longer runs when the child's reply status is `failed` or
  `stopped`. The result is delivered without a check section, like a
  delegation that named no check, because a check on unfinished work can
  report a misleading pass.

## [0.36.0] - 2026-11-24

### Added

- `delegate` and `delegation_resume` accept a per-task `check` list. Squire
  submits each command for shell-tool approval before launch, then runs the
  approved checks in the child's working directory before delivering its
  result, with pass/fail or error and a bounded failure tail. Permission
  extensions must apply their shell rules to `delegate_check`.

## [0.35.0] - 2026-11-17

### Changed

- Rex delegates now use the same `windowPlacement`/`companionSuffix` choice
  as tmux. The default `companion` opens one full background window per
  delegate in a managed project companion session (`<project>-delegates`);
  `current` opens it in the invoking Pi's own Rex session. Rex has no session
  metadata marker, so a companion is proved by a durable exact-id creation
  receipt under `<agent dir>/squire/rex-companions/`, never by its label.
  Occupied or unproven names are skipped and numbered, and receipts are scoped
  to one agent directory and one server endpoint. Empty companion sessions are
  retained rather than removed, because Rex has no atomic empty-only destroy.
- Rex status, widget, peek, navigation and close now work when the delegate is
  in another session of the same server. One observation sweep lists the
  server's sessions and each session's blocks; a failed per-session query is
  unknown, never gone, and a session the successful list omits is gone.
  Navigation still selects through exactly one connected app attached to the
  invoking Pi's session, then focuses the exact block, and the return hint
  names the originating session and window.
- Invalid `windowPlacement`/`companionSuffix` values now refuse a Rex launch
  at admission, before task mail or a window. Deliberate test changes:
  `test/rex.test.ts`'s "Rex delegate opens an unfocused window…" now expects a
  managed companion session, and "another session's or server's locator is
  unknown and never closed" now expects a same-server other-session locator to
  be observed and closed while a foreign endpoint stays unknown. New
  `test/rex-companions.test.ts` covers receipts, numbering, races, storage
  failures and separate-process contention.

### Fixed

- Rex delegate-list Enter and `/delegate-open` now select the window in the
  attached app before focusing its block. Server-only focus could leave the
  visible tab unchanged and send session-picker actions to an invisible tab.
  Navigation refuses ambiguous attached apps and reports Remote Control
  failures without falling back to server-only focus. The Rex conformance
  fixture now distinguishes app-visible selection from server focus.

## [0.34.0] - 2026-11-17

### Added

- Rex terminal host support (tested with 0.1.0-preview.20, API revision 16):
  background windows, verified navigation/peek, owned-block close, auto-exit,
  resume and fork. Select `multiplexer: "rex"` or use Rex-only detection.
  Ambiguous/no-host refusals now name Rex alongside tmux and Herdr; the
  refusal-message tests in `first-use`, `first-use-print`, `herdr-parity`,
  `host-admission` and `paseo-choice` deliberately track the new wording.

## [0.33.1] - 2026-11-17

### Changed

- A Pi that opens a session another process already owns still quits, but its
  refusal now names the owner's PID, command, start time and parent process,
  and gives the `kill <pid>` and `pi --session` commands that move the session
  here. In the TUI the refusal is printed again after Pi exits, where it was
  previously cleared with the screen.

## [0.33.0] - 2026-11-15

### Added

- `delegation_resume` and `/delegate-resume` support archived Paseo delegates,
  including existing receiptless records, through the public SDK reload path.
  The same Paseo agent and Pi session/file/conversation are retained; exact
  parent/session/header/cwd checks run before reservation and before reload,
  and the returned runtime session id is checked before task mail. Deleted,
  moved/mismatched, ambiguous and routed sources remain refused. Failed task
  delivery re-archives rather than deletes the original agent, but leaves a
  shared started successor that blocks Squire resume of that chain; inspect or
  continue the preserved conversation manually with one writer, or start fresh.
- Refuse-before-reload and native reload rollbacks with a definitive daemon
  answer plus confirmed archive/closed readback refund their reservations so
  valid sources can retry. Timeouts, lost connections and other unknown reload
  outcomes keep their slots held even after confirmed archive: reload might
  still finish later. Unconfirmed archive/readback also stays charged with
  explicit inspection advice; no unknown outcome is refunded.
  The locked registry also refunds a child-claimed native successor only with
  exact-session/agent closed-rollback proof and no task, launch record or finished
  outcome; late startup claims cannot revive it. Started terminal launches keep
  their previous accounting semantics.

### Changed

- Native Paseo resume accepts id/task only and reuses original launch settings:
  explicit model/thinking/auto_exit/routing overrides are refused, current
  roster launch-setting edits are not applied, and `session:launch` is not
  emitted because its original arguments/environment are retained. Identity
  notifications, completion holds, tree caps/fences and result handling remain
  active. Fork stays refused. Correct host documentation to distinguish Squire
  routing/first-run usage/navigation choices from Paseo capabilities, and
  qualify native archive cascade's cross-workspace/open-tab detachment.
- Deliberately change `test/paseo-launch.test.ts`'s blanket resume/fork refusal
  into separate fork and unverified-session-import refusals, and
  `test/host-capabilities.test.ts`'s source/picker/status/advice expectations:
  Paseo parents now expose native resume capability; terminal parents cannot
  resume Paseo sources, and explicit close still deletes them. Native resume
  does not perform the terminal exited-window close. The shared terminal
  restore-guard contract and executable README hook fences are unchanged.
- Tighten this PR's `test/paseo-resume-api.test.ts` and
  `test/paseo-resume.test.ts` reload-failure fixtures: refundable rejections now
  require a server `DaemonRpcError`; ambiguous failures deliberately stay charged.
  No test that exists on main changes in this follow-up.

## [0.32.0] - 2026-11-15

### Added

- `/delegate` in interactive Pi offers to create a minimal `scout.md` when the
  roster is empty, previews its exact path and content, asks for user or trusted
  project scope, and never overwrites a file. Canceling creation writes nothing;
  the starter inherits the current model and thinking and continues into the
  task form without a reload.
- `/delegate-doctor` checks host selection and availability, roster paths and
  parse warnings, settings parsing, session storage, and separate invalid-input
  responses from `message:send` and `message:reply`. It launches nothing and
  never scans or claims mail; a handler response, shown with the provider's
  error text, does not prove delivery.

### Changed

- Reorganize the README around installation, first use, recovery and safe
  uninstall; ship the full configuration, host, workspace, result and integration
  references in `docs/`, with clearer experimental-feature status and package
  discovery metadata. Executable hook examples and runtime behavior are unchanged.
- Host and mail refusals now say what to do. `/delegate`, `/delegate-resume`
  and `/delegate-doctor` add an action chosen by how the refusal starts (a
  path or nested error inside it cannot change the advice): install or start
  tmux, set `multiplexer` when Pi is inside both tmux and Herdr or the
  selection is invalid, fix the Squire settings file, fix Herdr, start the
  Paseo daemon, or run Pi inside a Paseo agent; a missing `message:*` provider
  names the mailbox extension to install and the reload that loads it. Tool
  results for host and mail refusals add only a short hint to ask the user and
  run `/delegate-doctor`, with no install commands. Every refusal keeps its
  original cause first. Deliberately changed expectations:
  `test/host-admission.test.ts`’s “unselected router refuses before reading any
  concrete-host facts or placement”, and `test/resume-picker.test.ts`’s old-tmux
  case, which now checks the identical cause prefix plus audience-specific
  advice instead of equal command and tool text.
- An empty roster tells a tool caller to ask the user to run `/delegate` or add
  an agent file; in interactive Pi the starter offer opens without a preceding
  error.
- `/delegate`, `/delegate-resume`, `/delegate-open` and `/delegate-cleanup`
  refusals and `/delegate-doctor` output go to stderr in print/JSON mode instead
  of disappearing with Pi’s no-op UI. They add no user/model messages or agent
  turns; successful slash-command semantics are unchanged.
  `test/cleanup-command.test.ts`’s “registered /delegate-cleanup refuses no-UI
  before proof or mutations; no model message/turn” deliberately checks stderr
  instead of a no-op notification. Agent-file warnings reach stderr the same way,
  so an empty roster caused by a broken file says why.

### Fixed

- A launch rolled back before dispatch no longer carries the requested Paseo
  agent id. Post-dispatch failures and interrupted attempts still retain the
  agent id and its recovery advice.
- `delegation_status` words a rolled-back launch from its phase: it reports that
  no delegate window or agent was created and no managed worktree remains, and
  names no Paseo recovery target even for a record written by 0.31.0 that kept
  the requested agent id. A rolled-back attempt's request line says the task was
  mailed and was not recalled, because a host that mails before opening leaves
  the request queued in the recipient's inbox; it does not blame a failed open,
  which an earlier hook or storage failure would contradict. Retained and
  interrupted attempts keep their conservative recovery advice.

## [0.31.0] - 2026-11-15

### Changed

- Pi 1.5.2 is now the tested-against version; the minimum supported version
  remains Pi 1.5.0.

### Fixed

- Paseo resource-switch refusals now name the source: enable resources in the
  agent file, or remove unsupported flags from the `session:launch` hook.
- Missing-result and explicit-close advice for Paseo-recorded delegates, or
  terminal records reopened under a Paseo host, now recommends a fresh delegate
  with the same task and working directory instead of unsupported continuation.
  Structured `delegation_status.canResume` uses the same source/current-host
  capability check as that advice and resume id completions, while preserving
  direct-parent and working-directory checks.
- `/delegate-resume` id completions now respect the current host's resume
  capabilities, including when terminal records are reopened under Paseo.
- Paseo create/workspace operations report an unpublished daemon address for
  null or absent `listen`, retaining malformed-descriptor errors for invalid
  values.
- README host auto-exit cells now distinguish owned panes from their enclosing
  tabs/windows, mail-environment guidance accounts for Herdr's inheritance and
  pane defaults, API-key advice distinguishes tmux/Paseo from Herdr inheritance,
  and the focus-adapter note describes current pinned-version
  tests rather than claiming an obsolete bundled-CLI verification.
- Retain acknowledged Paseo workspace receipts and agent recovery targets in managed
  launch attempts and shared tree accounting before later launch steps can fail.
  Successful opens publish their receipts before configuration or task mailing;
  restored retained or interrupted-after-created attempts can authorize cleanup
  only with the original `created` receipt and the usual no-live-user checks.
  Missing acknowledgements remain uncertain, and opened/reused workspaces never
  gain creation authority. Progress storage failures before any daemon call roll
  back the worktree and refund the reservation; failures after dispatch stay
  uncertain. Status passes through host-owned recovery facts and types the
  assigned session id; `test/context-budget.test.ts` deliberately raises each
  metadata cap by the measured 58 schema characters (114 fewer than the initial
  opaque per-field declarations).

## [0.30.0] - 2026-11-15

### Fixed

- Paseo launch admission now checks descriptors, pids and sockets without importing
  or authenticating the SDK. Positive absence refuses with a missing
  descriptor, identity-free dead-pid or refused-connection reason; dead pids with
  host/boot identity instead fall through to an SDK-free socket probe, without
  spawning an identity lookup. Other failures are left to agent creation.
  `test/paseo-availability.test.ts` deliberately expects four SDK closes instead
  of five because admission no longer opens an extra connection.
- Paseo Unix-socket descriptors now support cleanup and agent creation through
  the SDK's Node transport. Dead pids are checked before parsing listen addresses;
  refused Unix sockets prove absence as TCP does, while missing socket paths with
  live pids remain ambiguous. Dead-pid records with mismatched or unverifiable
  host/boot identity stay fail-closed during cleanup, but do not prevent agent
  creation or workspace operations from authenticating a parseable address.
- Paseo SDK imports now resolve their real installed paths, avoiding a Node 22.19
  symlink-resolution failure after stale Unix-socket removal that hid transitive
  dependencies such as `ws` in pnpm installs. Fresh-process transport tests cover
  the filesystem sequence without module hooks; import-blocker assertions remain
  unchanged.
- Paseo now deliberately refuses agents with `skills: false` or
  `context_files: false` before reservations, task mail or managed-worktree
  creation, naming tmux/Herdr as alternatives. Unsupported hook flags still
  refuse after the hook and roll back taskless resources; no flags are dropped.
- Resume/fork on Paseo hosts or sources now refuse up front with a fresh-delegate
  alternative; Paseo sources are omitted from the resume picker. The deliberate
  parser-message expectation change is in `test/paseo-launch.test.ts`.
- Delegate guidance no longer assumes a terminal or claims the task/agent prompt
  are the only context: fresh sessions omit parent conversation, normal Pi
  resources load unless disabled, and forks copy history. Metadata character
  budgets in `test/context-budget.test.ts` rise by the measured 57-character
  correction only (not a token/billing measurement); no other guidance is cut.
  `test/delegate-composition.test.ts` and `test/tools.test.ts` deliberately
  assert the corrected host/context wording instead of the old claims.
- Tmux delegates now receive the parent's explicit `PI_SESSION_MAIL_ROOT` and
  `XDG_STATE_HOME`, as Paseo delegates do; Herdr also receives these explicitly.
  This deliberately changes tmux's server-environment-only behaviour for those
  keys on new launches, resumes and forks. Values are copied unchanged, without
  copying credentials into Paseo's persisted agent environment. Unset keys still
  use host defaults; use an absolute mail root when those defaults differ.
  `test/delegate-start.test.ts` deliberately replaces the Paseo-only expectation
  with distinct mail/state values across hosts and supported resume/fork paths;
  `test/delegate.test.ts` also expects these explicit locations in its exact
  launch-environment assertion.
- Cleanup no longer lets a stale Paseo descriptor (dead pid or refused port)
  block a receiptless tmux worktree. Missing descriptors are also positive
  absence; malformed state, timeouts and authentication failures deliberately
  keep worktrees instead of silently skipping foreign-workspace checks.
- Cleanup reports already-clean Git separately from an unverified recorded
  Paseo workspace when the daemon is down, without claiming the whole item is
  clean. Tool results add optional per-resource observations; the command
  reports the same distinction without offering a misleading confirmation.
  The `test/context-budget.test.ts` expectations deliberately allow the 140
  measured characters of this additive schema; tool-description text is unchanged.
- The verification helper strips inherited `PASEO_*` routing by default; use
  `SQUIRE_VERIFY_KEEP_PASEO=1` for a deliberate Paseo delegate run with private mail.
- Nested trust requests no longer fail when the root session is busy for over a
  second. Loopback authentication now allows up to five seconds; absent roots and
  refused connections still fail without waiting for that deadline. Authentication,
  cancellation, and the ten-minute trust-dialog deadline are unchanged.
  `test/root-trust.test.ts` covers the deliberately larger handshake allowance.

## [0.29.0] - 2026-11-15

### Fixed

- Cleanup confirmations bind stable Paseo identity and safety facts rather than
  volatile daemon observations, and list every workspace id to be archived.
  `[gone]` items with a foreign workspace retain per-item confirmation. Cleanup
  live checks read registries without taking the tree lock. Kept reasons omit
  the command pointer when no merge target or multiple known foreign workspaces
  prevent an override; tests cover these deliberately refined reasons.

### Added

- `/delegate-cleanup` previews descendant managed worktrees and confirms proven
  items, upstream-deleted items, and per-item unmerged/foreign-Paseo overrides
  separately. Confirmations bind the exact Git and workspace facts and expire
  after 60 seconds; no UI or a canceled dialog changes nothing. Results stay
  in UI notifications. It never forces Git, fetches or touches remote branches.
  New acceptance coverage is in `test/cleanup-command.test.ts`.
  Kept reasons now point to the command for unmerged/upstream-deleted work and
  foreign workspaces; outside-tree users no longer suggest an unauthorized
  `delegation_close`. The reason expectations in `test/cleanup.test.ts` and
  `test/cleanup-git.test.ts` change deliberately; metadata budget caps are
  raised by 46 measured characters for the command pointer in
  `test/context-budget.test.ts` (parent declarations unchanged).

- `delegation_cleanup` now archives Squire-created Paseo workspaces before
  rechecking and removing their managed Git worktrees. Launch records retain a
  placement receipt; opened/reused or path-found workspaces remain kept.
  This deliberately replaces T1's blanket "Paseo workspace not recorded"
  refusal: legacy records proceed only if no workspace is found, or the daemon
  is unavailable (a documented residual). Receipts require an available daemon;
  live agents/terminals and workspace setup/scripts block archive. Paseo schedules
  are not checked. Tests intentionally update the create-result receipt contract
  (`test/paseo-api.test.ts`), OpenedWindow receipt (`test/paseo-launch.test.ts`),
  and legacy-Paseo cleanup expectations (`test/cleanup.test.ts`); total and
  coordinator metadata caps (`test/context-budget.test.ts`) grow by 51 measured
  characters, with parent declarations unchanged.

- Deferred `delegation_cleanup` removes descendants' Squire-created managed
  worktrees and local branches only with identity, no-live-user, clean-state
  and local ancestry or exact GitHub squash-merge proof. Ignored files inside
  them are deleted too; uncertain resources are kept.
  Pending launch/fork/resume reservations now record cwd; status shows
  `workspace removed` and disables resume when the recorded directory is gone.
  Tests deliberately extend the delegation-tool inventories and deferred
  exposure assertions in `test/tools.test.ts`, `test/fork.test.ts` and
  `test/harness.ts`; `test/context-budget.test.ts` raises only the total
  metadata cap to the measured deferred addition (parent declarations unchanged).
  The `test/fixtures/start-bytes.txt` registry-entry key order deliberately moves
  `cwd` to reservation time; versions, child-task and start-v2 records are unchanged.

### Fixed

- Managed resumes no longer mutate the source workspace or lose its matching
  Squire-created Paseo receipt. Cleanup keeps unreadable receipts without choosing
  a daemon and reports successful workspace archives explicitly. Placement keeps
  its original workspace visibility and anchor choice; best-effort provenance
  observations cannot fail a launch or authorize archive when unavailable.

- Cleanup reports a live started delegation and keeps its worktree even before
  its start record or session ownership is published, including a resume racing
  cleanup. Only records read before the window snapshot can prove a start gone;
  a newer start cannot reuse that proof.
- Cleanup keeps a still-starting delegation's created worktree while its own
  launch reservation is live, and refreshes records/windows after waiting for
  same-process managed launches. Failed Git removals other than a clean-state
  refusal now report `partial` because content may already be deleted; ignored
  counts are reported only after the whole directory is gone. `remains` lists
  observed resources (and keeps the branch listed when Git cannot prove its absence),
  and GitHub squash evidence requires a full hexadecimal
  commit id. Blockers in `test/cleanup-git.test.ts` now assert their specific
  reasons, including a squash-merged branch whose upstream is gone; no unrelated existing test
  expectations changed. Repair literal newline escapes in the cleanup docs.

## [0.28.0] - 2026-11-14

### Added

- Paseo delegates now show live context-window usage during their first
  mailed run, using a bounded internal startup command that adds nothing to
  the model's context. Later autonomous runs still refresh usage only when
  they finish. Task delivery and result correlation remain mail-based.
  The parent-link transport test in `test/paseo-api.test.ts` now deliberately
  expects a native parent label instead of `callerAgentId`, which would
  wrap the startup command as a message to the model.

## [0.27.0] - 2026-11-14

### Added

- A delegation that ends without a result — its window gone, its window closed,
  or an explicit `delegation_close` — now reports what it spent. The full
  `delegation_status` block (given an id) and the parent's closed-without-a-result
  or canceled message carry the same `Usage:` line a result does, read from the
  delegate's session file when no result saved it. A missing or unreadable
  session file means no line, never an error; compact status rows, the stored
  result schema and the tool output schemas are unchanged.

### Changed

- A delegate's result body budget is back to 32 KiB by default — the first
  8 KiB and the last 24 KiB — so a substantive reply between 16 and 32 KiB
  reaches the parent whole again instead of losing its middle. The
  `resultBodyKiB` setting, its 4 to 64 KiB validation and the UTF-8-safe
  head/tail cut are unchanged. A reply over the budget now says so before the
  body, outside any Markdown fence the reply opens: `[delegate] Incomplete
  reply: <N> UTF-8 bytes omitted from the middle. Before acting on this report
  or treating it as complete, read the "body" field of the JSON envelope at
  <envelope path>; findings, conditions, or required steps may be missing.`
  The line at the cut still names the dropped KiB and the envelope path; a
  reply within the budget gets no notice. The envelope is the provider's JSON
  file, whose `body` field is the full reply. Deliberately changed tests:
  `test/delegate.test.ts` (the 16 KiB marker, body-cap and multibyte
  assertions and the invalid-setting fixture, plus new whole-delivery and
  notice tests), `test/settings.test.ts` (the default), `test/result-view.test.ts`
  (the long-result fixture grows from 30,000 to 40,000 bytes so it stays over
  the new default, and the whole-result comment and no-notice assertion), and
  `test/result-double-injection.test.ts` (the 33 KB fixture comment and
  assertion).

- `delegation_status` reports what its list selected, so a codemode script can
  tell a partial default list from a complete one. Every call's structured
  result gains `selection`: `scope` (`recent`, `all` or `id`), `total` (every
  record in the session, unfinished attempts included; 1 for an `id`), `shown`,
  `omitted`, and, when records were left out, a `notice` naming the count of older settled
  records (rolled-back workspace attempts included) and the recovery call. The text heading carries the same notice sentence, so the
  two channels cannot drift. The description says the default list is partial
  and `all: true` is for an exhaustive inventory or cleanup. The 5-record
  default and compact rows are unchanged. `test/tools.test.ts` deliberately
  replaces the old heading assertion ("3 older omitted; pass all or an id for
  those") with the new notice and asserts `selection` for the default, `all`
  and `id`, plus a cleanup-style enumeration that reaches an old settled record
  through `all: true`. `test/context-budget.test.ts` deliberately raises its
  caps for the added schema and description text: the total cap from 12,400 to
  12,850 against 12,821 measured (12,375 before), the codemode-declared cap
  from 10,300 to 10,700 against 10,684 (10,238 before), and the routed cap from
  13,100 to 13,480 against 13,449 (13,003 before).

### Fixed

- Reopening a nested coordinator after aborting its child-result processing run
  no longer injects an already-delivered result a second time. Saved outcomes
  still wake processing, and a result missing from the restored transcript is
  supplied to each model request until a non-aborted settle acknowledges it.
  Deliberately updated `test/nested-lifecycle.test.ts` case “pending child facts
  and identity restore with no launch env or transcript; late outcomes are
  replayed” to assert recovery through the request context instead of a
  full-result resend, preserving its recovery and completion guarantee.

## [0.26.0] - 2026-11-14

### Added

- A resume or fork whose source's last successful request reported 50k context
  tokens or more (input plus cache reads and writes) says so in a notice: "The
  source's last successful request sent about 74k tokens of context; the child
  reloads the session, so if this task does not need that context, a fresh
  delegate with a written summary may be cheaper." The figure is that request's
  size, not a measurement of what the child reloads after a compaction or a
  branch switch. A resume now also says when it runs on a model other than the
  source's, as a fork already did. Notices appear in the result text and
  `details.notices` and never refuse a launch; a source with no reported usage
  gets no size notice. Three resume tests in `test/resume.test.ts` (two
  locked-model cases and the locked-model fallback case) expected no notices
  and now expect the different-model notice, because they resume on another
  model.

### Changed

- The fork's different-model notice no longer quotes a size. "… differs from
  the source's …: about 74k copied tokens will be written to a new cache" is now
  "… differs from the source's …: reloaded context will be written to a new
  cache", because the figure was the last request's size, not what a fork
  copies; the size has its own notice above. Models are compared after Pi
  resolves aliases, using the model of the source's last successful request
  (not a trailing failed or aborted one). When an identifier cannot be resolved
  the notice says "The source's cache may not carry over to …: model identity
  could not be established" instead of claiming a difference; the same
  identifier is always the same model. `test/fork.test.ts` expects the new
  wording, and its same-model fixture now has valid usage.

- The `delegate` tool's roster line prints a parenthetical only for what the
  agent sets. An agent with no `model`, `fallback` or `thinking` now reads
  `- scout — Looks things up` instead of repeating
  `(default this session's model, thinking this session's)` on every such
  line, and an agent that sets only one of them prints only that one, so the
  lines that name a model stand out. The roster heading states the rule once:
  outside a routing profile, a model or thinking level a line does not name is
  this session's, also when locked. The routing profile, `auto-exit off`, tools
  and locked details are unchanged. `test/delegate-composition.test.ts` and
  `test/agent-files.test.ts` now expect the shorter line and the heading.

- `delegation_status`'s description drops "An open window does not mean
  unfinished; only a result means done", which every state line already says
  for the record it applies to (`running — the window is open and no result has
  arrived`, `done — result status: …`). The late-reply caveat stays, reworded
  as "A gone or window-closed record can still turn done on a late reply",
  because the `window-closed` state line does not carry it.

- The routing request's description uses the term the roster shows. "Required
  for an agent with a routing profile; others reject routing metadata" replaces
  the `routing_profile` wording, the undefined word "unbound" and the
  `resume/fork` cross-reference, which meant nothing in the two tools where
  the same schema is embedded. No parameter is renamed, removed or made
  stricter.

- `test/context-budget.test.ts` measures a routed roster as well: the four
  tools declared at the start, two of which (`delegate` and
  `delegation_resume`) embed the routing request. Its budget is 13,100
  characters against 13,003 measured; the two unrouted budgets are
  unchanged.

- A routed result's `Independent review:` line prints the caller caveat only
  when a review was requested. `verified` and `unverified` results keep the
  full sentence and its reasons; a `not-required` result (an explorer or
  implementer run with no review in the request) now reads
  `Independent review: not-required.` with any reasons. The caveat qualifies a review
  verdict, so with no verdict it told the parent to identify author sources and
  keep a candidate stable for a review that was never asked for, on every
  result, which teaches it to skim the line it most needs on a real review.
  The line's reasons (unreadable or out-of-route provenance) are kept.
  Structured details, the expanded view and `delegation_status` text are
  unchanged.

## [0.25.0] - 2026-11-14

### Added

- Delegate result headers and expanded views report session turns, input,
  cached input, output, cost when known, and context at finish. Full
  `delegation_status` blocks show live usage while running and saved totals
  after a result; compact settled rows keep usage in structured details only.
  Totals include billed assistant, compaction, branch-summary, standalone and
  nested tool model work across all session branches, including copied or
  resumed history, not just the current attempt, and the line says so for a
  resumed or forked delegation. Context at finish skips a failed or aborted
  last request. Older records may omit usage;
  malformed saved usage blocks restoration. New reader, result, restore and
  render tests cover the added fields without changing the compact status size
  budget. `test/context-budget.test.ts` deliberately raises its metadata budget
  from 12,000 to 12,300 characters so scripts reading `delegation_status` get
  the named usage fields instead of an opaque object.

- Agent files take two optional boolean frontmatter keys, `skills` and
  `context_files`, each default `true`. `skills: false` passes the child
  `--no-skills` and `context_files: false` passes `--no-context-files`, for a
  launch, a resume and a fork alike, so a role that needs neither stops paying
  for every skill description and every `AGENTS.md` rule in its first request.
  With both keys absent the launch is byte-identical to before. `context_files:
  false` also removes your own `AGENTS.md` rules from the delegate, so keep
  what it needs in the agent body. A Paseo delegate cannot take either flag:
  Paseo has no field for them, so a launch that asks for one is refused before
  anything starts. `test/delegate-composition.test.ts` now expects both names
  in the agent-file guidance it pins.

### Changed

- `delegation_fork` is registered with `exposure: "deferred"`, in the unrouted
  and the routed registration alike: a parent with `tool_search` or `codemode` active starts without its
  tool definition declared (about 1,200 tokens with its rendered output type)
  and codemode does not list it, so a parent finds it with `tool_search` or calls it from a codemode
  script, and `delegation_resume`'s description says so in one clause. A
  session with neither `tool_search` nor `codemode` active gets the fork
  declared by pi-squire itself, since nothing there could find a deferred tool;
  that is decided once, when the session starts. Loading it with `tool_search`
  declares it from then on, and a coordinator delegate has it declared.
  Grants are unchanged: a coordinator's tool list still names the fork and a
  plain delegate's still leaves it out. `test/context-budget.test.ts`
  deliberately raises its metadata budget from 12,300 to 12,400 characters for
  that clause, and adds a second measurement of the four tools a parent with
  codemode starts with declared.
- `delegation_status` lists every running delegation and unfinished workspace
  attempt plus the 5 most recently settled records by default; `all: true`
  lists every record, and an `id` still selects one, including one the default
  leaves out. Recency uses persisted settlement times across descendants,
  preserving hierarchy display order; legacy records without a time rank
  below timed ones, later-recorded first, and closing a finished delegation
  keeps its earlier time. Unfinished delegations whose state is unknown stay listed.
  Settled list rows use at most five base lines with a short checkout summary
  and changed-path count, plus any resume/fork relationships; running rows,
  attempts and `id` keep full blocks. Structured
  details keep the full snapshot. Status-text tests deliberately replace path
  categories and full settled list blocks with these compact projections;
  result- and close-journal tests deliberately require the new numeric settlement time.
- A routed delegation's served-model line, in the result, `delegation_status`
  and the expanded view, collapses consecutive entries for the same model and
  effort into one `model:effort ×N` run. A 100-turn single-model attempt now
  names its model once instead of repeating it on every assistant turn; a
  mid-run fallback still appears in order. `details.routingEvidence.served`
  is unchanged.
- A delegate's per-run guidance now asks for a short, conclusion-first report
  with long detail in a named file, a file re-read only if it changed or
  its needed contents are no longer in context, and a status check repeated
  only after waiting. Deliberately changed
  `test/delegate-composition.test.ts`'s pinned `parentTrust` string; the
  three existing sentences are unchanged.
- A delegate's result body keeps its first 4 KiB and its last 12 KiB instead of
  the first 32 KiB, so a long reply's conclusion reaches the parent. The two
  parts are separated by one line naming how many KiB were dropped and the
  envelope path, and both cuts fall on UTF-8 character boundaries. The default
  budget is 16 KiB; `resultBodyKiB` in `<agent dir>/squire/settings.json` sets
  it from 4 to 64 KiB, with the head a quarter of it. A reply within the budget
  is unchanged, and an invalid value warns and uses the default. The old 32 KiB
  head-only cut is deliberately replaced, so `test/delegate.test.ts`'s 32 KiB
  assertions were rewritten for the head and tail cut, and
  `test/result-view.test.ts`'s long-result fixture shrank from 180 findings
  (17.5 KB) to 120 (11.7 KB) so it still proves a long result under the budget
  arrives whole.

## [0.24.0] - 2026-11-13

### Changed

- A model the user names in `/delegate` (`--model`) or the new-delegate form,
  with no `--routing`, now launches a bound role outside its routing profile,
  with a notice, instead of requiring routing JSON and refusing any model that
  is not a candidate of the chosen category's route. The form no longer asks
  for routing JSON once a model is picked. The `delegate` tool, resume and
  fork still route bound roles as before.

## [0.23.0] - 2026-11-13

### Changed

- New Paseo delegates honor the roster's and call's `auto_exit` instead of
  forcing it off. Once the final reply is delivered and nested obligations
  are processed, auto-exit archives the agent while retaining its transcript.
  Off, stopped and human-taken-over delegates stay open. Explicit close still
  deletes archived agents. Automatic archive detaches surviving publicly
  discoverable native children without changing their Squire identities. Dormant
  stored agents whose provider is unavailable can be omitted by the supported
  listing and are outside this protection. The SDK's separate list/detach/archive
  calls cannot exclude a concurrent external child attach.
  Status and README wording now describe the actual policy.
  Deliberately changed `test/routing-host.test.ts`'s Paseo launch environment
  expectation from `0` to `1`, and `test/paseo-locator.test.ts`'s always-off
  wording expectation to on/off archive policy. Added API and child lifecycle
  regressions; generic keeps-open host and terminal behavior are unchanged.

### Fixed

- Widget characterization fixtures wait for each view's first publication before
  inspecting it. Fixed event-loop turns or a different session's rendered frame
  cannot complete asynchronous breadcrumb metadata reads. All content/authority
  assertions and existing wait bounds are unchanged; production behavior is unchanged.

## [0.22.1] - 2026-11-11

### Fixed

- Paseo delegates now carry their direct coordinator's native parent link
  while keeping their explicitly selected workspace and working directory.
  A launch without a Paseo parent refuses before contacting the daemon.
  Paseo's native parent archive also archives its children; do not archive
  or delete a coordinator for a terminal handoff while delegates still need
  to run. Existing agents and delegation records are not migrated.
  `test/paseo-launch.test.ts` now expects the parent id at agent creation and
  covers call-time parent selection and missing-parent refusal.
- A delegate in a linked worktree joins its main checkout's Paseo project
  when that checkout is open. Concurrent first launches share one workspace,
  and a launch after workspace archival stays in the same project.
  New `test/paseo-api.test.ts` cases cover placement, concurrent idempotency
  keys, deterministic main-workspace selection and archived receipts.

## [0.22.0] - 2026-11-11

### Added

- Paseo support. When Paseo hosts the coordinator Pi, each delegate starts as a
  Paseo agent in its folder's workspace. Resume and fork are refused there for
  now. Delegates launch with auto-exit off, ignoring the roster's and call's
  `auto_exit`, and the `multiplexer` setting is ignored because the host
  chooses Paseo. An older pi-squire that reads a Paseo delegation record
  refuses that whole delegation tree.

- Opt-in role/task routing for agents bound with `routing_profile`: strict v1
  model/profile policy, required per-call metadata, hard-constraint-aware
  candidate selection and substitutions, durable family-balanced ties,
  applicable cached quota observations, and attempt-scoped served-model and
  review-independence evidence. Unbound agents retain legacy selection; the
  feature requires a compatible pi-squire runtime.

### Fixed

- `delegation_status` advertises the actual served-model, fallback and
  review-evidence structure instead of reusing the frozen routing-record
  schema. The schema now defines the evidence type, and malformed persisted
  fallback observations make evidence unverified rather than violating the
  advertised output. Equivalent compact string enums preserve the existing
  tool-metadata budget; no characterization thresholds changed.
- Correct the refused-daemon expectation in `test/paseo-api.test.ts` to assert
  an error, prompt rejection and client cleanup without matching Node-specific
  WebSocket wording. Runtime behavior is unchanged.
- Routed resume/fork checks the actual source session, not an older delegation
  record: public inheritance refuses private/unknown ancestry and branch-summary
  sources, while persisted routing history prevents a downgrade to unbound
  fallback. After preparation, routed forks validate an owner-only source
  snapshot and give Pi that checked path, so a concurrent private resume cannot
  race into the copy after mail/open. The source is checked again before task
  mail/open. Safe public continuations and legacy sessions without routing
  history remain supported.
  New `test/routing-inheritance.test.ts` regressions cover the shared-session
  public → private-resume → public-fork case, parent branch navigation and
  pre-marker context; `test/routing-host.test.ts` covers paused preparation,
  both mail timings and the installed Pi copy primitive. No existing
  characterization assertions changed.
- Resume/fork notices use the admitted model after tie rotation, including the
  fork cache-write warning. Routed policy exclusions are called exclusions,
  not availability fallback.

## [0.21.0] - 2026-11-10

### Fixed

- `delegation_status` now reports `canResume: true` for a Herdr direct child,
  just as for a tmux direct child. The field describes parent control authority,
  not full call-time eligibility; the resume picker already checks eligibility
  independently, and Herdr resume already works. A new
  `test/herdr-parity.test.ts` case checks the status field and a successful resume;
  no existing assertions changed.
- If task mail fails after resume, rollback now routes through the opened
  locator's owning host instead of treating every non-Herdr host as tmux.
  Existing tmux rollback and Herdr identity fences/recovery text are preserved.
  New `test/host-router.test.ts` cases exercise a third, pane-free host and a
  refused rollback. Persisted locator formats are unchanged; unknown tags still
  fail closed in durable readers.
- A tmux resume whose task mail fails, and whose new window then cannot be
  closed, no longer reports only the mail error. The error keeps the mail
  error and adds that the window (by id and session) may still run Pi with no
  task, with the `tmux kill-window -t` command to close it. A refused close
  whose window a fresh listing shows already gone still reports only the mail
  error. The real-tmux adapter contract case "closeTaskless reports a refused
  close instead of swallowing it" now runs instead of being a known gap; new
  `test/resume.test.ts` cases cover the combined error; no existing
  assertions changed.
- A tmux delegate whose argv, environment value, window name, working
  directory or companion session name ends in `;` now opens with that value
  unchanged. tmux reads any argument ending in `;` as a command separator, so
  such an argv element lost its `;` and such an environment value made the open
  fail. Every argument pi-squire passes tmux now gets tmux's own escape (a final
  `;` is sent as `\;`); the separators that keep a new companion's
  creation and options in one command queue are unchanged. The real-tmux
  adapter contract case "argv and environment values ending in ';' reach the
  program unchanged" now runs instead of being a known gap; new
  `test/tmux.test.ts` and opt-in `test/tmux-real.test.ts` cases cover the
  current, existing-companion and new-companion starts; no existing assertions
  changed.


### Added

- Herdr parity and auto-detection. With no `multiplexer` setting, pi-squire
  uses tmux when only `TMUX` is present and Herdr when only a valid Herdr pane
  context is present; when both are present it refuses and names the setting,
  and when neither is it refuses naming both. `"multiplexer": "tmux" | "herdr"`
  overrides detection in every case, is frozen per launch/resume/fork, and an
  unusable chosen backend refuses without fallback. Delegates get
  `PI_DELEGATE_MULTIPLEXER` (a new documented child variable) so their own
  delegates follow the backend that opened them. `delegation_resume`, the resume
  picker and `delegation_fork` now work under Herdr (the preview refusal is
  removed); nested delegates open as flat tabs in the root's workspace. Before any
  reservation, close or mail, a resume involving Herdr refuses, naming the tab,
  when a Herdr tab already runs the delegate's session file (such as a tab Herdr
  restored after a restart), when a restored pane reports no session and is not
  provably just a shell, or when Herdr cannot be asked. Restored tabs are never
  adopted or closed; pre-restart delegations read as gone. A moved parent pane
  refuses launch naming both workspaces; a moved delegate terminal reads as
  unknown and is not closed. Own-pane widget telemetry now follows the backend
  that actually hosts Pi, not the launch setting, and is withheld when both
  contexts are present without launcher evidence. Resumes now record the opened
  Herdr locator, close a Herdr tab through its terminal-fenced locator if task
  mail fails (when that close cannot be confirmed, the error names the tab and
  the `herdr pane close` to run after checking it), and word their start text in
  Herdr's tab terms. New
  `test/herdr-parity.test.ts` covers selection combinations, overrides, child
  environment, host telemetry, nested/fork/resume parity, restart refusal before
  side effects and unknown probes. Deliberate test changes: `test/herdr.test.ts`
  drops the two "Herdr resume is not available" refusal tests (replaced by
  parity tests) and its selection test now expects an absent setting to mean
  auto-detect (both present refuses) instead of tmux;
  `test/herdr-navigation.test.ts` models its Herdr-hosted Pi without a tmux
  context, since both contexts no longer publish own-pane telemetry; and
  `test/delegate.test.ts`'s exact child environment adds
  `PI_DELEGATE_MULTIPLEXER: "tmux"`. The `verify-pi-squire` skill gains
  `launch --herdr` runs in a private named Herdr session, with
  `herdr-restart` and a Herdr feature recipe.

- Herdr widget Enter and `/delegate-open` now focus a delegate's tab only after
  re-verifying its exact terminal; `--peek` reads recent rows without focusing.
  Retained error tabs remain navigable. Children can select the parent
  breadcrumb to return to a verified live ancestor, including the root.
  Confirmations name the originating tab in Herdr's tab bar, without assuming
  a keybinding. Disposable live-pane telemetry remains distinct from durable
  launch/close authority; tmux behaviour and the opt-in selection are unchanged.
  `test/herdr-navigation.test.ts` covers identity refusals, retained errors,
  explicit widget focus and ancestor return. The internal mixed-history
  expectation in `test/herdr.test.ts` deliberately changes from unknown to
  running for a verified Herdr widget observation; it now asks the owning
  adapter instead of interpreting a tmux-only pane listing. tmux selections still
  compare the current verified window after a pane move, not only fixed startup
  telemetry; `test/navigator-current.test.ts` covers refusal before focus.

- Opt-in Herdr delegation via `"multiplexer": "herdr"` in
  `squire/settings.json`, read at each launch. Delegates open as named,
  unfocused tabs in their direct parent's workspace with their selected cwd
  and environment; task/results still use session mail. Status uses Herdr
  terms, and explicit close re-verifies terminal identity and removes only the
  owned pane, preserving user-added panes and restored/replaced terminals.
  Unavailable probes stay unknown; ambiguous creates remain charged and are
  neither adopted nor closed. Never falls back to another multiplexer.
  The shared adapter conformance suite now includes the real Herdr adapter
  over a deterministic wire fixture, alongside targeted launch, environment,
  mixed-history and safety tests in `test/herdr.test.ts`. No existing
  behavioural assertions or public hook contracts are changed.

### Changed

- One reader for `<agent dir>/squire/settings.json` (`src/settings.ts`) with
  a stated policy per key. A malformed, unreadable or non-object file now
  refuses every key that affects launching or limits with one error naming the
  file (`could not read squire settings <file>: ...` or `invalid squire
  settings <file>: expected an object`): `multiplexer`, `windowPlacement` and
  `companionSuffix`, `maxDepth` at admission, `maxConcurrentDelegates`,
  `maxDelegatesPerRoot`, `delegateTools`, `worktreeRoot` and
  `worktreeRootByRepo`. Before, `windowPlacement`, `maxDepth` and
  `delegateTools` quietly used defaults and the launch was refused later by
  the tree-cap reader with a "tree caps" error. Exposing the delegation tools
  still treats a broken file as `maxDepth` 1; `toolBundles` now also
  disables bundle users, naming the file, when the file is unreadable or not an
  object (before only when it was not JSON); widget settings still fall back to
  defaults with one warning. Deliberate test changes: `test/window-placement.test.ts`
  ("malformed, unreadable or non-object settings refuse launch rather than erase
  tree caps") and `test/worktree-ticket05.test.ts` ("invalid creation keys do
  not affect inherited/cwd launches, but unreadable shared settings refuse
  all") expect the shared settings error instead of `/tree caps/`;
  `test/widget-data.test.ts` ("invalid widget settings name the key/file")
  expects it instead of `could not read widget settings`. New
  `test/settings.test.ts` covers the policy table.
- Default change for tmux users whose environment also has a Herdr pane
  context: with no `multiplexer` setting, launches used tmux and now refuse,
  naming the setting. `"multiplexer": "tmux"` in `squire/settings.json`
  restores tmux.
- When Pi runs in neither tmux nor Herdr and no `multiplexer` is set, the
  refusal now names both multiplexers and the setting instead of only tmux. With
  `"multiplexer": "tmux"` the old "not inside tmux" wording is unchanged.
- Herdr delegate panes now close on a clean Pi exit even while focused, without
  closing user-added panes in the same tab. Error exits and failed starts retain
  readable diagnostics and a shell for inspection; status no longer reports the
  exited delegate as running, and explicit close removes its owned pane. Delegate
  names also label Herdr's native agent sidebar via best-effort display metadata;
  metadata does not control task or window lifecycle. tmux behavior is unchanged.
  `test/herdr.test.ts` adds deliberate runner/status assertions for these new
  exit semantics, including failed starts, signals and metadata failures; no
  existing behavioral assertion or hook contract is weakened.
- Adapter validation now runs one executable delegate-window contract against a
  narrow in-memory model and real tmux on a private socket (skipped only when
  tmux is absent). Backend-specific placement, naming races and command tests
  remain separate. Widget rows now consume only window-state observations and
  use `running` internally instead of the transitional `open` alias; visible
  widget text and eligibility are unchanged. Internal-only fixtures migrate
  deliberately in `test/widget-data.test.ts`, `test/widget-ancestors.test.ts`,
  `test/widget-activity.test.ts` and `test/widget-render-navigation.test.ts`,
  without weakening their existing behavioural assertions.
- New delegate launch records, shared tree entries, and live-window telemetry store
  adapter-owned opaque locators instead of tmux-specific identity fields. Released
  `windowId`/`windowName` records remain readable for status, close, and resume;
  public tool results and messages keep their existing window fields and wording.
  Internal persistence-schema assertions and behavioural test window projections
  migrate deliberately to the new shape (including numeric tmux-id placeholders
  in internal fixtures); frozen released-format fixtures cover compatibility. Malformed or foreign-adapter locators cannot downgrade to legacy
  identity and are refused without closing or resuming a window.
  Schema assertions migrate in `test/delegate.test.ts`, `test/tools.test.ts`,
  `test/new-delegate.test.ts`, `test/tree-reconciliation.test.ts`,
  `test/widget-live.test.ts`, `test/widget-current.test.ts`, and
  `test/widget-data.test.ts`; subtree-close and reattachment fixtures use valid
  numeric tmux IDs. `test/opaque-locators.test.ts` covers frozen released data,
  mixed-format status/close/resume, and fail-closed restoration.
- Shared tree registries now migrate atomically from version 1 to version 2 on the
  first successful locked write. New readers still accept released version-1
  data; released processes reject version 2 before publishing stale routing,
  persisting close fences, or confirming a close. Reload those processes to
  restore their tree controls. A failed or interrupted migration leaves the
  complete version-1 file untouched; downgrade writes are refused.
  `test/tree-version-barrier.test.ts` executes frozen v0.20.2 registry/close
  implementations to reproduce the old false-refund bug and verify the barrier,
  shared-lock interleavings, atomic replacement/crash safety, retained concurrency
  charges, and byte-for-byte unchanged files after incompatible writes.
- Parent child-task stores now write a version-2 wrapper, and new opaque launch
  journal entries use the internal `delegate-start-v2` namespace. New readers
  accept legacy arrays and both start generations; malformed explicit v2 data
  cannot fall back to legacy. Released readers reject the wrapper and ignore new
  starts, so a same-parent downgrade cannot poll opaque launches as gone or poison
  facts later imported into shared accounting—even after a crash between journal
  append and local start save. Launch, resume and fork establish the local wrapper
  before side effects; public `delegate` messages/results and hooks are unchanged.
  `test/local-version-barrier.test.ts` executes the released restore/poll/save
  paths with a delayed, unclaimed child and checks mixed histories, copied-fork
  authority and ordering. Internal payload reads in `test/result-view.test.ts`,
  `test/subtree-close.test.ts`, `test/subtree-close-owner.test.ts` and
  `test/tree-restore-review.test.ts` use a wire projection without weakening their
  behaviour assertions; exact start-type assertions migrate in the existing
  delegate/tool schema tests.

### Fixed

- Herdr auto-detection missed Herdr's default session. Its panes have
  `HERDR_ENV=1`, workspace, pane and socket context but no `HERDR_SESSION`,
  so a Pi started in a plain `herdr` was reported as inside neither tmux nor
  Herdr (only named sessions worked). A pane with an absent or empty
  `HERDR_SESSION` is now the default session: pi-squire calls `herdr`
  without `--session`, without `HERDR_SESSION` and with `HERDR_SOCKET_PATH`
  pinned to the pane's socket, and requires `status server` to report that
  socket with `"session": null`. Its locators record `"session": null` and
  the socket, so default and named sessions (and default sessions on other
  sockets) never route, close or resume each other's tabs; existing named
  locators are unchanged. The not-in-Herdr refusal now names the variables it
  needs.

## [0.20.2] - 2026-11-04

### Removed

- The `/delegates` panel and its alt+shift+d shortcut are removed. Manage open
  delegates in the compact widget, use `/delegate-open` for switch or peek,
  `/delegate` for new tasks, and `/delegate-resume` for follow-ups. Panel-only
  tests are deleted; remaining navigation, close, and resume tests now drive
  those public entry points. README and older panel descriptions are removed.

### Changed

- Running delegate widget rows now show a fixed `working...` secondary line,
  independent of live activity telemetry; finished rows show no secondary line.
  Updated behavior assertions in `test/widget-activity.test.ts`,
  `test/widget-activity-navigation.test.ts`, `test/widget-activity-runtime.test.ts`,
  `test/widget-ancestors.test.ts`, and `test/widget-nesting-final.test.ts` to expect
  the fixed indicator while retaining separate live-reader checks.
- Trusted Pi sessions in this checkout allow the exact `pnpm lint`,
  `pnpm typecheck`, `pnpm test`, and `pnpm check` commands without a permission
  dialog or auto-mode judge call.
- Idle compact widgets use one server-wide pane listing per refresh instead of
  inspecting each delegate pane. Sessions publish their pane locator once at
  startup, and activity reads use `kill(pid, 0)` without spawning `ps`.
  Breadcrumbs refresh on Results changes or every 30 seconds, and widget tree
  reads no longer wait for the writer lock. Enter and peek still verify the
  owner and the current pane at action time, including after window renames,
  moves, joins, or breaks.
  Deliberate test changes:
  - `test/widget-activity-runtime.test.ts` replaces "locator ticks keep observing
    without unchanged rewrites, publish rename/move/clear and reset per
    session/generation" with "locator publishes once per session generation and
    idle ticks spawn no pane probes". Idle ticks leave the startup snapshot alone.
  - `test/widget-live.test.ts` replaces "pid reuse, unknown probe,
    malformed/oversized/generation-mismatched files fail closed" with "live pid
    ignores legacy start token; unknown probe and
    malformed/oversized/generation-mismatched files fail closed". A live PID's
    obsolete start token no longer removes its snapshot. "startup probe failure
    is unavailable; early stop cancels delayed initialization" becomes "stop
    before flush cancels publication without process initialization" because
    publishers no longer run a process-start probe.
  - `test/widget-ancestor-process.test.ts` replaces "actual processes: root
    without launch/registry publishes, leaf switches directly, current pane
    names/moves and server mismatches fail closed" with "actual processes:
    startup pane locator follows names/moves at navigation time and server
    mismatches fail closed". Navigation resolves current names and windows from
    the stable pane instead of waiting for another publication.
  - `test/widget-ancestor-real.test.ts` updates "real private tmux:
    attached-client root switch, exact pane/server scope, rename and moved-window
    reattachment" to expect an unchanged startup snapshot after rename or break.
  - `test/widget.test.ts` updates "shutdown while a window read is pending cannot
    resurrect a widget" and "cap zero and terminal-only history stop overview
    tmux reads" to observe pane listings instead of window listings.
  - `test/widget-current.test.ts` updates "current child lookup does zero
    locator/inspect work for unavailable/empty windows and no current candidates"
    and "cap0 and no-candidate Overview refreshes never inspect/locate children
    independently of the publisher" to use the shared pane listing.
- Child compact widgets replace ancestor rows and the `Delegates` header with one
  breadcrumb ending in `(you)`. Enter on it switches to the direct parent; x
  refuses close, and Left and Right do nothing. Children use the base indent,
  and the two-column selection gutter stays fixed. Root widgets keep their
  `Delegates` header. Names omit their own nonempty agent prefix, and transcript
  ages say `active` instead of `file`. Deliberate frame and navigation expectation
  changes are in `test/widget-ancestors.test.ts`, `test/widget.test.ts`,
  `test/widget-data.test.ts`, `test/widget-navigation.test.ts`,
  `test/widget-activity-navigation.test.ts`, `test/widget-nesting06.test.ts`, and
  `test/widget-nesting-final.test.ts`.
- The compact widget keeps its two-column selection gutter while unfocused, so
  focusing the list no longer shifts the tree right. `test/widget-ancestors.test.ts`
  and `test/widget.test.ts` now expect the indented unfocused rows; the first and checks that focusing keeps every
  row in its column.
- `delegation_close` records the close without posting a cancellation message or
  waking the model. UI closes still wake the model. The tool close regression in
  `test/tools.test.ts` now expects silence, and the stopped-root cancellation test
  in `test/subtree-close.test.ts` uses the UI close path to retain its wake check.
- Browse open delegate descendants in the compact widget with Right to expand
  or enter a branch and Left to collapse or return to its parent. Right does
  nothing on a childless row, Left on any nested row returns to its parent, and
  ancestors ignore both. A collapsed row shows its open-descendant
  count as +N instead of a task-count secondary line. Leaving the list collapses
  all branches. Enter and confirmed x work at every depth. Widget tests now pin
  collapsed counts, tree keyboard behavior, and mixed-depth overflow wording;
  obsolete task-summary tests are removed.
- Press x in the focused compact widget to close the selected subtree. The widget
  always asks for confirmation, including finished delegates, in plainer words
  ("Close <name> and its delegates? Worktrees and branches stay."); the close
  confirmation tests in `test/navigator-current.test.ts`, `test/widget-navigation.test.ts`
  and `test/widget-nesting-final.test.ts` expect them. Ancestor rows
  refuse close and omit x from their hint. New keyboard tests cover cancellation,
  finished and running closes, and ancestor refusal.
- Enter in the focused compact delegate widget switches straight to the selected
  delegate's verified tmux window. A dim hint explains how to focus the list;
  focused hints show the selected row's keys. Widget navigation and rendering
  tests now expect direct switching instead of the details panel. Ancestor and
  activity layout tests include the new hint; the nested widget test replaces
  removed branch-detail browsing with a direct switch assertion.

## [0.20.1] - 2026-11-02

### Changed

- `delegation_fork` warns when its effective model differs from the source's
  last model: copied context will be written to a new cache, with an approximate
  token count when source usage is available. The model parameter and README
  explain the cost; same-model forks retain their cache behavior. New fork tests
  cover changed/same models, effective model locks and missing or invalid usage.

## [0.20.0] - 2026-11-02

### Added

- `delegation_fork({ id, task })` starts a new delegation from a direct child's
  session context using `pi --fork`, leaving the original session and window
  untouched. It runs in the child's folder or a new managed worktree, inherits
  resume-style model/thinking/auto-exit defaults, and reapplies current roster,
  nesting, capacity and trust checks. New records, status and results carry
  `forkedFrom`; replies use the new session's own address. The metadata budget
  test increases from 10,000 to 12,000 characters to cover the fifth tool.
  Managed forks report their cwd, branch, base and uncopied changes, and their
  prompt directs them away from the original checkout; non-isolated forks warn
  about sharing a folder with a running source. Foreign callers get an explicit
  direct-parent refusal, and the
  fork tool declares its destructive-operation hint.

## [0.19.1] - 2026-11-02

### Removed

- Fresh sessions no longer report other sessions' running delegates at
  startup, and the "owner discovery unavailable" and "discovery is limited"
  warnings are gone with that check. A session only ever reports its own tree;
  to collect the delegates of a session you closed, reopen that session. The
  tests that pinned the startup notices now pin that a fresh session reports
  nothing, and the notice-budget tests are removed.

## [0.19.0] - 2026-11-02

### Changed

- **Breaking:** Pi 1.5.0 or later is now required. Delegate result expand hints use Pi's
  configured keybinding, and the new-delegate settings form reports that Pi is
  waiting for a choice. The render tests now
  require the configured key in the hint instead of accepting a missing key;
  form tests pin its blocked-input status. The active-tools
  test fake now preserves retained tools' order, matching Pi 1.5.

## [0.18.4] - 2026-11-02

### Fixed

- Fresh-session owner discovery no longer warns that tmux could not be asked
  when tmux answered but a busy startup held its answer past the 200 ms notice
  budget. Discovery now runs after `session_start` returns instead of holding
  it, the tmux listing is bounded by the tmux client's own timeout, and the
  200 ms budget covers only the registry scan after it. The warning now carries
  tmux's error message, and the newest-tree sort reads each registry's
  modification time once. Tests that read discovery notices now wait for them.

## [0.18.3] - 2026-11-01

### Changed

- Model-facing delegate completion messages link the task copy instead of
  quoting it, omit the workspace launch summary, and keep only the checkout
  summary without path categories. Result bodies, errors, identity and file
  pointers are unchanged. Task previews, workspace facts, and full snapshots
  remain in saved message details and the expanded view. Tests that pinned the
  previous model-facing wording now assert this shorter projection.

## [0.18.2] - 2026-11-01

### Fixed

- Agents without a `tools:` field inherit available deferred and codemode tools
  from root sessions, just as they already did from nested delegates. Inactive
  direct tools and hidden tools remain excluded. Pi initially declares the
  selected tools in the child; extensions that enable optional tools on demand
  must deselect them during child startup. This can increase initial declarations
  for root-launched delegates whose extensions do not deselect those tools.
- Creating a companion session no longer saves the first delegate's environment,
  including `PI_UNATTENDED` and API keys, into the session for later windows to
  inherit. Each delegate still receives its own launch environment. Existing
  polluted sessions are not changed. The fresh-companion argument test now pins
  window-local environment delivery instead of session-level `-e` options.
  Launches still pass only Squire's environment and `session:launch` additions,
  never a copy of the parent's full process environment.
- tmux failures report a bounded subcommand error instead of raw process errors
  or stderr that could expose launch arguments or environment values. The two
  failed ownership-recheck tests now expect the bounded error wording.
- The discovery-count regression uses a controlled clock so additional parallel
  test load does not turn its structural count assertion into a timing failure.
  The separate real-time discovery deadline test and 200 ms product bound are
  unchanged.

## [0.18.1] - 2026-11-01

### Changed

- The delegation tools put about 70% less text in a model's context: in a
  codemode root their declarations drop from about 5,100 estimated tokens to
  about 1,400. The descriptions and parameter notes are shorter, and the output
  schemas carry no field descriptions. `workspace`, `workspaceSnapshot`, and a
  workspace attempt's `plan` and `attempt` are declared by their discriminant
  and directory only, with their other fields left open; the structured data
  itself is unchanged. Tests that pinned the old wording are updated.
- A delegate's appended prompt is its agent body and working-directory line
  only. The paragraph naming the parent's address and the final-message rule
  are in the per-run `squire_delegate_task` section alone, where they were
  already repeated.

## [0.18.0] - 2026-11-01

### Changed

- New root companion sessions deliberately default to `<project>-delegates`
  instead of `<project>-delegate-session`. Set `companionSuffix` in
  `<agent dir>/squire/settings.json` to use another suffix, such as `playpen`.
  Existing companions and saved identities keep their names, including for
  nested launches and resumes.

## [0.17.0] - 2026-11-01

### Breaking

- Nested launches and resumes no longer cap a child's tools to its direct
  parent's. A nested child gets the tools its own agent file gives, as at top
  level, and `session:launch` additions are no longer cut back afterwards; the
  `allow_nested_delegation` list is the boundary. A read-only child started by
  a writable parent now keeps tools such as `grep` that the parent lacks. The
  "Nested tool ceiling" notices are gone. Tests that pinned the ceiling now pin
  the new behaviour.

### Added

- `toolBundles` in `squire/settings.json` names shared tool lists; an agent's
  `tools` field uses one as `$name`, for example `tools: [$readonly, pstack_models]`.
  An unknown bundle, a `-$name` entry or an invalid setting disables the agent
  that uses it.

## [0.16.0] - 2026-11-01

### Breaking

- `delegation_close` now closes a persistent descendant subtree rather than one
  local window. Its structured result adds `complete` and per-member outcomes;
  partial failures return `isError:true` with details rather than discarding
  successful members in a thrown tmux error. Close requires a readable shared
  fence before kills. Old single-window wording/schema, direct-close-on-corrupt-
  registry, poll and placement text assertions deliberately change; local
  genuine result publication remains warning-only. Unknown/foreign/obsolete
  target ids refuse before effects. Canceling unfinished children now requires
  direct-parent processing rather than silently releasing the task barrier.
- Delegations recorded without the required original-root placement identity
  can no longer be resumed after this update, including pre-nesting and
  identity-less records even when reopened by their original root. Resume tools,
  commands and picker refuse before trust, mail, exited-window kill, reservation
  or spawn effects. No legacy identity synthesis or migration is provided.
  The subtree-close identity-less resume fixture now asserts this refusal when
  composed with root placement; its earlier fallback expectation is superseded.

- Require pi-session-mail 0.6.0 or another provider of all four message hooks.
  Upgrade mail and squire together: squire now owns delegate task settlement
  through `message:reply`; mail no longer automatically answers task requests.

- Agent frontmatter now uses `auto_exit` (boolean, default true).
  Old `auto-exit` and `extensions` fields are silently ignored, with no
  warnings or validation. In particular, old `auto-exit: false` now leaves
  auto-exit on unless `auto_exit` or a call override disables it.
  Agent-specific extension path resolution and launch arguments are removed
  for both launch and resume; normal Pi extension loading and `session:launch`
  customization remain. CLI flags, commands, internal fields and environment
  variables keep their names. Updated agent-file, auto-exit, delegate, real-Pi
  tool-selection, resume and hook tests for this deliberate contract change.

### Changed

- `/delegate-open` now reuses positively verified
  current pane/server/owner locators for reattached latest sessions, without
  rewriting historical launch/result facts or changing close authority.
  A lost or replaced current locator never falls back to an old still-open
  window; peek captures the exact verified Pi pane.
  Verified live latest rows remain navigable even before historical disappearance
  is polled. Closing live navigation rows confirms the separate durable control
  scope; telemetry never retargets a kill, and reattached windows may remain open.
  Post-switch ownership loss reports the completed switch honestly.
  Add `test/navigator-current.test.ts` for current-window races and extend
  `test/widget-nesting-final.test.ts` for direct-parent resume refusal.
- The interactive direct-delegate overview deliberately replaces only Squire’s
  running-count entry when its cap is positive, preserving custom footers/editors
  and the own-delegate badge. Cap zero and non-TUI hosts retain the running count.

### Added

- Nested delegate overview: root-to-parent ancestor rows with direct live-window
  navigation, parent-first Down and cap-zero ancestor navigation plus the existing
  direct-child count. Same-id reopens use owner-correlated current pane/server/
  window metadata, independent of strict task activity launch correlation.
- All-depth descendant **task/launch-id** summaries beneath direct coordinator
  rows, preserving failed/stopped/missing outcomes and failures across resumes.
  Read-only semantic provenance and coverage keep registry accounting distinct
  from actual replies; unknown/partial coverage is explicit. Summaries share one
  secondary line with factual activity and take priority at narrow widths.
  The former cap-zero empty-widget assertion deliberately changes for delegates;
  async ancestor metadata tests now wait for the observable refreshed frame.
  Corrupt descendant owner facts show unavailable counts without freezing fresh
  ancestors/direct rows. Hidden/empty child views skip locator I/O, and unchanged
  positive locator observations do not rewrite telemetry snapshots.
  No task/control policy, result barrier, provider contract or second tree index.
- Factual live direct-delegate activity from actual concurrent/nested tool-call
  ids and bounded assistant response text, propagated across Pi processes by
  disposable owner-only snapshots. Launch correlation separates resumed tasks
  from stable sessions; lifecycle cleanup and known task results/close clear
  activity independently of task delivery. No thinking, tool results, inferred
  intent/waits, extra model calls, counters or stale-state timer. Uncorrelated
  manual reopen has no task-row activity. The common launcher now includes a
  private stable-session/launch correlation environment value; launch-wire tests
  deliberately account for this per-launch field.
- Live, passive direct-delegate overview in interactive Pi: running children
  first, then finished-open children, newest within each group, with stable
  session keys, mutable native titles and actual failure/stopped outcomes.
  Native file-backed renames and unflushed title mirrors refresh without naming
  tools or model calls. Responsive themed tree rows clamp narrow/wide text and
  omit model then file-age metadata as space shrinks.
- `delegateWidgetPlacement` (above/below, default above) and
  `delegateWidgetMaxEntries` (default three) in the existing Squire settings.
  Independent observation continues after task completion and is cleaned up on
  reload; no focus keys or tree accounting semantics change.

- Provider-neutral process-local completion holds: active exact-session Squire
  runtimes advertise support in the versioned `pi.completion-holds.v1` data
  table. External holds gate new final task replies, tree completion and
  auto-exit until every current-session entry is ready. Host registrations are
  runtime-owned and removed on every shutdown; provider holds survive reload
  but are not durable across process restart.

- Synchronous `squire:identity` lifecycle notification with a frozen,
  exact-session root/delegate/invalid observation, emitted after identity
  restoration and persistence and before later asynchronous startup work.
  Consumers can observe ordinary reopen and runtime replacement without
  treating launch environment variables as identity authority.

- Explicit ancestor-scoped subtree close.
  Shared admission/own-entry dispatch fences precede effects, including root
  reservations. Already-dispatched unknown creates remain charged/fenced and
  partial; bounded explicit retries never guess no-start. Current verified
  id+name locators include manually reattached same-id coordinators. Per-member
  errors preserve successful closes; shared companions, branches and worktrees
  are retained, and ordinary runtime exit never cascades.
- Confirmed closes are imported only by the direct-parent semantic owner as
  durable canceled/missing child outcomes. Offline restoration and settlement
  retain the processing barrier, root replay-stop behavior and genuine
  mid-close/late worker replies. Completed fences allow a new authorized,
  lifetime-counted direct-parent resume without reviving canceled descendants.
- Restore exact-session delegation trees without recreating live workers,
  including offline child/coordinator replies, pending result processing and
  concurrency for a manually reopened unfinished coordinator. Shared registry
  ancestry drives descendant status/navigation; each direct parent's local
  results/outcome inbox remains authoritative.
- Single Squire process owner per Pi identity, using the existing bakery lock.
  Already-claimed Squire input is durably staged for the sole owner across
  duplicate scans and delayed startup. Losing/stale runtimes cannot act or
  clear a replacement token; ordinary parent exit never closes children.
- Bounded fresh-session notices explain reopening direct owners without
  adoption: current agent/session directory, newest 64 registry files, at most
  10 owners, 1 MiB per tree, one 200 ms cooperative notice budget, and explicit
  unavailable/truncated scope.
- Shared per-root tree registry and atomic cross-process launch reservations.
  `maxConcurrentDelegates` and `maxDelegatesPerRoot` default to 16/64 with
  maxDepth > 1, remain unlimited when absent at depth 1, and accept zero for
  unlimited. Settings changes affect subsequent launches/resumes; refusals
  report count/limit without queues or killing existing work. Resumes spend
  new launches; completed open windows free concurrency, not lifetime count.
- Publish worker terminal accounting independently of the parent's process,
  retaining 03's local result-processing authority and durable reply retries.
  Preserve failed-versus-uncertain launch/resume handling, recover child window
  locators after lost tmux responses, reconcile disappeared workers and retain
  ambiguous reservations until positive evidence exists. Counts survive
  ordinary root/coordinator restarts. Separate Node-process contention/crash
  fixtures are reusable by the later subtree-close slice.

- Nested unresolved project trust goes directly to the attended root's squire,
  outside model questions and task mail, with agent-chain, requester and
  directory/source context. Root-local and remote prompts share a serialized
  queue, including while the root is busy. Preserve scoped/source-worktree
  resolution and explicit approval/denial flags on launch and resume.
- Bound ordinary trust requests to ten minutes including queue wait. Cancellation,
  disconnect, expiry and either runtime's replacement stop the pending launch
  and dismiss its question; late approvals and old requests after restart cannot
  save trust or revive work. Persistent choices are saved only by a live
  requester; launch-only choices remain unsaved. Unavailable/unattended roots
  refuse without opening delegate UI. Squire uses owner-token loopback control,
  without provider internals, permission inheritance or pending-request replay.
  Deliberately replace the interim nested-trust refusal tests with root-choice
  behavior, real-provider isolation and separate-process kill/restart coverage.
- Nested launch/resume tools are capped by the direct parent’s actually available
  operations, including codemode/deferred and active model-only tools. Requested
  patterns become exact registration grants after `session:launch` customization;
  neither `delegateTools` nor hook-added extensions can widen them. Launch/resume
  notices report removed tools and restricted patterns; top-level selection stays
  unchanged. Real Pi 1.3 execution and isolated CLI launch/resume tests cover the
  deliberate nested-only behavior.
- Complete nested-grant validation: false and empty lists grant none, malformed
  values disable the agent, duplicates are removed, and unavailable child names
  warn without disabling known entries. An agent with a permission map warns
  when a listed child lacks one, including `true` grants over the current roster.
  This heuristic does not compare policies or inherit permission authority;
  tool restrictions and permission rules do not provide filesystem isolation.
- Unreleased nested-worker lifecycle: `maxDepth` (default 1), current-agent
  `allow_nested_delegation` grants and bypass-resistant launch/resume admission,
  including trusted project-agent shadowing. Coordinators get all four
  delegation tools even with an explicit tools list; listing tools alone warns
  and grants nothing. Nesting remains an incomplete integration milestone:
  full integrated real-model and permission-forwarding validation remains required
  before production use.
- Persist parent/root/depth/agent/chain identity and auto-exit state for manual
  same-session reopening. Expose read-only parent/root/depth/frozen chain on
  `session:launch`, alongside existing mutable args/env customization.
- Durable direct-child task completion and result-processing barrier. No
  intermediate coordinator reply/exit while children run; out-of-order results
  and rolling fan-out finish only after a later processing run settles. Results
  arriving during final settlement force processing before completion.
  Coordinators can recover after fallback exhaustion while workers run; their
  final run determines success/failure. Confirmed disappearance produces the
  existing missing-result outcome; unknown tmux state does not release work.
- Separate coordinator identity/auto-exit and running-child footer keys, retain
  parent delegation guidance in coordinators, and keep trust questions out of
  unattended UI. Update deliberate single-level-only
  registration, hook shape, footer and persistence expectations in tests;
  execute the expanded README hook example and real-mail multi-instance
  lifecycle coverage.

### Fixed

- Keep factual activity end/settlement observation live when Squire task-owner
  processing fails or owner-record reads are unavailable, without granting action
  authority. Check publication ownership only at startup, not on each text delta.
- Normalize process-start observation to C locale and UTC for live activity and
  native-title mirrors, so differing parent/delegate time zones or locales do not
  hide metadata or falsely delete a live activity snapshot.
- Preserve the original root project companion preference through nested
  cross-project launches, same-id coordinator restarts without launch environment,
  and direct-parent resumes while the root is absent. Save one `rootPlacement`
  base in existing identity/local/shared tree records, keeping call-time
  current/companion mode and marked/unmarked alternative selection separate.
  Malformed or conflicting required placement identity fails closed; nested
  parent-preference contradictions are refused before target trust resolution.
  Identity-less resume refusal is declared above under Breaking; no relocation
  or repair system is added.
  Existing synthetic identity fixtures and full-identity assertions deliberately
  include this required field. Add real-provider/Git cross-project coverage and
  actual coordinator process shutdown/SIGKILL/reopen with root-absent resume.
- Incomplete transcript/child-identity restoration now fails closed for both
  completion and admission, retains known own child obligations and refuses
  incidental saves until repair/reopen. Foreign copied history stays excluded.
- Stage matching input atomically without waiting for a contended owner lock;
  only the token owner drains, with callbacks outside that mutex. Preserve
  timestamp/path order, avoid idle lock writes, and report unpersistable input
  explicitly instead of silently falling through to plain mail. Ready owners
  can use normal direct processing when staging alone is unwritable.
- Always run runtime shutdown cleanup after input/owner failures, closing old
  trust controls/timers before replacement. Persist explicit root user stops
  without automatic replay on reopen; fresh live results/gone outcomes still
  wake normally and clear that replay hold. Ordinary crash recovery remains.
  Root continuations use response wording rather than coordinator task reports.
- Ownership errors name the PID/file; discovery reports owner-read/tmux failures
  once and shares one total latency budget. Document ordinary-mail/ask and
  shared running-record consequences of duplicate provider processes.

- Restrict resume execution and picker authority to the original direct parent,
  retaining root/depth, live-session/obsolete-chain protections and current
  grants, caps, tool ceiling and trust resolver. Fork/clone copies are history,
  not authority; inherited launch environment no longer assigns identity.

- Keep durable local result/gone delivery, coordinator wakes and close tracking
  working when shared fact publication fails; warn and reconcile those saved
  facts at the next admission. Worker frozen-terminal publication remains
  mandatory before transport. A confirmed window open stays successful and
  locally tracked even if accounting publication fails, and refund failures
  preserve the original tmux certainty/error. A refused concurrent resume no
  longer releases another call\'s in-flight guard.
- Retain frozen answers when task context is unavailable rather than bypassing
  terminal accounting, and skip failure-cleanup transactions after successful
  resumes. Clarify malformed-settings behavior and unresolved-launch refusals.

- Refuse launches/resumes on malformed, unreadable or non-object shared squire
  settings instead of silently losing configured cap limits. Deliberately
  update window-placement/worktree-setting tests that previously allowed
  inherited/cwd launches with an unreadable settings file; readable unrelated
  creation settings still do not affect those launches.

- Preserve default leaf task guidance and takeover wording; only effective
  coordinators receive child-first reporting instructions, including after a
  current grant change. Refuse unhealthy durable child-task storage before
  launch/resume effects rather than reporting failure after a child starts.
  A task-wording lookup failure uses the original leaf wording before ownership
  is recorded, so invalid depth configuration cannot strand an unprompted task;
  launch admission still refuses invalid configuration.

- Persist owed delegate task answers and frozen reply retries across reload,
  restart, resume and same-session manual reopening. Bounded startup retries
  tolerate delayed mail initialization; remaining reply write failures are
  visible and block auto-exit. Stops hold tasks through failed runs; successful
  recovery, final failure, fallback and no-answer wording are preserved.
  Updated `test/auto-exit.test.ts` for consumer-owned reply/exit behavior and
  added real-provider task-reply and correlation regression coverage.
- Correlate every request id in a batched reply and suppress duplicate final
  results even when a transport retry writes a fresh reply envelope.

### Changed

- Default companion placement now groups delegate windows by the owning root
  project's main-checkout basename (or root working-directory basename outside
  Git), using `<project>-delegate-session`. Roots, same-named projects and
  normalization collisions intentionally share managed companions without
  sharing delegation ownership. Unmarked sessions are left untouched; numbered
  alternatives are reused, including across parallel launches. Git inspection
  failures report a basename fallback notice. Launch and resume use the root's
  project even for cross-project tasks; `current` placement and delegate window
  names are unchanged. Existing companions and live windows are not migrated.
  Updated the tmux, window-placement, tools, navigator, delegate-render,
  workspace, and worktree ticket 04/05 tests for the deliberate placement
  behavior change; added project-companion and real-tmux regression coverage.
- Broken `.git` pointers now report Git state as unknown rather than as a
  confirmed non-Git directory. This shared Git detection applies to workspace
  records, status, snapshots and worktree-source errors, as well as companion
  placement fallback notices.

## [0.15.0] - 2026-10-30

### Breaking

- Agents move to one file per agent in the agents folders Pi agent tooling
  shares: `<agent dir>/agents/<name>.md` and, when the project is trusted,
  `<cwd>/.pi/agents/<name>.md`, which replaces a global file of the same name.
  `<agent dir>/squire/agents/<name>/AGENT.md` is no longer read; while that
  folder exists, a warning says so. `squire/delegation_prompt.md` stays where
  it is.
- The body is now wrapped in `<agent_instructions>` lines by default
  (`prompt_mode: append`). `prompt_mode: replace` builds the delegate's prompt
  exactly as before.
- `exclude-tools` is removed: a file that still has it gets a warning and the
  field is ignored, so the delegate's tools follow the usual rules (its
  `tools` line, or the parent session's active tools when there is none, plus
  the `delegateTools` setting) with nothing taken off. List the delegate's
  tools in `tools` instead.
- A `model` or `fallback` entry the model registry does not know is no longer
  skipped for the next candidate: it goes to the child's `--model` unchanged,
  and Pi reports it if it cannot resolve it.
- A delegate whose agent has no `tools` field now gets the parent session's
  active tools when the launch or resume starts, passed as `--tools`, instead
  of Pi's default tools. An empty `tools` field (`tools:` or `tools: []`) now
  means no tools except the `delegateTools` setting, and `--no-tools` when that
  is empty too; it used to mean the parent's tools.
- A delegate now gets exactly its selected tools, MCP tools included. Pi
  kept every MCP tool registered, callable from `codemode` and loadable by
  `tool_search`, unless a `--tools` entry started with `mcp__`; pi-squire now
  adds the entry `mcp__`, which names no tool, to a list with no such entry,
  so an MCP tool reaches a delegate only when its tools (or the parent's, for
  an agent without `tools`) name or match it. Name a server's tools, such as
  `mcp__docs__*`, to keep them. Tests changed with it: the argv tests in
  `test/agent-files.test.ts`, `test/delegate.test.ts` and
  `test/resume.test.ts` now expect the extra `mcp__` entry.
- Migration: move each `<agent dir>/squire/agents/<name>/AGENT.md` to
  `<agent dir>/agents/<name>.md`; add `prompt_mode: replace` to keep today's
  prompt; replace `exclude-tools: a, b` with a `tools` line naming the tools
  the delegate should have.

### Added

- An agent whose file is invalid is disabled: it is left out of the roster
  and of the `delegate` tool's description, a warning names the file and the
  reason when the session starts (and before a run, for a file that turns
  invalid meanwhile), and a call or resume that names it is refused with that
  reason instead of "no agent named".
- Every agent field is optional: `description` defaults to the name, an absent
  `model` or `thinking` runs on the parent session's current model or level,
  and an unknown `thinking` is dropped with a warning instead of leaving the
  agent out. `model` and `fallback` entries may be aliases such as `sonnet`,
  each resolving to one model; a `*` pattern makes the file invalid, so the
  agent is disabled. A body may be empty.
- New agent fields: `display_name` (shown on the delegate card, in
  the compact widget and in the window title; it may hold only ASCII letters,
  digits, `-` and `_`, and any other value, a space, `#`, `.`, a non-ASCII
  letter or an empty value among them, makes the file invalid, so the agent is
  disabled), `enabled: false` (leaves the agent
  out; a project file hides a global agent of the same name), `locked` (`true`
  or a list of `model` and `thinking`: a call or resume that passes a locked
  field runs on the agent's value, and the result says which agent locked
  which field; passing the agent's own value is the same as passing nothing,
  so its fallbacks still apply; a resume runs a locked field on the file's
  current value, not on what the delegate last ran on) and `prompt_mode`.
  Keys pi-squire does not use, such as `max_turns` or another extension's
  policy, are ignored without a warning.
- The `delegateTools` setting in `<agent dir>/squire/settings.json`: tool
  names or `*` patterns added to every delegate's tools, from its agent's
  `tools` or the parent's, for the tools a `message:*` provider gives a
  delegate to reach its parent. Empty by default.
- A `tools` line of only `-name` entries (`tools: -bash, -write`) gives the
  delegate the parent session's tools less those (a `-name` entry may be a `*`
  pattern), then the `delegateTools` setting. A `+name` entry, or tool names
  and `-name` entries mixed, make the agent file invalid, so the agent is
  disabled. pi-squire always passes the child a plain `--tools` list.
- A `delegateTools` entry that starts with `+` or `-`, or holds a comma,
  refuses every launch and resume with an error naming the settings file,
  before the task is sent or a window opens.
- A `tools` or `fallback` YAML list entry holding a comma, such as
  `tools: ["read,-bash"]`, makes the agent file invalid, so the agent is
  disabled with a warning naming the file and the reason. A comma-separated
  line (`tools: read, bash`) and a list of single names still work.
- A resume without `thinking`, for an agent that does not lock it, now runs
  on the level the delegate last ran on, read from its session (the last
  thinking-level change on the active branch, such as a change the user made
  in the delegate's window or a clamp to a new model), instead of the level
  recorded when the delegation started; the recorded level remains the
  fallback when the session has none.
- A tool that only an agent's own `extensions` register reaches its delegate
  only when the agent's `tools` list or the `delegateTools` setting names (or
  matches) it. With no `tools` field, or only `-name` entries, the baseline
  is the parent session's active tools alone; pi-squire never loads an
  agent's extensions in the parent. (An unreleased change on this branch had
  loaded them in the parent to add their tools to that baseline; its tests in
  `test/agent-files.test.ts` and `test/pi-tools.test.ts` now pin this rule
  instead.)
- A running delegate that hits a usage limit now resolves a `fallback` entry
  that is an alias or bare id (such as `sonnet`) to one model with Pi's
  `--model` resolver, in the listed order, instead of skipping every entry
  that is not an exact `provider/id`. Each model is tried once, never the one
  that just failed.

## [0.14.0] - 2026-10-27

### Removed

- `/delegate-open --popup` no longer opens a tmux popup, and the popup title from 0.13.1 (the close key in
  its title) goes with it. `--popup` is now an unknown-flag usage error. The
  poll runs again only while a delegation is running. The close hint was hard to
  see in some themes, and a switch covers the need.

### Changed

- `/delegate-open <id>` with no flag switches your tmux client to the delegate's
  window. The switch notice says your tmux last-session key returns you. The `s` key is gone. With no client attached,
  switch still refuses; peek and close still work. tmux 3.2 stays the minimum,
  for `new-session -e`.
- Tests changed with it: in `test/navigator.test.ts` peek, no-client, failure, `/delegate-open` parsing, default and completion
  tests now expect a switch, and the popup lifecycle tests are replaced by one
  test that the poll runs only while a delegation does; `test/tmux.test.ts` no
  longer tests `popup` and `closePopup`, and `test/popup-parent.ts` and the
  fake's popup support are gone.
- Tests changed with the agent files: the harness writes `agents/<name>.md`
  and the retired fixture to `squire/agents/<name>/AGENT.md`; prompt
  assertions expect the `<agent_instructions>` wrapper; the roster, empty-roster
  and malformed-file tests in `test/delegate.test.ts` and `test/tools.test.ts`
  follow the optional fields and new location; the fallback render test skips
  a model without credentials rather than an unknown one; the `display_name`
  test names its agent `Code_Reviewer-2`, since a space is no longer accepted;
  and `test/exclude-tools.test.ts` becomes `test/agent-files.test.ts`.
- Tests changed with tools inheritance: the test that pinned an empty `tools`
  field as the parent's tools now pins it as no tools; the argv tests in
  `test/delegate.test.ts` expect the parent's tools as `--tools`; and an
  invalid `delegateTools` now refuses an agent without a `tools` field too.

## [0.13.1] - 2026-10-27

### Changed

- A delegate's popup title names the key that closes it, with your tmux prefix,
  for example `scout-first · C-b d to close`.

## [0.13.0] - 2026-10-26

### Added

- `/delegate` with no arguments opens a new-delegate form: pick an agent, write
  the task, name it, then a settings screen for model, thinking level (only the
  levels the model supports, clamped, visibly, when the agent's default or a new model does not support it), auto-exit,
  working directory and worktree. It launches through the same path as the
  typed command. `/delegate-resume` with no arguments opens a picker of the
  delegations that can be resumed, then an editor for the follow-up. Typed
  commands and the tools are unchanged; the two commands no longer print
  their usage when typed bare.
- `@earendil-works/pi-ai` is now a peer dependency (`*`), supplied by Pi.

## [0.12.0] - 2026-10-26

### Changed

- Delegates open in a companion tmux session, `<your session>-squire`, instead
  of your own session, created on demand and removed by tmux with its last
  window. pi-squire marks the session it creates (tmux session option
  `@squire-companion`), so only a marked session counts as a companion: your
  own session called `pi-squire` gets `pi-squire-squire`. Set
  `"windowPlacement": "current"` in `<agent dir>/squire/settings.json` to open
  them in your session as before; any other value refuses the launch.
  The start message, `delegation_status` and the delegate card name the session,
  and the `delegate` and `delegation_resume` results and the status details gain
  an optional `windowSession`. `session:launch` is unchanged.
- tmux 3.2 or later is now required (it was 3.0); `/delegate`, `/delegate-resume`
  and the tools refuse an older tmux with its version.

## [0.11.0] - 2026-10-26

### Added

- The `session:launch` payload gains a read-only `toolCallId`, the ID of the
  `delegate` tool call that started the launch, so a listener can tie a
  delegate's window to that call. It is `undefined` for a launch from the
  `/delegate` command.
- `delegation_resume` and `/delegate-resume <id> [--model …] [--thinking …] [--auto-exit|--no-auto-exit] <task>` reopen an exited delegate's own session (`pi --session <path>`) in a new window with a follow-up task. The resume is recorded as a new delegation with `resumedFrom`; mail, replies and usage-limit marks use the delegation's session id, so records from before resuming read as before. A delegate whose working directory is gone, one still running, one whose window is open and an older delegation of a resumed chain are refused. `delegation_status` shows `resumed from` and `resumed as`, results and closed-without-a-result messages name `resumedFrom`, and the latter point to `delegation_resume`. The `delegate` tool's description mentions it, and `--session` joins the launch invariants listed for `session:launch`. A resume emits `session:launch`
  too, with `toolCallId` set to the `delegation_resume` call, or `undefined`
  from `/delegate-resume`; unlike a launch's, it comes before the task is sent,
  because a resume mails the task only once its window is open (mail for a
  window that never opened would otherwise reach the next resume as a second
  task; a failed send kills the new window). A resumed delegation is never
  reported closed without a result.

## [0.10.0] - 2026-10-24

### Added

- `/delegate --worktree-source <dir>` and the `worktree_source` input select another existing Git checkout as the frozen base and trust identity for managed worktrees. Unresolved protected resources in that planned checkout require the parent's decision before creation.

- `/delegate --worktree-base <commit-ish>` and the `worktree_base` tool input create managed branches from an explicitly resolved local commit. Resolution is frozen, never fetches, and supports valid explicit commits from an unborn source checkout.

- Managed worktree placement can be configured per call in
  `<agent dir>/squire/settings.json` with a global `worktreeRoot` template and
  canonical-main-repository `worktreeRootByRepo` overrides. Placement settings
  affect only worktree creation; inherited and `cwd` launches never read them.
- `/delegate --worktree <branch>` and the `delegate` tool's `worktree` input
  create a managed worktree from the source checkout's frozen committed HEAD,
  in the built-in sibling `{repo}-worktrees/{branch}` layout. Source dirty
  paths are summarized but never copied. Launch attempts are journaled before
  creation; known pre-window failures roll back only a proven pristine checkout
  and branch, while uncertain or changed resources are retained with recovery
  facts. Once a window opens, the workspace is retained. Managed workspace
  facts appear in results, status and expanded rendering.
- The `session:launch` payload gains a read-only `cwd`, the directory the
  delegate's window opens in. The window opens there whatever a listener
  assigns; appending args and adding env keys work as before. The README
  example and its test read it.
- Each delegation records its working directory and session-storage
  directory. The `delegate` tool's structured result carries `cwd` and
  `sessionDir`; `delegation_status`, result and closed-without-a-result
  messages and their expanded views show the working directory, and older
  records show it as `unknown (not recorded)`.

- `--cwd <dir>` on `/delegate` and `cwd` on the `delegate` tool run a
  delegate in an existing directory: relative to the parent's, `~`/`~/`
  expanded, symlinks resolved, refused before anything starts when it is
  missing, a file or cannot be entered. The directory's branch, index and
  files are never touched or cleaned up. Placeholder values (`null`, `""`,
  `"null"`, `"none"`, `"false"`, `"undefined"`) mean the parent's directory;
  other non-string values are refused. The delegate's prompt names the
  selected directory, and the start message names it when it differs.
- Project trust for a `--cwd` directory is decided in the parent: the parent's
  current trust inside its own repository (by Git common directory), else the
  saved decision for a linked worktree's main repository or for the directory,
  else `--no-approve` when it has no protected resources, else a parent
  dialog with Pi's five choices. Without a UI, after a cancel or an abort, or
  when the trust store cannot be read or written, nothing starts. Dialogs are
  asked one at a time.
- Each new delegation records a `workspace` (mode, cwd and Git checkout at
  launch: identity, branch or detached, launch commit, or non-Git, or unknown
  with a reason). The `delegate` tool's structured result, `delegation_status`,
  result and closed-without-a-result messages and their expanded views carry
  it; result and closed text gain a `Workspace:` line, and status text a
  `workspace:` line. The pinned record, result-text and completion tests
  change with it.

- Results and `delegation_status` report a snapshot of the delegation's
  checkout (`workspaceSnapshot`): branch or detached HEAD, head, launch
  commit, commits since launch, committed paths since launch, and staged,
  unstaged, untracked and conflicted paths, or non-Git, or unknown with a
  reason. A result keeps the snapshot taken when its reply arrived; status
  takes a fresh one each call. Lists are capped at 100 paths and 16 KiB with
  totals; Git gets 2 s per command, 5 s and 4 MiB per checkout, runs without
  optional index writes, and is asked only about the recorded checkout. A
  snapshot is an observation of the Git state at the recorded location, not
  proof of the same repository on disk, attribution or merge advice. Result text
  gains `Checkout when the result arrived:` lines and status text
  `checkout now:` lines; the pinned result entry, details and result-text
  tests change with it.

### Changed

- `/delegate` flag values may be double-quoted, with `\"` and `\\` escapes,
  so a path with spaces works; the task after the flags is kept byte for
  byte. A missing closing quote is refused before anything starts.
- Every delegate is launched with an explicit `--approve` or `--no-approve`
  from the parent's current project trust, so a global
  `defaultProjectTrust` cannot trust a project the parent does not.
- Every delegate is launched with `--session-dir` set to the parent's absolute
  session-storage directory. Session lookups for running, closed and late
  results use the directory recorded at launch, so they survive a parent that
  resumes with another storage directory, and a found session path is kept
  in the closed-without-a-result record. A parent whose session directory is
  not absolute refuses to launch before sending the task. The launch argv and
  record tests change with it.

## [0.9.5] - 2026-10-23

### Changed

- A delegation is drawn as one tool call that changes state, in the style of
  pi-interactive-subagents, replacing the 0.9.2 to 0.9.4 look: the `delegate`
  row shows `○` with the agent, label and task while the call runs, and one
  header, `● <name> (<model>) — started`, once the delegate starts; the result arrives as a
  finished tool row on Pi's tool success or error background, `✓ <name> (<model>) — done` or `✗` with the status,
  with a 5-line preview. The renderer tests change with it.

## [0.9.4] - 2026-10-23

### Changed

- The `delegate` tool's row is drawn in the same style as the result message:
  a call line naming the agent and label, then a ◐ header with the delegate's
  name and model, a task preview and any skipped fallback models; expanded,
  the whole task and the delegation id, window, thinking and auto-exit. The
  text the model reads is unchanged.

## [0.9.3] - 2026-10-23

### Changed

- A collapsed delegate result previews its first 3 non-blank lines, in a
  brighter color, with heading marks, backticks and bold stripped. Expanded,
  the result comes right after the task under a `Result` label, and the ids
  and files move to the end with the home directory shown as `~`. The
  renderer tests change with it.

## [0.9.2] - 2026-10-22

### Changed

- A delegate's footer shows its agent name in the theme's accent color.
- Delegate results and closed-without-a-result messages are drawn with a
  header (status icon, delegate name, model) and, collapsed, the first 3
  lines of the result; expanded, the ids and files, the quoted task and the
  result as Markdown. The text the parent model reads is unchanged apart from
  the model. Messages from before this change show as plain text. The
  renderer tests change with it.

### Fixed

- A delegate that finished on a different model than it launched on (a
  fallback, or `/model` in its window) is now shown as `launched → finished`
  in the result, the closed-without-a-result message and `delegation_status`,
  read from the delegate's session file. It used to name the launch model.

## [0.9.1] - 2026-10-22

### Changed

- A delegate's footer names its agent, as in `👦 worker delegate · auto-exit on`.
  The launch passes the agent name to the delegate as `PI_DELEGATE_AGENT`.

## [0.9.0] - 2026-10-21

### Breaking

- Agent definitions now live under `<agent dir>/squire/agents/<name>/AGENT.md`,
  and only there. The old `<agent dir>/agents/<name>/AGENT.md` location is no
  longer read, with no fallback or dual discovery, so an agent left there is
  neither listed nor launched.
- Pi 1.3.0 or later is now required. The raised floor supports structured
  per-run system-prompt sections and `before_agent_start` preparation for runs
  started by an idle custom-message result, so parent guidance and roster
  metadata are current before each new run.

### Added

- Optional parent delegation guidance: Markdown in
  `<agent dir>/squire/delegation_prompt.md` is inserted unchanged into the
  `squire_parent_delegation` system-prompt section before each new run, only
  while the `delegate` tool is active and not hidden. Missing, empty or deleted
  files add no guidance; a read failure warns with the path, removes stale
  guidance for that run, and leaves delegation working. The package ships no
  default delegation or approval policy.
- The `delegate` tool description now refreshes from the current roster before
  each new run, including a run woken by an idle delegate result. A changed
  agent description, addition or removal shows up in the run being prepared;
  unchanged metadata is not re-registered.

### Changed

- The `delegate` tool now says to keep working or end the turn rather than poll
  or send a blocking mail request merely to wait for a result, while a
  substantive follow-up remains supported.

## [0.8.1] - 2026-10-20

### Fixed

- A 429 whose text says the endpoint is unavailable, such as OpenCode Go's
  `429: Endpoint is unavailable`, no longer marks the provider as
  usage-limited. It is an outage, not a used-up quota, so `/delegate` keeps
  launching on the provider instead of refusing it for five minutes or more.
  Pi has already retried the request by then. A running delegate that hits
  it moves to its next fallback model and carries on, as it does on a usage
  limit.

## [0.8.0] - 2026-10-20

### Added

- A delegate's footer shows that it is a delegate and whether auto-exit is
  on: `👦 delegate · auto-exit on`, or
  `👦 delegate · auto-exit off`. It follows the
  setting as typing turns it off and `/auto-exit` turns it back on.

### Changed

- The parent's footer reads `👨 N delegates running` instead of
  `⇄ N running`. Each side picks its icon at random per session: 👨 or 👩
  for the parent, 👦 or 👧 for a delegate. The footer tests in
  `test/delegate.test.ts` change to match.

## [0.7.0] - 2026-10-19

### Added

- `delegate`, `delegation_status` and `delegation_close` declare an
  `outputSchema` and return matching `structuredContent`, so a codemode
  script gets objects instead of text. `delegation_status` gives each
  delegation its derived `state` (`running`, `done`, `gone`, `closed`,
  `window-closed` or `unknown`), also added to its details.
  `delegation_close` returns one shape on every path:
  `{ id, windowId, windowName, closed, alreadyClosed, killed }`; its details
  gain the fields each path lacked. The model-facing text is unchanged.
- The three tools declare MCP-style `annotations`: `delegation_status` is
  read-only and idempotent; `delegation_close` is destructive and idempotent;
  `delegate` is neither, and is the only one that reaches an open world,
  since the delegate it starts calls a remote model and runs tools
  unattended.

## [0.6.0] - 2026-10-15

### Added

- Every delegate now starts with `PI_UNATTENDED=1` in its environment, a
  general signal that no human is watching the session. Delegates run as a
  full TUI, so extensions that open a dialog, such as a handoff gate or an
  approval prompt, waited on nobody and stalled the delegate; they can read
  this variable to skip the dialog instead. The test that pins the child's
  exact environment now includes it.

## [0.5.1] - 2026-10-14

### Changed

- The `delegate` tool's description now tells the parent to keep working or
  end its turn while a delegate runs, since the result starts its next turn
  on its own; the launch message says the same in place of pointing at
  `delegation_status`. GPT parents asked their own delegates for the result
  with `session_mail_ask`, so each report arrived twice.
- The `delegation_status` description now says to call it to check on a
  delegation that seems stuck or to find its files, not to wait for a result,
  which arrives as a message on its own.

## [0.5.0] - 2026-10-13

### Changed

- A delegate is now told to put its findings in its final message and to
  message the parent before then only with a question it cannot continue
  without. Delegates mailed progress and findings that the result then
  repeated, so the parent read the same report twice.
- A delegate's result now reaches a busy parent as a steer, after its current
  tool calls and before its next model call, instead of as a follow-up once
  its run ends. Queued until then, the result arrived after the parent had
  read the envelope itself and answered, and cost a redundant turn.
  `delegation_status` now says a done result arrives as a message on its own.
  `test/delegate.test.ts` pins `steer` in place of `followUp`.

## [0.4.0] - 2026-10-13

### Added

- A delegate whose run ends on a usage limit now switches to the agent's next
  fallback that has credentials and is not marked, and continues the task in
  the same session instead of failing. The parent passes the candidates after
  the launched model as `PI_DELEGATE_FALLBACK`; an explicit `model` passes
  none. A `done` result from such a delegate carries the `Usage limit:` line,
  saying it finished on a fallback.

### Changed

- A delegate message in the chat now shows collapsed, as its first two
  lines, and expands with the tool-output toggle (Ctrl+O), in step with tool
  output. The model still gets the whole message.
- With auto-exit on, a delegate whose run fails on any provider error now
  closes its window, as after a normal completion; before, only a usage-limit
  failure did. The parent still gets the `failed` reply and the session file
  stays. Only a run the user stopped keeps the window open.
  `test/auto-exit.test.ts` and `test/harness.test.ts` change with it.
- Refusing an explicit `model` that is usage-limited now names the agent's
  models that are still open, so the caller can omit `model` and let the
  fallbacks apply.

### Fixed

- ChatGPT's "The ChatGPT user has reached their Subscription Sharing usage
  limit" error now counts as a usage limit, so it records a mark and later
  launches skip the provider. Before, it recorded nothing.

## [0.3.2] - 2026-10-09

### Added

- Agent frontmatter `extensions` lists extension paths loaded only by that
  agent's delegate, each passed to its Pi as `-e` on top of its normal
  extensions. `~` expands and relative paths resolve against the `AGENT.md`'s
  directory; a path that does not exist leaves the agent out with a warning.
- Agent frontmatter `tools` lists the delegate's visible tools, passed as
  `--tools`. Without discovery tools such as `codemode` or `tool_search`, only
  listed tools are visible; Pi can keep unlisted MCP tools registered unless
  the list includes an `mcp__` entry, and discovery tools can expose them.
  Names are not checked against the parent's tools, and `exclude-tools` still
  applies alongside.

### Fixed

- The `delegate` tool treats `null` or the string `"null"` in `model`,
  `thinking` or `label` as unset, so the agent's defaults apply. Before, a
  `null` model crashed the call and `"null"` was refused as not provider/id.

## [0.3.1] - 2026-10-03

### Changed

- With auto-exit on, a delegate whose run ends on a usage-limit error now
  closes its window, as after a normal completion. The parent still gets the
  `failed` reply and the session file stays. Other failures still leave the
  window open. `test/harness.test.ts` now fails its run with a `400` instead
  of a `429`, since a `429` is a usage limit and now exits.

## [0.3.0] - 2026-10-03

### Added

- A delegate whose run ends on a usage-limit error (a quota message, or a
  `429` that survived Pi's retries) records a mark in
  `pi-squire-limits.json` in Pi's agent directory. Every Pi session then
  refuses to launch a delegate on a marked model until the mark clears.
- A usage-limit mark clears at the reset time in the failed response's headers
  (`retry-after`, `anthropic-ratelimit-*-reset`, `x-ratelimit-reset-*`) when
  Pi reports them, ahead of the time in the error text.
- An agent's `fallback:` frontmatter (comma-separated or a YAML list of
  `provider/id`) names models to launch on, in order, when its `model` is
  usage-limited or unusable. The tool result and the command notice name the
  substitute and the skipped model; the call is refused only when every
  candidate is skipped. An explicit `model` is never substituted.
- A `failed` result from a delegate that recorded a usage-limit mark gets a
  `Usage limit:` line after `Status:`, naming the scope and clear time.
  `delegation_status` ends with a `Usage-limit marks:` block of the active
  marks, and its details gain `marks`.
- `/delegate-clear <all|provider|provider/model>` removes usage-limit marks and
  their repeat-hit history. An argument matching no active mark changes
  nothing and lists the active marks. No tool can clear marks.
- Before a launch on a paid `opencode-go` model, pi-squire reads the OpenCode
  Go quota (cached for 60 seconds). A window at 100% or `rate-limited` skips
  the model and records a `proactive` mark that clears at the window's reset
  time. A failed reading never blocks a launch: the result and notice say
  "Could not read opencode-go quota: …; launched without a proactive check.",
  and `delegation_status` shows the error in `readingErrors` until a later
  reading succeeds. `/delegate-clear` also drops the cached reading. A proactive
  mark that cannot be written does not stop the launch.
- Before a launch, pi-squire reads Claude Code's usage cache for an
  `anthropic` candidate on a Claude subscription login and skips it when its
  5-hour or 7-day window is at 100%, or its model-scoped week is and names that
  model. A stale cache is refreshed in the background with
  `claude -p /usage`, at most every 5 minutes, without delaying the launch.
- A usage-limit mark clears early when a launch considers the marked
  `opencode-go` or OAuth `anthropic` candidate and a re-check (at most every
  10 minutes per provider) shows every window under 100% and a window cycle
  that began after the mark was recorded. Headroom alone never clears a mark,
  and a model-scoped mark on `opencode-go` never clears early.
- `delegation_status` shows how long ago a running delegate last wrote its
  session file, at the end of its `state:` line (`last active 12 min ago`),
  and adds the same moment to its details as `lastActiveAt`. A long gap may
  mean the delegate is stuck but does not prove it.

### Fixed

- A tmux call that hangs now fails after 10 seconds with
  `tmux <subcommand> timed out after 10 s`, instead of hanging `delegate`,
  `delegation_status`, `delegation_close` and the background poll.

## [0.2.2] - 2026-10-02

### Fixed

- The README links `CONTRIBUTING.md` on GitHub, since it is not in the npm
  package and its relative link 404s on pi.dev.

## [0.2.1] - 2026-10-02

### Fixed

- A delegate's task now arrives as a user prompt labelled `[delegate]` instead
  of a `[mailbox]` message. Pi 1.0.0 started the injected message's turn
  without the system prompt, so a fresh delegate saw no context files, skills
  or role paragraph until after its first tool call, and could reject them as
  an injection (earendil-works/pi#5581).

## [0.2.0] - 2026-10-02

### Breaking

- A model without configured credentials is refused, by `/delegate` and the
  `delegate` tool alike, instead of failing in the delegate's window.
- A reply counts as a delegation's result only when it comes from the delegate
  (`envelope.from` equals the delegation's id); a reply to its request from any
  other sender is left to the provider as ordinary mail.
- Providers must set `envelope.from` to the sender's address.
- The `reply()` fixture in `test/poll.test.ts` now sends the delegation id as
  `from` instead of `"d"`, to match.

### Changed

- The sources moved to `src/`, so load the package directory (`pi -e .`), not
  `index.ts`. Installs through npm or git are unaffected.
- Each check (a poll tick, a `delegation_status` call, a `delegation_close`
  call) asks tmux once, however many delegations run, instead of once per
  delegation.
- The appended system prompt reaches the delegate as a path to a private file
  under the system temporary folder, so its text stays off the command line
  and out of `ps`. A `session:launch` listener now sees that path where the
  prompt text was. The argv tests in `test/delegate.test.ts` read the prompt
  from the file instead of from argv, a deliberate behaviour change.

### Fixed

- `delegation_status` details name a labelled delegation's session
  (`scout-roster`), as its text does, instead of `<agent>-<first 8 of the id>`.
- A recycled tmux window id is no longer mistaken for a delegate's window, nor
  killed: a window counts as the delegate's only when its id and its name both
  match.
- A delegate whose program exited in a window kept open (`remain-on-exit`)
  reads as gone instead of running.

### Added

- `session:launch` payloads carry the agent's name as `agent`.
- The README's Install section names its requirements: tmux 3.0 or later, Pi
  0.80.5 or later, the first installable release with `agent_settled` (tested
  with Pi 1.0.0), macOS and Linux, and
  `pi install npm:pi-session-mail` as an example `message:*` provider.
- A README "Compatibility" section names the contracts other extensions rely
  on, the below-1.0 rule that breaking one bumps the minor version, and what a
  `message:*` provider must do.

## [0.1.0] - 2026-10-02

The first public release. Before this repository the package lived in its
author's dotfiles; the changes below are against that copy.

### Added

- Published to npm as `pi-squire`.
- MIT license and package metadata, including `engines` (Node 22.19 or later).
- CI on Node 22.19 and 24: lint, typecheck, tests, and a check of the
  published file list.

### Fixed

- The published file list includes `child.ts`, which `index.ts` imports.

[Unreleased]: https://github.com/gvanderclay/pi-squire/compare/v0.42.0...HEAD
[0.42.0]: https://github.com/gvanderclay/pi-squire/compare/v0.41.1...v0.42.0
[0.41.1]: https://github.com/gvanderclay/pi-squire/compare/v0.41.0...v0.41.1
[0.41.0]: https://github.com/gvanderclay/pi-squire/compare/v0.40.2...v0.41.0
[0.40.2]: https://github.com/gvanderclay/pi-squire/compare/v0.40.1...v0.40.2
[0.40.1]: https://github.com/gvanderclay/pi-squire/compare/v0.40.0...v0.40.1
[0.40.0]: https://github.com/gvanderclay/pi-squire/compare/v0.39.0...v0.40.0
[0.39.0]: https://github.com/gvanderclay/pi-squire/compare/v0.38.0...v0.39.0
[0.38.0]: https://github.com/gvanderclay/pi-squire/compare/v0.37.0...v0.38.0
[0.37.0]: https://github.com/gvanderclay/pi-squire/compare/v0.36.1...v0.37.0
[0.36.1]: https://github.com/gvanderclay/pi-squire/compare/v0.36.0...v0.36.1
[0.36.0]: https://github.com/gvanderclay/pi-squire/compare/v0.35.0...v0.36.0
[0.35.0]: https://github.com/gvanderclay/pi-squire/compare/v0.34.0...v0.35.0
[0.34.0]: https://github.com/gvanderclay/pi-squire/compare/v0.33.1...v0.34.0
[0.33.1]: https://github.com/gvanderclay/pi-squire/compare/v0.33.0...v0.33.1
[0.33.0]: https://github.com/gvanderclay/pi-squire/compare/v0.32.0...v0.33.0
[0.32.0]: https://github.com/gvanderclay/pi-squire/compare/v0.31.0...v0.32.0
[0.31.0]: https://github.com/gvanderclay/pi-squire/compare/v0.30.0...v0.31.0
[0.30.0]: https://github.com/gvanderclay/pi-squire/compare/v0.29.0...v0.30.0
[0.29.0]: https://github.com/gvanderclay/pi-squire/compare/v0.28.0...v0.29.0
[0.28.0]: https://github.com/gvanderclay/pi-squire/compare/v0.27.0...v0.28.0
[0.27.0]: https://github.com/gvanderclay/pi-squire/compare/v0.26.0...v0.27.0
[0.26.0]: https://github.com/gvanderclay/pi-squire/compare/v0.25.0...v0.26.0
[0.25.0]: https://github.com/gvanderclay/pi-squire/compare/v0.24.0...v0.25.0
[0.24.0]: https://github.com/gvanderclay/pi-squire/compare/v0.23.0...v0.24.0
[0.23.0]: https://github.com/gvanderclay/pi-squire/compare/v0.22.1...v0.23.0
[0.22.1]: https://github.com/gvanderclay/pi-squire/compare/v0.22.0...v0.22.1
[0.22.0]: https://github.com/gvanderclay/pi-squire/compare/v0.21.0...v0.22.0
[0.21.0]: https://github.com/gvanderclay/pi-squire/compare/v0.20.2...v0.21.0
[0.20.2]: https://github.com/gvanderclay/pi-squire/compare/v0.20.1...v0.20.2
[0.20.1]: https://github.com/gvanderclay/pi-squire/compare/v0.20.0...v0.20.1
[0.20.0]: https://github.com/gvanderclay/pi-squire/compare/v0.19.1...v0.20.0
[0.19.1]: https://github.com/gvanderclay/pi-squire/compare/v0.19.0...v0.19.1
[0.19.0]: https://github.com/gvanderclay/pi-squire/compare/v0.18.4...v0.19.0
[0.18.4]: https://github.com/gvanderclay/pi-squire/compare/v0.18.3...v0.18.4
[0.18.3]: https://github.com/gvanderclay/pi-squire/compare/v0.18.2...v0.18.3
[0.18.2]: https://github.com/gvanderclay/pi-squire/compare/v0.18.1...v0.18.2
[0.18.1]: https://github.com/gvanderclay/pi-squire/compare/v0.18.0...v0.18.1
[0.18.0]: https://github.com/gvanderclay/pi-squire/compare/v0.17.0...v0.18.0
[0.17.0]: https://github.com/gvanderclay/pi-squire/compare/v0.16.0...v0.17.0
[0.16.0]: https://github.com/gvanderclay/pi-squire/compare/v0.15.0...v0.16.0
[0.15.0]: https://github.com/gvanderclay/pi-squire/compare/v0.14.0...v0.15.0
[0.14.0]: https://github.com/gvanderclay/pi-squire/compare/v0.13.1...v0.14.0
[0.13.1]: https://github.com/gvanderclay/pi-squire/compare/v0.13.0...v0.13.1
[0.13.0]: https://github.com/gvanderclay/pi-squire/compare/v0.12.0...v0.13.0
[0.12.0]: https://github.com/gvanderclay/pi-squire/compare/v0.11.0...v0.12.0
[0.11.0]: https://github.com/gvanderclay/pi-squire/compare/v0.10.0...v0.11.0
[0.10.0]: https://github.com/gvanderclay/pi-squire/compare/v0.9.5...v0.10.0
[0.9.5]: https://github.com/gvanderclay/pi-squire/compare/v0.9.4...v0.9.5
[0.9.4]: https://github.com/gvanderclay/pi-squire/compare/v0.9.3...v0.9.4
[0.9.3]: https://github.com/gvanderclay/pi-squire/compare/v0.9.2...v0.9.3
[0.9.2]: https://github.com/gvanderclay/pi-squire/compare/v0.9.1...v0.9.2
[0.9.1]: https://github.com/gvanderclay/pi-squire/compare/v0.9.0...v0.9.1
[0.9.0]: https://github.com/gvanderclay/pi-squire/compare/v0.8.1...v0.9.0
[0.8.1]: https://github.com/gvanderclay/pi-squire/compare/v0.8.0...v0.8.1
[0.8.0]: https://github.com/gvanderclay/pi-squire/compare/v0.7.0...v0.8.0
[0.7.0]: https://github.com/gvanderclay/pi-squire/compare/v0.6.0...v0.7.0
[0.6.0]: https://github.com/gvanderclay/pi-squire/compare/v0.5.1...v0.6.0
[0.5.1]: https://github.com/gvanderclay/pi-squire/compare/v0.5.0...v0.5.1
[0.5.0]: https://github.com/gvanderclay/pi-squire/compare/v0.4.0...v0.5.0
[0.4.0]: https://github.com/gvanderclay/pi-squire/compare/v0.3.2...v0.4.0
[0.3.2]: https://github.com/gvanderclay/pi-squire/compare/v0.3.1...v0.3.2
[0.3.1]: https://github.com/gvanderclay/pi-squire/compare/v0.3.0...v0.3.1
[0.3.0]: https://github.com/gvanderclay/pi-squire/compare/v0.2.2...v0.3.0
[0.2.2]: https://github.com/gvanderclay/pi-squire/compare/v0.2.1...v0.2.2
[0.2.1]: https://github.com/gvanderclay/pi-squire/compare/v0.2.0...v0.2.1
[0.2.0]: https://github.com/gvanderclay/pi-squire/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/gvanderclay/pi-squire/releases/tag/v0.1.0
