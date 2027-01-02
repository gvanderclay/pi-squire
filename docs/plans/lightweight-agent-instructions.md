# Plan: lighter delegation instructions for agents

Status: package changes implemented. Personal configuration is unchanged.
[Research and sample rewrites](../research/lightweight-delegation.md#agent-instructions-what-the-model-actually-sees).

## Decision

For ordinary delegation, the parent should decide **who does what**. Squire
should supply configured defaults and explain exceptions when they occur.
A parent with routing defaults configured should be able to call:

```ts
delegate({ agent: "explorer", task: "Trace how src/index.ts registers the delegation tools. Cite file and line numbers." })
```

Shorter prompts, deferred resume and check guidance apply automatically.
[Routing defaults](../routing.md#policy) require an explicit opt-in per profile.
This plan does not change process isolation, delivery, persistence, trust or
terminal hosts.

## First release

### 1. Shorten the parent and child instructions

- In [delegate-composition.ts](../../src/delegate-composition.ts), say once
  that a fresh child has no parent conversation and needs a self-contained
  task. Keep the instruction to continue working or end the turn. For an empty
  roster, give one setup action.
- State shared routing requirements once. In mixed rosters, mark only routed
  roles. Preserve user descriptions, locks and exceptions; don't silently
  truncate agent files or imply every role uses the same defaults.
- In `parentTrust`, name the parent once. Keep the distinction between parent
  instructions and peer requests, when to ask for help, and automatic delivery
  of a concise, self-contained final answer. Only coordinators need the rule
  about processing child outcomes before reporting. Keep workspace warnings
  specific to the applicable launch.
- Shorten successful launch, resume and fork receipts. Keep IDs, significant
  placement or model changes, and warnings. Explain automatic delivery and
  discourage polling here, when the parent decides whether to wait. Include
  the reminder in the structured `delivery` field for codemode callers.

### 2. Defer `delegation_resume` where it stays reachable

Use the existing exposure rules in [index.ts](../../src/index.ts) and
[resume-tool.ts](../../src/resume-tool.ts). With active codemode or a
cache-preserving `tool_search`, initially declare only `delegate` and
`delegation_close` of the six public delegation tools. Otherwise keep resume
directly declared. Preserve explicit activation, model switching, coordinator
grants and the `/delegate-resume` command.

Keep one short discovery hint on `delegate`: mail a running child, resume an
exited child, fork to copy context. Today the resume description is itself a
pointer to fork; deferring it must not hide both operations.

## Follow-up changes

### 3. Make routine routing metadata optional by profile

Add opt-in defaults to the [routing policy](../routing.md). For a profile
with a `standard` route, allow a default category of `standard` and data
classification of `unknown`. Without configured defaults, keep today's
requirements. Explicit values win; malformed values still fail.

Resolve omissions once, before validation and dispatch, for launch, resume
and fork. Re-evaluate each request against current policy; never copy a prior
public-data attestation or invent review authors. Preserve history checks,
model eligibility, independent review, explicit command overrides and rejection
of routing metadata for unrouted roles. Record the effective request. Update
schemas, interactive prompts and documentation together.

### 4. Explain recovery at the point of failure

Give the parent the next action for the actual outcome: a failed check gets
its failure tail; a missing or errored expected check means verification is
outstanding. Distinguish Squire's check from the worker's claim. Preserve
incomplete-reply warnings and the path to the full result. Don't add a generic
retry checklist to every reply or automatically retry a failed task.

## Personal configuration (separate from the package)

`<agent dir>/squire/delegation_prompt.md` is optional user policy, not a
shipped prompt. Keep delegation criteria, worktree rules and acceptance
responsibility there. Remove repeated mechanics and shorten each roster
description to one sentence. Keep each agent's body focused on its scope and
reporting requirements. Remove routing, retry and approval instructions only
once equivalent behavior is enforced or available when needed. Do not edit
user files as part of the package changes.

## Measurements

The baseline is `0893bcf`. Counts are characters, not billed tokens.

| Surface | Before | After |
| --- | ---: | ---: |
| `delegate` description, original three roles with descriptions unchanged | 1,380 | 792 |
| Squire's leaf prompt with a 36-character parent ID | 852 | 306 |
| Declared metadata, codemode and one scout | 5,803 | 3,713 |
| Declared metadata, codemode and one routed scout | 7,698 | 5,053 |

The shorter example role descriptions in the budget test bring the three-role
roster down to 451 characters. Squire does not shorten user-supplied text.
The local 1,933-character parent policy is separate from all four measurements.

## Behavior checks

Compared fresh private tmux sessions using `opencode-go/deepseek-v4.1-flash`
(low), project Pi and pi-session-mail, on `0893bcf` and the working tree.
The `instructions-before-*` and `instructions-after-*` runs covered a local
README read, two parallel delegates, a deliberately failed check and a passing
check followed by resume. Both versions kept the read local, combined both
answers, reported the check failure and resumed the same session.

An early draft allowed unnecessary status checks and a child read a file for
a peer without approval. Keep the wait reminder on the start receipt and name
file reads in the child’s approval rule. In the final `peer4` comparison the
extra file was created **after** the assigned task ended. The original child
read it before asking; the revised child asked the parent without reading it.
The revised parent made no status calls. That run also exercised a routed
launch with only `agent` and `task`. These are behavioral samples, not access
controls. Use tool permissions for enforced limits.

A later mixed-roster check on the working tree at `0893bcf` compared the
same four requests in two fresh sessions: a legacy launch with `routing: null`,
a defaulted routed launch, a fork and a resume. With only a warning not to
poll (`instructions-corrective-mixed`), the parent called `delegation_status`
14 times. With the explicit action “To wait, end your turn now”
(`instructions-corrective-wait`), it ended its turn after each launch and
made no status calls. All four results arrived in each run. The local Pi
codemode executor also returned the reminder for all three start tools.

## How to verify

1. Measure rendered prose separately from tool metadata. In the three-role
   research fixture, the tool description was 1,380 characters, the ordinary
   child instruction 852, and local parent policy 1,933. Aim for about 460,
   300 and 580 respectively **with the example configuration**. These are
   draft targets, not token counts or limits on user-authored text.
2. Extend [context-budget.test.ts](../../test/context-budget.test.ts) and
   [delegate-composition.test.ts](../../test/delegate-composition.test.ts).
   Cover empty, routed and mixed rosters, leaves and coordinators. Check
   [tool exposure](../../test/parent-guidance-codemode.test.ts) with and
   without discovery, including after a model switch.
3. Compare fresh-session transcripts before and after: a task best kept local,
   parallel research, a checked edit, a failed check, an exited child needing
   follow-up, and a peer requesting extra work. Reject savings that introduce
   polling, invalid routes, missed results, unauthorized work or false acceptance.
4. For each shipped change, document deliberate contract changes in tests and
   `CHANGELOG.md`, update the affected reference pages, and run `pnpm check`
   plus the applicable real-Pi verification cases.
