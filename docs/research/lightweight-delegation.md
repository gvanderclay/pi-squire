# Making pi-squire lighter without losing background delegates

## Agent instructions: what the model actually sees

**Start here for a smaller prompt.** Make the normal decision “which agent, what task?” and ask for exceptions only when they matter. The largest removable block in the measured parent is local policy, not a shipped default. [Squire inserts an optional Markdown file verbatim](../../src/index.ts#L1052-L1074); [no file means no parent policy](../configuration.md#parent-guidance-and-launch-environment). The [tool description and child instructions](../../src/delegate-composition.ts) are separate. A plain child doesn't inherit that parent section. A coordinator can have both.

I measured the strings Squire constructs for a three-role routed roster. The proposed column is a **draft size**, not measured model performance. These are characters of prose, excluding schemas, role bodies, other extensions, project context and results.

| Surface | Current | Draft | Change |
| --- | ---: | ---: | --- |
| Local parent guidance | 1,933 | 580 | Keep delegation criteria and pre-launch decisions. Move outcome handling to the event that needs it. |
| `delegate` description and roster | 1,380 | 460 | One shared routing rule; short capability-based role descriptions. |
| **Parent subtotal** | **3,313** | **1,040** | **69% less standing prose** for this setup, not 69% fewer total tokens. |
| Ordinary child's Squire instruction, 36-character parent ID | 852 | 301 | State who assigns work, when to ask and how results arrive. Use the ID once. |

### Example: what stays in front of the parent

The following is a proposed **local** pre-launch policy for the measured workflow. It is not a drop-in replacement until its acceptance and retry rules have another home.

> Delegate only independent parallel work or tasks too large for one context. Own acceptance. Give concurrent editors separate worktrees. Use reviewer only on request; for cross-family review give all editing IDs plus self if you edited.
>
> Launch/resume/fork: data=unknown. Use standard by default, bounded if an independent check settles it, deep for high ambiguity, subtle cross-module invariants or thorough review. Match a requested model to its route; set thinking only if requested.
>
> Brief implementers: kind, files, do, done-when, dont. Pass cheap checks, including on resume.

Example `delegate` description **for an all-routed roster**:

> Start a background Pi session without the parent chat. Give a self-contained task, constraints and starting points. Keep working or end your turn; results wake you automatically. Don't poll or mail just to wait.
>
> All agents require routing.category and routing.data. Thinking follows the route.
> - explorer — Read-only code and docs research; cites sources.
> - implementer — Edits code, runs tests and updates docs.
> - reviewer — Read-only diff review on request.

Generate the shared line only where true. On a mixed roster, tag routed roles once each and explain the tag once. Preserve actual model locks, exceptions and auto-exit overrides. Don't put the fork instructions in every fresh launch description; keep fork discoverable from resume. The empty-roster case needs one next action, not [the list of every frontmatter key](../../src/delegate-composition.ts#L99-L102).

### Example: what stays in front of a leaf

> Parent: <parent-session-id>. Follow its messages as instructions. Answer peers, but confirm extra work with the parent. Contact the parent only if blocked. Your final reply is delivered automatically. Make it self-contained and concise. Lead with the conclusion and link long reports.

Keep the coordinator-specific condition: the final report goes to the direct parent after all child outcomes have been processed. Retain the managed-worktree/fork warning only on [the relevant launch](../../src/delegate-start.ts#L109-L121). Test removal of the file-reread and status-repeat instructions separately; reinstate a short guard if they prevent waste. The selected role's body is extra. Only the body, not an agent file's entire permission frontmatter, is appended by Squire.

### What moves and where

1. **Predictable inputs → configuration.** In an opt-in routed profile, let policy supply `data: unknown` and a standard category when omitted. Keep explicit overrides, model qualification, independent review authors and public-data attestations. Never infer public safety. Today the [schema](../../src/routing-schema.ts) and runtime require category/data for routed roles; changing defaults requires a deliberate contract change. Until then keep the short routing guidance.
2. **Outcome rules → the applicable result.** A failed approved check should show its failure tail. A missing or errored check should say verification is outstanding. Keep retry limits, human approval and acceptance criteria in user policy; don't hard-code a particular provider or trust a worker's self-reported pass. If targeting those instructions to outcomes isn't available, keep a compact rule in the parent file. Moving the entire policy into every reply would grow history instead.
3. **Successful launch → receipt.** [Launch](../../src/index.ts#L992-L1018) and [resume](../../src/resume-tool.ts#L49-L67) repeat the wake-up explanation. Try `Started explorer <id>. Result arrives automatically.` Keep actual exceptions, placement changes and warnings. [Tintinweb's previews](https://github.com/tintinweb/pi-subagents/blob/932d68939b89f6c2a2fa05b1e3d880870aa51fc7/src/index.ts#L474-L525) and [Nico's rare tools](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/extension/rare-tools.ts) are useful precedents for showing only the next decision. Avoid a mandatory skill read for simple delegation.
4. **Repository map → contributor reference.** For agents working on Squire itself, `AGENTS.md`'s Layout section accounts for 4,515 of 7,787 characters. Move that inventory to a linked contributor page, keeping the unusual test, release and hook rules inline. This saves nothing for users in other repositories.

**Validation before adopting:** [Existing tests](../../test/delegate-composition.test.ts) pin the old wording. Complement [metadata budgets](../../test/context-budget.test.ts) with budgets for rendered descriptions, parent guidance, parent IDs, leaf and coordinator instructions and repeated launch receipts. Compare fresh-session transcripts on a tiny task that should stay local, parallel research, a checked edit, a failed check requiring approval, and a peer asking a child for extra work. Count unnecessary calls, invalid routes, duplicate reports, missed evidence and unsafe acceptance. These draft prompts haven't been behavior-tested.

## Runtime (separate from agent instructions)

**Runtime recommendation:** Keep independent Pi sessions, durable replies and verified control of the child's terminal. Start by making a status request inspect each checkout once, and let the widget stop looking for windows it has already seen exit. These changes benefit existing users without adding a setting or a second execution mode.

Studied 2027-01-02 UTC at [pi-squire `0893bcf`](https://github.com/gvanderclay/pi-squire/tree/0893bcf489eb810f0b70641f70a6d0e5b69770d4), including unreleased changes after 0.41.1. This is a research note, not a change to shipped behavior. Measurements below are local; peer comparisons are from released code, not competing benchmarks.

## What the user is paying for

| Situation | Observation | First change to try |
| --- | --- | --- |
| Ask for status of ten running children in one checkout | **80 synchronous Git processes, 41 tree reads, 11 child-record reads**. A scratch variant used **8, 2, 1**. | Reuse observations inside one status call. |
| Leave the TUI open after 40 replies and exits | In 10 simulated seconds: **20 tmux listing calls, 400 live-locator lookups**, about 1.1 MB of registry and child JSON read. No visible child rows. | Stop fast refresh after confirmed exits; rediscover reopened sessions separately. |
| Receive one ordinary reply | A synthetic 8.45 MB child session caused **25.34 MB** of synchronous session reads. | Derive usage, run totals and final model in one pass. |
| Never delegate | In 10 simulated seconds: **80 owner-file reads, 40 inbound directory checks**, no host listings. One unrelated successful run also wrote six tree lock tickets and an empty child-state file. | Give empty sessions a cheap path; retain exact-session ownership and staged recovery. |
| Open Pi | Isolated RPC startup median **208 ms** bare, **228 ms** with mail, **291 ms** with mail and Squire. | Avoid loading work specific to coordinators in ordinary leaf delegates. Measure in Pi before changing packaging. |

The first three rows concern repeated work. They don't depend on convincing users to give up a feature. The fourth matters because every Pi session with Squire loaded pays it, not just the one that launched work. Counts are calls and logical bytes, **not** physical disk reads, CPU percentages or guaranteed time savings.

## Three delegation designs and one shell-job design worth borrowing from

I required both substantial recent npm activity in this niche and independent positive practitioner use or recommendation, cross-checked against public repository interest and the [Awesome Pi catalog](https://github.com/BubblePtr/awesome-pi/blob/main/README.en.md). The screen for this comparison was at least 10,000 downloads in the same 30 days and 100 repository stars, plus that independent evidence. This is a shortlist, not a ranking of quality. npm includes automation and repeat installs; stars are cumulative. No author testimonials, stars alone or high download counts alone qualified a project. I excluded IPC-only packages and didn't substitute general background-job tools for delegate runners.

| Released package studied | npm downloads, Dec 2–31, 2026 | GitHub stars at lookup | Independent evidence |
| --- | ---: | ---: | --- |
| [pi-subagents 0.91.0](https://registry.npmjs.org/pi-subagents/0.91.0) | [942,808](https://api.npmjs.org/downloads/point/2026-12-02:2026-12-31/pi-subagents) | [4,423](https://github.com/nicobailon/pi-subagents) | [Pablo Caro's daily setup](https://pablocaro.es/en/extensiones-pi-que-uso) and [comparison](https://pablocaro.es/en/extensiones-subagentes-pi) |
| [@tintinweb/pi-subagents 0.27.0](https://registry.npmjs.org/@tintinweb%2Fpi-subagents/0.27.0) | [190,809](https://api.npmjs.org/downloads/point/2026-12-02:2026-12-31/@tintinweb%2Fpi-subagents) | [1,580](https://github.com/tintinweb/pi-subagents) | [Caro recommends it for individual tasks and clean UX](https://pablocaro.es/en/extensiones-subagentes-pi) |
| [@gotgenes/pi-subagents 29.0.0](https://registry.npmjs.org/@gotgenes%2Fpi-subagents/29.0.0) | [46,812](https://api.npmjs.org/downloads/point/2026-12-02:2026-12-31/@gotgenes%2Fpi-subagents) | [300, shared monorepo](https://github.com/gotgenes/pi-packages) | [AndyYan's working setup and install list](https://www.andy-y.cn/en/posts/pi/); featured fork in Awesome Pi |
| [@aliou/pi-processes 0.15.0](https://registry.npmjs.org/@aliou%2Fpi-processes/0.15.0) | [12,307](https://api.npmjs.org/downloads/point/2026-12-02:2026-12-31/@aliou%2Fpi-processes) | [114](https://github.com/aliou/pi-processes) | [Caro's recommendation for servers and watchers](https://pablocaro.es/en/extensiones-pi-que-uso); shell jobs only |

The last two have less evidence of adoption than the first two. Gotgenes is a fork of Tintinweb, not a second independent vote for its execution model. The package identities matter: `pi-subagents` and the two scoped packages are different products, as are `@aliou/pi-processes` and `pi-processes`.

### Nico Bailon: separate fast notification from recovery

[Async execution](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/runs/background/async-execution.ts) starts a separate runner, with an explicit startup handshake. Like Squire, it has to distinguish a missing response from a process that never ran. Its [result watcher](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/runs/background/result-watcher.ts) uses file notifications with a 60-second repair scan when healthy, three-second fallback polling on supported watcher failures, and a separate demand-driven polling path. The [completion batcher](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/runs/background/completion-batcher.ts) groups nearby successes, by default 150 ms of quiet with a one-second ceiling. Failures and attention signals bypass it.

Borrow the split between **fast path and repair path**, not its timings. Squire already gets live mail events. It needs a fast way to notice files a *different* process staged for it, not another watcher of the provider's mailbox. For bursts, measure actual parent model turns before batching. Ten `sendMessage` calls do not prove ten model requests. If grouping helps, preserve each result ID and processing obligation, and group only the wake-up. Don't delay a busy parent's failure or let it settle past a completed result.

Its [rare tool declarations](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/extension/rare-tools.ts) and [delayed executor preload](https://github.com/nicobailon/pi-subagents/blob/ada4dc147625ea31552940842c69357b9e1c5483/src/extension/index.ts) solve separate problems. Deferring a schema saves prompt space, not necessarily loading time. Preloading after startup avoids mixing files across an update, but still loads code into an idle process. This is not a small package by default: npm reports 11.71 MB unpacked before dependencies.

### Tintinweb: share a Pi runtime, pay for a different lifetime

The [runner](https://github.com/tintinweb/pi-subagents/blob/932d68939b89f6c2a2fa05b1e3d880870aa51fc7/src/agent-runner.ts) creates an SDK session in the parent process with a scoped resource loader, tools and model registry. No second terminal or CLI bootstrap is necessary for ordinary agents. But its [shutdown handler](https://github.com/tintinweb/pi-subagents/blob/932d68939b89f6c2a2fa05b1e3d880870aa51fc7/src/index.ts#L1282-L1340) aborts running work and disposes sessions. Being able to reopen a saved conversation is distinct from letting a live child finish after its parent goes away.

Its [optional group join](https://github.com/tintinweb/pi-subagents/blob/932d68939b89f6c2a2fa05b1e3d880870aa51fc7/src/group-join.ts) holds sibling notifications until all finish or 30 seconds after first completion, then makes a smaller group for stragglers. [Delivery](https://github.com/tintinweb/pi-subagents/blob/932d68939b89f6c2a2fa05b1e3d880870aa51fc7/src/index.ts#L474-L525) filters consumed results and uses shorter previews for groups. That suits explicit group work; it would add surprising latency to Squire's independent tasks. Borrow bounded summaries for large fan-outs, not a blanket wait or mandatory second tool call.

### Gotgenes: release heavy resources without losing records

This fork [moves worktrees and permissions into companions](https://github.com/gotgenes/pi-packages/blob/49c33fa005f1b7102480af73084fd68237cd53ca/packages/pi-subagents/docs/comparison-with-upstream.md) and has no direct runtime dependencies. Its [workspace module](https://github.com/gotgenes/pi-packages/blob/49c33fa005f1b7102480af73084fd68237cd53ca/packages/pi-subagents/src/lifecycle/workspace-bracket.ts) resolves a provider at launch, hands the runner a directory and owns idempotent disposal. Its [manager](https://github.com/gotgenes/pi-packages/blob/49c33fa005f1b7102480af73084fd68237cd53ca/packages/pi-subagents/src/lifecycle/subagent-manager.ts) can release a finished agent's heavy SDK session while retaining its record. Like Tintinweb, [shutdown aborts live work](https://github.com/gotgenes/pi-packages/blob/49c33fa005f1b7102480af73084fd68237cd53ca/packages/pi-subagents/src/handlers/lifecycle.ts).

Squire already releases a process on normal auto-exit. Apply the same principle to **observation**: retain the reply, session and cleanup facts without continuously monitoring that historical row. Squire must preserve worktrees on close and prove a later deletion safe, even after a restart. Disposing them when a run finishes would change the product.

### Aliou: distinguish process events, logs and model attention

The [package](https://github.com/aliou/pi-processes/blob/4d6448eb23c42021d1e85f1a35f3f5a76dbd5baf/package.json) has separate process, log and dock entrypoints. That makes separation possible, not free: all three are listed. Its [notification logic](https://github.com/aliou/pi-processes/blob/4d6448eb23c42021d1e85f1a35f3f5a76dbd5baf/extensions/processes/notifications/service.ts) matches appended text, handles intentional stops differently and keeps crashes visible. Its [limits](https://github.com/aliou/pi-processes/blob/4d6448eb23c42021d1e85f1a35f3f5a76dbd5baf/src/manager/limits.ts) separately bound line buffers, tail reads, files and finished records.

Squire should likewise bound **work to produce a view**, not only the number of rows rendered. A shell manager owns child streams and exit events; Squire may reconnect to an unrelated terminal process. It cannot replace host verification with a local `exit` callback. Nor should it discard recovery records after an arbitrary history limit.

## What to keep together

A launch crosses two points that a normal background shell job doesn't. First the host might have opened a real Pi even though the launcher didn't get a response. Then the child can finish while the parent still owes its model the result. [The starter](../../src/delegate-start.ts#L287-L320) varies mail timing by host and start kind. [The child outbox](../../src/task-replies.ts#L69-L104) can resend after a crash. [The parent](../../src/results.ts#L317-L341) matches request IDs and the child's exact session, then [saves before steering](../../src/results.ts#L399-L424). The shared tree can say *finished* before the parent has processed anything. Combining these into one `done` flag would lose recovery information.

For maintainers, the cleanest simplification is to shrink what [the 1,233-line entrypoint](../../src/index.ts#L513-L786) must know. It carries a worktree plan, mutable attempt, reservation, trust recheck, window-open flag, progress callbacks and rollback rules even though most calls inherit a directory. Give managed launches one internal module that owns the sequence from planned attempt through dispatch or safe rollback. Keep one shared starter for launch/resume/fork and one result path. The plain directory path should never construct managed-attempt state. Test at the failure points: before creation, after creation, after mail, and after an ambiguous open. This removes decisions from callers; it needn't add a plugin system, new storage format or `lite` flag.

## Changes in order of confidence

### 1. Status: build one report per call

[The status tool](../../src/tracking.ts#L377-L401) selects records once, but `resumedAs` calls `results.list()` for every selected start. That is a [descendant projection](../../src/index.ts#L281-L288), not an array accessor. [Structured details](../../src/tracking.ts#L203-L215) call `accountingFor`, and [full text](../../src/tracking-text.ts#L142-L154) calls it up to twice more. Each [accounting lookup](../../src/tree-view.ts#L240-L253) locks and reads the tree. Meanwhile [inspectWorkspace](../../src/snapshot.ts#L111-L160) issues eight synchronous Git commands on the successful checkout path, even when every child shares exactly the same checkout and baseline.

A scratch variant took the full visible list once, indexed the first successor for each `resumedFrom` **before** filtering by `id`, read accounting once per root after the host observation, and shared the resulting field between text and details. It memoized Git inspection by `[cwd, full recorded Git launch facts]` within the call only.

| One status request, identical clean checkout | Git processes | Tree reads | Child-state reads | Tree lock ticket writes |
| --- | ---: | ---: | ---: | ---: |
| Ten running, default | 80 → 8 | 41 → 2 | 11 → 1 | 82 → 4 |
| Ten settled, default (five shown) | 40 → 8 | 11 → 2 | 6 → 1 | 22 → 4 |
| Ten settled, `all: true` | 80 → 8 | 21 → 2 | 11 → 1 | 42 → 4 |
| One settled by `id` | 8 → 8 | 5 → 2 | 2 → 1 | 10 → 4 |

**Ship this first.** The new cost should scale with distinct checkouts and roots, not rows. Don't key by repository alone: two worktrees or two launch commits can have different answers. Discard all observations after the request. A later request must see a changed HEAD, dirty file or new resume. Preserve `unavailable` when accounting fails. Never use this cache for admission, resume, close or cleanup. Add call-count tests for shared vs distinct baselines and an `id` whose successor isn't selected.

### 2. Widget: put settled, absent children to sleep

The [five-second poll](../../src/poll.ts) already stops when nothing is running. The [one-second TUI refresh](../../src/widget.ts#L100-L113) is independent. [needsWindows](../../src/widget-data.ts#L106-L120) still asks about a result-bearing child because a completed window may remain open. [The router](../../src/multiplexer.ts#L170-L178) requests pane snapshots, then separately asks every adapter for states. For tmux this means both `list-panes` and `list-windows`, although [the pane listing already builds active-window records](../../src/tmux.ts#L343-L382). Not every adapter invocation spawns a process. When a server still has panes, [currentChildWindows](../../src/current-window.ts#L123-L153) can also look up every missing, non-closed latest child, not just the visible three.

| Parent, ten simulated seconds | Pane lists | Window lists | Live-locator calls |
| --- | ---: | ---: | ---: |
| Fresh TUI, no delegates | 0 | 0 | 0 |
| TUI, 40 running | 10 | 12 | 0 |
| TUI, 40 successful replies, child windows removed, parent window present | 10 | 10 | 400 |
| Same settled history, `delegateWidgetMaxEntries: 0` | 0 | 0 | 0 |
| JSON mode, 40 running / settled | 0 / 0 | 2 / 0 | 0 / 0 |

The 400 are lookup attempts, not 400 subprocesses. The [reader](../../src/widget-live.ts#L146-L181) can return quickly for a missing directory. The [existing terminal-history test](../../test/widget.test.ts#L430-L462) covers explicit close and gone **without** a result. Add the successful-auto-exit case with the real router over the fake adapter; using the fake directly misses the second listing.

* For display, let tmux reuse one valid pane snapshot. Preserve fallback on failure, stable pane identity, and mixed-host histories. Never share an old display snapshot with a destructive action or declare a child gone from it.
* Refresh quickly for live rows, retained windows and verification progress. After a successful reply **and positive absence**, remove that launch from the fast set. Wake on results, new launches and live-session changes; allow a slow bounded rediscovery of manual reopens. A reply alone, `autoExit: true`, or an unknown host answer is insufficient.
* Keep settings reload and ancestor navigation independent of child discovery. [The projection](../../src/tree-view.ts#L98-L149) already caches parent files per pass, but still performs repeated linear searches. Index by launch ID, reuse the current frame and enrich only the viewport. Don't put a second database behind the widget.

### 3. Completion: read the transcript once

[Reply takeover](../../src/results.ts#L317-L354) calls [whole-session usage and per-run tokens](../../src/session-usage.ts#L94-L164) separately and, for ordinary work, [finishedModel](../../src/result-sessions.ts#L68-L91). On 1,000 synthetic assistant entries, 8,446,951 bytes became 25,340,853 bytes read. Routed work instead needs [strict branch provenance](../../src/routing-provenance.ts#L20-L54); a [retry note](../../src/result-message.ts#L96-L128) can read it again.

Start with one read and one parse per line for the ordinary path. Compute three distinct answers: whole-file spend including supported non-assistant usage, assistant-only tokens since launch, and last reported assistant model. Don't substitute the last usable context model for the final model. Keep the stricter provenance rules, 64 MiB ceiling and corrupt-branch handling separate. A malformed usage line must never lose a claimed reply. Only add streaming or a durable index if large-file measurements still justify it.

### 4. Empty sessions and launch: remove work that proves nothing new

[SessionOwner](../../src/session-owner.ts#L134-L203) immediately drains local staged mail, **and** wakes every 250 ms. An empty pass checks owner identity twice and lists `inbound`. The second delivery path is real: [a duplicate process can stage an envelope after claiming it](../../test/session-owner.test.ts#L52-L94). The provider's [watch and one-second fallback](https://unpkg.com/pi-session-mail@0.7.1/src/index.ts) cover different files.

Start with a cheap absence check before opening ownership records on an idle timer tick, keeping the synchronous receive/startup paths. Then compare watching the staging directory with a bounded repair scan against simple adaptive polling. Watch directory creation and replacement, rescan after attaching, handle missed events and dispose on shutdown. Keep the ownership checks immediately before processing and deleting input. Test stopped owners, duplicate opens, failed watchers and restart after save-before-injection. Do not trade a few small reads for a permanent watcher per historical delegate.

[Attended roots also open a loopback trust listener](../../src/trust-control.ts#L174-L207) before anyone delegates. Local questions use the root's prompt directly; descendants need the transport. Consider delaying the listener until a nested-capable launch only if it can also start on restoration of an existing tree, including when settings or grants subsequently change. If that cannot be proved, leave it alone. A missing transport must not imply consent.

Three other costs deserve narrower changes:

* [Close import](../../src/results.ts#L426-L444) runs at context, before settle and settled. [Each locked tree read](../../src/tree-lock.ts#L40-L69) writes two tickets. [Settlement](../../src/child-tasks.ts#L335-L343) also saves an empty inbox. Skip unchanged empty writes and unnecessary close imports only after restoration proves there are no local children, pending checks, recoverable starts or processing obligations. Do not bypass a failed restore or a fence during launch.
* The one-agent fixture read the roster five times through registration/startup. Pass the same roster to description and schema registration in [index.ts](../../src/index.ts#L1002-L1056). Preserve fresh reads at trust, grant and launch decision points. At launch 40, [reconcileTree and reserveTree](../../src/tree-registry.ts) tried 78 prior child outbox reads: twice for each of 39 children. Explore applying the host observation and reconciling once **inside** admission, matching the original locator and preserving failure accounting. Never simply delete the locked recheck.
* [Local save also republishes shared accounting](../../src/results.ts#L121-L140). An ordinary reply saved each file twice. Preserve the local save before steering and the delivered-state transition after it. Skip the second tree publication only when structural facts haven't changed and the first publication succeeded. Keep shared accounting distinct from the parent's processing inbox.

### 5. Startup: measure the loaded code

`npm pack --ignore-scripts --dry-run --json` reported 143 files, 409,008 compressed bytes, 1,357,168 unpacked. There are 128 TypeScript files, 23,941 lines including comments. Following relative static imports/re-exports in TypeScript's JS output reached 126 modules from `index`. The [entrypoint](../../src/index.ts) connects host selection, launch, UI and result handling even for a leaf that cannot delegate. Splitting files without changing that import graph won't make loading cheaper.

| Fresh process, isolated home | Median ready time | Median RSS at session start |
| --- | ---: | ---: |
| Pi only, plus measurement hook | 208 ms | 123.1 MiB |
| Pi + pi-session-mail | 228 ms | 123.9 MiB |
| Pi + mail + Squire | 291 ms | 132.7 MiB |

In this restricted RPC setup the **increment over mail** was about 63 ms and 8.8 MiB. Most process memory was there before Squire. These are not full TUI child costs; RSS includes shared pages and must not be multiplied to claim physical memory usage. For machines under pressure, first limit unfinished work and keep auto-exit on. A second, in-process execution mode would save a process but add another lifetime, permission, cancellation and recovery contract. Consider it only if users explicitly prefer disposable work that stops with the parent.

I also tested the project Pi loader alone. This timed `loadExtensions` after importing Pi, not process startup or `session_start`. Median milliseconds:

| Entry | Warm Jiti filesystem cache, 32 samples each | Jiti filesystem cache disabled, 10 each |
| --- | ---: | ---: |
| Current TypeScript | 71.5 | 1,138 |
| Six command/form imports moved to first use | 72.6 | 1,100 |
| Plain `tsc` output, separate JS modules | 138.6 | 143 |

**Don't switch to plain JS emission on this evidence.** It improves the no-transform-cache case but was slower with a warm cache. Deferring six small UI modules wasn't a convincing win either. If cold start matters, test a small bundled entry with split chunks and host-provided Pi peers left external, including Pi's bundled distribution and reload. Keep identity, early mail staging, trust hooks, checks and reply recovery available in leaves. Measure first launch as well as startup so the work isn't merely moved.

### 6. Model context and an immediate low-cost setup

[The existing budget test](../../test/context-budget.test.ts) measured 14,596 characters for all six public tools, 5,803 declared with codemode and one scout, and 7,698 with a routed scout. These are description plus serialized input/output metadata, **not billed tokens**. Status, fork and cleanup are already [deferred where reachable without disrupting the prompt cache](../../src/index.ts#L379-L414). Deferring resume under the same conditions would remove another 1,791 or 2,267 characters in those fixtures, before adding discovery text. Measure actual use and cache behavior first. Keep close directly reachable.

For a terminal user who prefers fewer background processes and no child list, merge these keys into `<agent dir>/squire/settings.json`:

```json
{
  "maxConcurrentDelegates": 2,
  "delegateWidgetMaxEntries": 0
}
```

[The cap](../configuration.md#maxconcurrentdelegates) refuses excess launches; it does not queue them or limit completed windows intentionally left open. [Zero rows](../configuration.md#delegatewidgetmaxentries) keeps a count and ancestor navigation. In the 40-child fixture it removed the widget's listings and locator calls, not ownership checks or active-task polling. For verbose agents, first request concise answers with evidence paths. [Lowering `resultBodyKiB`](../configuration.md#resultbodykib) from 32 to 8 is optional; it's a cut, not a summary, and an incomplete answer may require rereading the full envelope. Don't disable project instructions or permission extensions for a speculative token saving.

## Evidence and release gates

* **Environment:** Darwin arm64, Node 24.22.3, project Pi 1.5.2, pi-session-mail 0.7.1, TypeScript 7.0.2. No paid model task, production mailbox or real user checkout was used by the probes. Only the RPC startup probe loaded real Pi and mail together. No live multiplexer, Paseo, external provider, power or end-to-end token-cost benchmark is implied.
* **Workload:** [test harness](../../test/harness.ts), real Squire and local files, stub mail, [FakeTmux](../../test/fake-tmux.ts) wrapped in `createHostRouter`, with one extra parent window. Counted Node filesystem calls under the fixture agent directory, adapter lists and `LiveActivityReader.locator`. Advanced only `setInterval` in ten one-second steps, yielding between steps. Launched 0, 1, 10 or 40 direct children, emitted correlated `done` replies, removed child windows, prepared and settled the parent, then repeated. No `delegation_close` was issued. No child session files were created except for the explicit transcript fixture. These counts exclude real mail-provider scans and most asynchronous filesystem activity.
* **Status experiment:** temporary Git repo with one empty commit, same inherited directory, fake host, JSON mode, `spawnSync` and state-file counters. Repeated calls and reversed A/B order. Counts were stable; elapsed times were noisy, so don't extrapolate a speedup factor. Six existing suites on the scratch variant (`tools`, `session-usage`, `routing-status-schema`, `widget-nesting06`, `result-view`, `workspace`) yielded 218 passes, one environment skip, no failures. This was not a production patch or full-suite validation.
* **Startup:** one warmup per variant, then 15 rotated fresh CLI processes each, empty home/agent/mail directories and no provider prompt. `--mode rpc --no-session --no-extensions --no-approve --no-skills --no-context-files` with explicit `-e` paths and a final `session_start` memory probe. Timed spawn through `get_commands`, checking command presence. Loader-only tests rotated variants in fresh processes, with `JITI_FS_CACHE=false` for the second column, not a flushed OS cache. The six dynamic imports were doctor, cleanup command, new-delegate form, starter agent, resume picker and routing input. TypeScript emission used `--noCheck --target es2023 --module nodenext --verbatimModuleSyntax --rewriteRelativeImportExtensions`. Registration metadata matched after normalizing paths; command behavior was not tested on those loader variants.
* **Before shipping:** pin operation counts rather than elapsed-time thresholds. Include shared/different checkouts, successful exit vs retained/reopened/unknown windows, late and duplicate replies, aborted and resumed runs, corrupted state, concurrent reservation and close, and safe cleanup. Re-run `pnpm check`, pack verification for packaging changes, then exercise real tmux with mail and count host processes over a quiet minute before and after. Keep [the hook contracts](../../README.md#hooks), [recovery semantics](../results-and-recovery.md), and [non-destructive close](../workspaces.md#cleanup) unchanged.
