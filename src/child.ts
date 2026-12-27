// The delegate's side of `auto-exit`, registered only inside a delegate.
//
// The parent resolves the setting and passes it as `PI_DELEGATE_AUTO_EXIT`
// (`1` on, `0` off). While it is on, the delegate shuts Pi down once a run
// settles, so its tmux window closes; the settle reply has been sent by
// then, since the shutdown waits for the next event-loop turn. A failed run
// exits too (the parent gets the error and the session file stays); only a
// run the user stopped never exits. Recovery runs before settlement, after
// Pi's retries. Routed children keep their frozen candidates; legacy children
// resolve aliases through Pi's own `--model` resolver. The user
// taking over — typing here, or stopping a run — turns it off for the rest of
// the session, with a notice; `/auto-exit` turns it back on.
//
// It also takes over the parent's task request on `message:inbound` and sends
// it as a user prompt, so the task starts through the same path as a typed
// prompt, labelled `[delegate]`. Pi 1.2.0 already prepares the system prompt
// for custom-message runs (earendil-works/pi#5581); this takeover remains the
// package's pinned startup delivery path. task-replies.ts owns the answer.
import timers from "node:timers/promises";
import type { Api, Model } from "@earendil-works/pi-ai";
import {
	type AgentBeforeSettleEvent,
	type AgentBeforeSettleEventResult,
	type ExtensionAPI,
	type ExtensionContext,
	type ModelRegistry,
	type ModelRuntime,
	resolveCliModel,
} from "@earendil-works/pi-coding-agent";
import { type Identity, writeIdentity } from "./identity.ts";
import { activeMark, classify, RATE_RETRY, type Response, rateRetry, recordLimit } from "./limits.ts";
import { createPaseoApi } from "./paseo-api.ts";
import { paseoAgentId } from "./paseo-child.ts";
import { registerRoutingRuntime, switchRouted } from "./routing-runtime.ts";
import type { TaskReplies } from "./task-replies.ts";
import { LIVE_LAUNCH_ENV, liveLaunch } from "./widget-live.ts";

/** The launch variable that carries the parent's resolved setting. */
export const AUTO_EXIT_ENV = "PI_DELEGATE_AUTO_EXIT";
/** The launch variable listing, comma-separated, the agent's models after the one launched. */
export const FALLBACK_ENV = "PI_DELEGATE_FALLBACK";
/** The launch variable naming the roster agent this delegate runs as, for its footer. */
export const AGENT_ENV = "PI_DELEGATE_AGENT";

const OFF_NOTICE =
	"delegate: auto-exit is off for this session because you took over here; the delegate stays open. /auto-exit turns it back on.";
const ON_NOTICE = "delegate: auto-exit is on; this delegate closes after its next normal completion.";

type Message = { role?: string; stopReason?: unknown; errorMessage?: unknown; provider?: unknown; model?: unknown };

/** A run that ended on a usage-limit error leaves a mark for every Pi session. */
function recordUsageLimit(from: Failure, ctx: ExtensionContext, response?: Response): number | undefined {
	try {
		return recordLimit(ctx.modelRegistry, {
			provider: from.provider,
			model: from.id,
			message: from.raw,
			delegation: ctx.sessionManager.getSessionId(),
			response,
		});
	} catch {
		return undefined; // A mark that cannot be written must not break the run's end.
	}
}

/**
 * The one model a fallback entry names, as Pi's `--model` resolves it: an
 * exact `provider/id`, or a bare id or alias such as `sonnet`. Undefined when
 * the registry has no such model; a custom model id Pi would make up for an
 * unknown one is not used.
 */
function resolveEntry(registry: ModelRegistry, entry: string): Model<Api> | undefined {
	// The resolver reads only these two from the runtime; the registry is the extension's view of it.
	const runtime = {
		getModels: () => registry.getAll(),
		hasConfiguredAuth: (provider: string) =>
			registry.getAll().some((model) => model.provider === provider && registry.hasConfiguredAuth(model)),
	} as unknown as ModelRuntime;
	try {
		const { model } = resolveCliModel({ cliModel: entry, modelRuntime: runtime });
		return model === undefined ? undefined : registry.find(model.provider, model.id);
	} catch {
		return undefined; // an entry Pi cannot read is passed over like one that names no model
	}
}

/**
 * Switch to the first model `fallback` names that is usable, not marked and
 * not tried yet, taking each entry off the list in order. Returns the
 * `provider/id` switched to, if any.
 */
async function switchModel(
	pi: ExtensionAPI,
	ctx: ExtensionContext,
	fallback: string[],
	tried: Set<string>,
): Promise<string | undefined> {
	for (let next = fallback.shift(); next !== undefined; next = fallback.shift()) {
		const model = resolveEntry(ctx.modelRegistry, next);
		if (model === undefined) continue;
		const name = `${model.provider}/${model.id}`;
		if (tried.has(name)) continue;
		tried.add(name);
		if (!ctx.modelRegistry.hasConfiguredAuth(model)) continue;
		if (activeMark(ctx.modelRegistry, model.provider, model.id) !== undefined) continue;
		if (await pi.setModel(model)) return name;
	}
	return undefined;
}

type Failure = { provider: string; id: string; model: string; reason: string; raw: string };
const MAX_RESET_WAIT_MS = 30_000;

function canWait(
	ctx: ExtensionContext,
	launchId: string,
	from: Failure,
	resetAt: number | undefined,
): resetAt is number {
	if (resetAt === undefined || resetAt - Date.now() > MAX_RESET_WAIT_MS) return false;
	if (ctx.model?.provider !== from.provider || ctx.model.id !== from.id) return false;
	return !rateRetry(ctx.sessionManager.getBranch(), launchId);
}

/** Why a failed run should move to a fallback, with `reason` as `<provider/model> <what happened>`; undefined when it should not. */
function fallbackReason(last: Message, response?: Response): Failure | undefined {
	const { provider, model: id, errorMessage: error } = last;
	if (typeof provider !== "string" || typeof id !== "string" || typeof error !== "string") return undefined;
	if (response?.status === 401 || response?.status === 403) return undefined;
	if (
		/^\s*(401|403)\b|unauthorized|forbidden|permission[ _-]denied|authentication|invalid[ _-]api[ _-]key|policy|safety|refus|not allowed/i.test(
			error,
		)
	)
		return undefined;
	const model = `${provider}/${id}`;
	const failed = { provider, id, model, raw: error };
	if (classify(error) !== undefined) return { ...failed, reason: `${model} hit a usage limit` };
	if (
		(provider === "agy-native" || provider === "agy-acp") &&
		/RESOURCE_EXHAUSTED\s*\(code 429\)|Antigravity rate limited/i.test(error)
	) {
		return { ...failed, reason: `${model} returned a resource-exhausted error (${error})` };
	}
	// Pi has already retried an unavailable endpoint; it marks nothing, but this run moves on.
	if (/unavailable|overloaded|^\s*(502|503|504)\b/i.test(error))
		return { ...failed, reason: `${model} was unavailable (${error})` };
	return undefined;
}

/** This delegate's footer icon, picked once per load. */
const ICON = Math.random() < 0.5 ? "👦" : "👧";

function showStatus(ctx: ExtensionContext, armed: boolean, agent?: string): void {
	const { theme } = ctx.ui;
	const label = agent === undefined || agent === "" ? "delegate" : `${theme.fg("accent", agent)} delegate`;
	ctx.ui.setStatus(
		"delegate-self",
		armed
			? `${ICON} ${label} · auto-exit ${theme.fg("success", "on")}`
			: `${ICON} ${label} · auto-exit ${theme.fg("dim", "off")}`,
	);
}

function shutdownWhenActive(ctx: ExtensionContext, active: () => boolean): void {
	setImmediate(() => {
		if (active()) ctx.shutdown();
	});
}

type Retry = { launchId: string; model: string; resetAt: number };

// Pi has no active run signal at before-settle. agent_start is awaited before the request and is abortable.
async function waitForReset(pi: ExtensionAPI, signal: AbortSignal | undefined, pending: Retry): Promise<void> {
	const waitMs = Math.max(0, pending.resetAt - Date.now());
	try {
		await timers.setTimeout(waitMs, undefined, { signal });
	} catch (error) {
		if (signal?.aborted) return;
		throw error;
	}
	pi.appendEntry(RATE_RETRY, { launchId: pending.launchId, model: pending.model, waitMs });
}

function continuation(event: AgentBeforeSettleEvent, content: string): AgentBeforeSettleEventResult {
	const entries = [...event.entries];
	// As in Pi's native retries, keep the failed draft in history but out of the next model request.
	const last = event.context?.contextEntries.findLast(
		({ sourceEntry }) => sourceEntry.type === "message" && sourceEntry.message.role === "assistant",
	);
	if (last?.messages.some((message) => message.role === "assistant" && message.stopReason === "error"))
		entries.push({ type: "context_edit", targetId: last.sourceEntry.id, replacement: null });
	entries.push({ type: "custom_message", customType: "delegate", content, display: true });
	return { continue: true, entries };
}

function registerChildFallback(pi: ExtensionAPI, identity: () => Identity | undefined): void {
	const routing = registerRoutingRuntime(pi, () => identity() !== undefined);
	const fallback = (process.env[FALLBACK_ENV] ?? "")
		.split(",")
		.map((entry) => entry.trim())
		.filter(Boolean);
	const tried = new Set<string>();
	const seed = process.env[LIVE_LAUNCH_ENV];
	let failure: Failure | undefined;
	let response: Response | undefined;
	let retry: Retry | undefined;
	pi.on("agent_start", async (_event, ctx) => {
		failure = undefined;
		response = undefined;
		const pending = retry;
		retry = undefined;
		if (pending) await waitForReset(pi, ctx.signal, pending);
	});
	pi.on("agent_settled", () => {
		retry = undefined;
	});
	pi.on("after_provider_response", (event) => {
		response = { status: event.status, headers: event.headers };
	});
	pi.on("agent_end", (event, ctx) => {
		const last = event.messages.findLast((message) => message.role === "assistant");
		failure =
			identity() && !ctx.signal?.aborted && last?.stopReason === "error" ? fallbackReason(last, response) : undefined;
	});
	pi.on("agent_before_settle", async (event, ctx) => {
		const from = failure;
		failure = undefined;
		if (!from) return;
		const resetAt = recordUsageLimit(from, ctx, response);
		const route = routing();
		if (route === null) return;
		tried.add(from.model);
		const next = route ? await switchRouted(pi, ctx, route, from) : await switchModel(pi, ctx, fallback, tried);
		if (next === null) return;
		let content: string;
		if (next) {
			content = `[delegate] ${from.reason}, so this session switched to ${next}. Carry on with the task from where it stopped.`;
		} else {
			const sessionId = ctx.sessionManager.getSessionId();
			const launchId = route?.launchId ?? liveLaunch(seed, sessionId) ?? sessionId;
			if (!canWait(ctx, launchId, from, resetAt)) return;
			retry = { launchId, model: from.model, resetAt };
			content = `[delegate] ${from.model} was rate limited. This session is retrying after the reset. Continue from where the task stopped.`;
		}
		return continuation(event, content);
	});
}

async function autoArchive(
	ctx: ExtensionContext,
	agentId: string | undefined,
	sessionId: string,
	eligible: () => boolean,
	active: () => boolean,
): Promise<void> {
	try {
		if (!eligible()) return;
		if (agentId === undefined) throw new Error("PASEO_AGENT_ID is not a UUID");
		await createPaseoApi().archive(agentId, sessionId, eligible);
	} catch (error) {
		if (active())
			ctx.ui.notify(
				`delegate: could not auto-archive the Paseo agent: ${String(error)}. Task reply state is unchanged; no automatic cleanup retry was scheduled.`,
				"error",
			);
	}
}

/** Invalidate a pending archive on any input/run/session boundary, including reload. */
function childExit(
	pi: ExtensionAPI,
	replies: TaskReplies,
	identity: () => Identity | undefined,
	active: () => boolean,
	armed: () => boolean,
): (ctx: ExtensionContext) => void {
	let generation = 0;
	let archiving = false;
	let pending: (() => void) | undefined;
	const invalidate = (): void => {
		generation++;
	};
	pi.on("session_start", invalidate);
	pi.on("session_shutdown", invalidate);
	pi.on("input", invalidate);
	pi.on("agent_start", invalidate);
	return (ctx) => {
		if (!(process.env.PASEO_AGENT_ID ?? "")) {
			shutdownWhenActive(ctx, active);
			return;
		}
		const settled = generation;
		const own = identity();
		const sessionId = ctx.sessionManager.getSessionId();
		const agentId = paseoAgentId();
		const eligible = (): boolean =>
			active() &&
			settled === generation &&
			armed() &&
			own !== undefined &&
			identity() === own &&
			ctx.sessionManager.getSessionId() === sessionId &&
			paseoAgentId() === agentId &&
			ctx.isIdle() &&
			!ctx.hasPendingMessages() &&
			replies.handled();
		// Archive closes this runtime on the daemon side. Awaiting it inside
		// agent_settled could keep the very run being closed from returning.
		const launch = (): void => {
			archiving = true;
			setImmediate(async () => {
				try {
					await autoArchive(ctx, agentId, sessionId, eligible, active);
				} finally {
					archiving = false;
					const next = pending;
					pending = undefined;
					next?.();
				}
			});
		};
		// A newer completed run can arrive while a canceled daemon call drains.
		// Coalesce its own captured intent, never retry or recapture the old one.
		if (archiving) pending = launch;
		else launch();
	};
}

function registerAutoExit(pi: ExtensionAPI, identity: () => Identity | undefined, arm: () => void): void {
	pi.registerCommand("auto-exit", {
		description: "Close this delegate after its next normal completion",
		handler: async (_args, ctx) => {
			const own = identity();
			if (!own) return ctx.ui.notify("auto-exit is available inside a delegate session", "error");
			arm();
			writeIdentity(ctx.sessionManager.getSessionId(), { ...own, autoExit: true });
			ctx.ui.notify(ON_NOTICE, "info");
			showStatus(ctx, true, own.agent);
		},
	});
}

export function registerChild(
	pi: ExtensionAPI,
	replies: TaskReplies,
	identity: () => Identity | undefined,
	active: () => boolean = () => true,
): void {
	registerChildFallback(pi, identity);

	let armed = false;
	/** Whether the run that just ended finished without the user stopping it. */
	let completed = false;
	const exit = childExit(pi, replies, identity, active, () => armed);

	// Reload and session replacement clear extension statuses, then start again.
	pi.on("session_start", async (_event, ctx) => {
		completed = false;
		const own = identity();
		armed = own?.autoExit === true;
		if (own) showStatus(ctx, armed, own.agent);
	});

	pi.on("session_shutdown", () => {
		completed = false;
	});

	function disarm(ctx: ExtensionContext): void {
		if (!armed) return;
		armed = false;
		const own = identity();
		if (own) writeIdentity(ctx.sessionManager.getSessionId(), { ...own, autoExit: false });
		ctx.ui.notify(OFF_NOTICE, "info");
		showStatus(ctx, armed, identity()?.agent);
	}

	// Typed text and RPC input are the user's; a prompt an extension sends is not.
	pi.on("input", async (event, ctx) => {
		if (event.source !== "extension") disarm(ctx);
	});

	pi.on("agent_start", () => {
		completed = false;
	});

	// Stopped mid-text the last message says `aborted`; stopped during a tool
	// call Pi 0.99.1 ends with an `error` message, and only the signal tells a
	// stop from a real error. Either way it is the user taking over.
	pi.on("agent_end", async (event, ctx) => {
		const last = event.messages.findLast((message) => message.role === "assistant") as Message | undefined;
		if (!identity()) return;
		const stopped = last?.stopReason === "aborted" || ctx.signal?.aborted === true;
		if (stopped) disarm(ctx);
		// A failure ends the work like a completion: the parent gets the error, the session file stays.
		completed = !stopped;
	});

	pi.on("agent_settled", async (_event, ctx) => {
		const ready = armed && completed && replies.handled();
		completed = false;
		if (ready) exit(ctx);
	});

	registerAutoExit(pi, identity, () => {
		armed = true;
	});
}
