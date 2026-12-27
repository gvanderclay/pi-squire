// Usage-limit marks: a delegate whose run ends on a usage-limit error records
// a mark in the agent directory; the parent, a separate session, then refuses
// to launch on a marked model until the mark clears. Time is a mock Date.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, beforeEach, type TestContext, test } from "node:test";
import { fauxAssistantMessage, fauxProvider, fauxToolCall } from "@earendil-works/pi-ai";
import {
	createAgentSession,
	DefaultResourceLoader,
	SessionManager,
	SettingsManager,
} from "@earendil-works/pi-coding-agent";
import register from "../src/index.ts";
import { classify } from "../src/limits.ts";
import type { ClaudeReading } from "../src/usage.ts";
import { FakeUsage, win } from "./fake-usage.ts";
import {
	agentDir,
	agentFile,
	cleanup,
	memorySession,
	type RunFailure,
	resetRoot,
	root,
	session,
	sessionDir,
	writeAgent,
} from "./harness.ts";
import { MemoryHost } from "./memory-host.ts";

const FILE = join(agentDir, "pi-squire-limits.json");
const START = Date.parse("2026-10-03T12:00:00.000Z");
const GO_LIMIT = '429: {"type":"GoUsageLimitError","message":"Go usage limit exceeded"}';
const EXTRA = [
	{ provider: "opencode-go", id: "paid" },
	{ provider: "opencode-go", id: "space-free" },
	{ provider: "opencode-go", id: "zero", cost: { input: 0, output: 0 } },
];
const AGENT = { description: "Does it", thinking: "low" };

beforeEach(() => {
	resetRoot();
	mkdirSync(agentDir, { recursive: true });
	writeFileSync(FILE, "[]");
	writeAgent("paid", agentFile({ ...AGENT, model: "opencode-go/paid" }));
	writeAgent("free", agentFile({ ...AGENT, model: "opencode-go/space-free" }));
	writeAgent("zero", agentFile({ ...AGENT, model: "opencode-go/zero" }));
	writeAgent("plain", agentFile({ ...AGENT, model: "alpha/fast-model" }));
});
after(() => cleanup());

/** A delegate in its own session ends one run on `errorMessage` for `model`. */
async function fail(errorMessage: string, model = "paid", id = "delegation-1") {
	const delegate = session({ parentEnv: "parent-x", parent: id, extraModels: EXTRA });
	delete process.env.PI_DELEGATE_PARENT;
	await delegate.start();
	await delegate.run("error", { errorMessage, provider: "opencode-go", model });
	await delegate.shutdown();
}

/** A fresh parent session, as another Pi session on the machine. */
const parent = () => memorySession({ extraModels: EXTRA });

const marks = () =>
	JSON.parse(readFileSync(FILE, "utf8")) as { clearsAt: number; hits: number; scope: string; source: string }[];

function clock(t: TestContext) {
	t.mock.timers.enable({ apis: ["Date"], now: START });
	return (ms: number) => t.mock.timers.tick(ms);
}

test("a delegate's usage limit blocks the next launch on the provider, naming the clear time", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	await assert.rejects(
		p.toolCall("delegate", { agent: "paid", task: "t" }),
		/opencode-go\/paid is usage-limited \(provider opencode-go\) until 2026-10-03T12:05:00\.000Z: 429: .*GoUsageLimitError.*\/delegate-clear/s,
	);
	await p.delegate("paid t");
	assert.match(p.errors.join("\n"), /usage-limited/);
	assert.deepEqual(p.host.started, []);
	await p.delegate("plain t"); // another provider is untouched
	assert.equal(p.host.started.length, 1);
});

test("the mark records its shape, delegation id and hit count", async (t) => {
	clock(t);
	await fail(GO_LIMIT, "paid", "delegation-9");
	assert.deepEqual(JSON.parse(readFileSync(FILE, "utf8")), [
		{
			scope: "opencode-go",
			reason: GO_LIMIT,
			recordedAt: START,
			clearsAt: START + 5 * 60_000,
			source: "reactive",
			hits: 1,
			delegations: ["delegation-9"],
		},
	]);
});

test("a free model still launches after a provider-wide limit", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	const p = parent();
	await p.delegate("free t");
	await p.delegate("zero t"); // free by registry cost
	assert.equal(p.host.started.length, 2);
});

test("a free model's own limit marks only that model", async (t) => {
	clock(t);
	await fail(GO_LIMIT, "space-free");
	assert.equal(marks()[0].scope, "opencode-go/space-free");
	await fail('429: {"type":"FreeUsageLimitError"}', "paid", "d2");
	assert.deepEqual(
		marks()
			.map((mark) => mark.scope)
			.sort(),
		["opencode-go/paid", "opencode-go/space-free"],
	);
	const p = parent();
	await p.delegate("free t");
	assert.match(p.errors.join("\n"), /model opencode-go\/space-free/);
	await p.delegate("zero t");
	assert.equal(p.host.started.length, 1);
});

test("overloaded, unavailable and 5xx errors record no mark", async (t) => {
	clock(t);
	await fail('529: {"type":"overloaded_error","message":"Overloaded"}');
	await fail("429: Endpoint is unavailable");
	await fail("503: service unavailable rate_limit_error");
	await fail("boom");
	assert.deepEqual(marks(), []);
	const p = parent();
	await p.delegate("paid t");
	assert.equal(p.host.started.length, 1);
});

test("a stopped run records no mark", async (t) => {
	clock(t);
	const delegate = session({ parentEnv: "parent-x", extraModels: EXTRA });
	delete process.env.PI_DELEGATE_PARENT;
	await delegate.start();
	await delegate.run("stopped");
	assert.deepEqual(marks(), []);
});

test("a plain 429 marks for 5 minutes, then 10 after it expired", async (t) => {
	const tick = clock(t);
	await fail("429: slow down");
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000);
	tick(5 * 60_000 + 1);
	await fail("429: slow down");
	assert.equal(marks()[0].hits, 2);
	assert.equal(marks()[0].clearsAt, Date.now() + 10 * 60_000);
});

test("a stated reset time sets the clear time", async (t) => {
	clock(t);
	await fail("429: rate limited, try again in 30 minutes");
	assert.equal(marks()[0].clearsAt, START + 30 * 60_000);
	await fail('429: {"resets_at":"2026-10-03T14:00:00Z"}', "paid", "d2");
	assert.equal(marks()[0].clearsAt, Date.parse("2026-10-03T14:00:00Z"));
	await fail(`429: {"resetsAt":${(START + 3 * 3600_000) / 1000}}`, "paid", "d3");
	assert.equal(marks()[0].clearsAt, START + 3 * 3600_000);
	await fail("429: retry after 90 seconds", "paid", "d4");
	assert.equal(marks()[0].clearsAt, START + 90_000);
});

test("the launch succeeds once the clock passes the clear time", async (t) => {
	const tick = clock(t);
	await fail("429: try again in 30 minutes");
	const p = parent();
	await p.delegate("paid t");
	assert.deepEqual(p.host.started, []);
	tick(30 * 60_000 + 1);
	await p.delegate("paid t");
	assert.equal(p.host.started.length, 1);
});

test("an explicit model is refused, not substituted", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	await p.delegate("plain --model opencode-go/paid t");
	assert.match(p.errors.join("\n"), /opencode-go\/paid is usage-limited/);
	await assert.rejects(
		p.toolCall("delegate", { agent: "plain", task: "t", model: "opencode-go/paid" }),
		/usage-limited/,
	);
	assert.deepEqual(p.host.started, []);
});

test("a corrupt marks file does not break launching", async (t) => {
	clock(t);
	for (const text of ["{not json", '{"a":1}', '[1,{"scope":"opencode-go"}]']) {
		writeFileSync(FILE, text);
		const p = parent();
		await p.delegate("paid t");
		assert.equal(p.host.started.length, 1, text);
	}
});

test("marks expired for over 24 hours are dropped when read", async (t) => {
	const tick = clock(t);
	await fail("429: x");
	tick(25 * 3600_000);
	await fail("429: x");
	assert.equal(marks()[0].hits, 1);
});

test("the cooldown stops doubling at 6 hours", async (t) => {
	const tick = clock(t);
	for (let hit = 1; hit < 9; hit++) {
		await fail("429: x");
		tick(marks()[0].clearsAt - Date.now() + 1);
	}
	await fail("429: x");
	assert.equal(marks()[0].hits, 9);
	assert.equal(marks()[0].clearsAt, Date.now() + 6 * 3600_000);
});

test("a mark keeps only the last 10 delegation ids", async (t) => {
	clock(t);
	for (let n = 1; n <= 12; n++) await fail("429: x", "paid", `d${n}`);
	const [mark] = JSON.parse(readFileSync(FILE, "utf8")) as { delegations: string[] }[];
	assert.deepEqual(
		mark.delegations,
		Array.from({ length: 10 }, (_, i) => `d${i + 3}`),
	);
});

test("the reason is cut to 300 characters", async (t) => {
	clock(t);
	await fail(`429: ${"x".repeat(1000)}`);
	const [mark] = JSON.parse(readFileSync(FILE, "utf8")) as { reason: string }[];
	assert.equal(mark.reason.length, 300);
});

for (const message of [
	'{"error":{"type":"usage_limit_reached"}}',
	"The usage limit reached for this plan",
	'{"type":"rate_limit_error","message":"slow"}',
	'429: {"type":"rate_limit_error"}',
	"The ChatGPT user has reached their Subscription Sharing usage limit. Ask the user to try again after their usage limit resets or use an API key instead.",
]) {
	test(`Codex/Claude wording records a mark: ${message}`, async (t) => {
		clock(t);
		await fail(message);
		assert.deepEqual(
			marks().map((mark) => mark.scope),
			["opencode-go"],
		);
	});
}

for (const missing of ["provider", "model"]) {
	test(`a failure without ${missing} records nothing`, async (t) => {
		clock(t);
		const delegate = session({ parentEnv: "parent-x", extraModels: EXTRA });
		delete process.env.PI_DELEGATE_PARENT;
		await delegate.start();
		const fields = { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid", [missing]: undefined };
		await delegate.run("error", fields);
		assert.deepEqual(marks(), []);
		const p = parent();
		await p.delegate("paid t");
		assert.equal(p.host.started.length, 1);
	});
}

test("a model free only by registry cost is marked alone", async (t) => {
	clock(t);
	await fail(GO_LIMIT, "zero");
	assert.equal(marks()[0].scope, "opencode-go/zero");
	const p = parent();
	await p.delegate("paid t");
	assert.equal(p.host.started.length, 1);
	await p.delegate("zero t");
	assert.match(p.errors.join("\n"), /model opencode-go\/zero/);
});

/** A delegate whose run sees `response` headers, then fails on `message`. */
async function failWith(response: NonNullable<RunFailure["response"]>, message = GO_LIMIT) {
	const delegate = session({ parentEnv: "parent-x", parent: "delegation-1", extraModels: EXTRA });
	delete process.env.PI_DELEGATE_PARENT;
	await delegate.start();
	await delegate.run("error", { errorMessage: message, provider: "opencode-go", model: "paid", response });
	return delegate;
}

test("retry-after seconds set the clear time when the text states none", async (t) => {
	clock(t);
	await failWith({ status: 429, headers: { "Retry-After": "120" } });
	assert.equal(marks()[0].clearsAt, START + 120_000);
});

test("retry-after as an HTTP date", async (t) => {
	clock(t);
	await failWith({ status: 429, headers: { "retry-after": "Sat, 03 Oct 2026 13:00:00 GMT" } });
	assert.equal(marks()[0].clearsAt, Date.parse("2026-10-03T13:00:00Z"));
});

test("the latest future anthropic-ratelimit reset wins, past ones are ignored", async (t) => {
	clock(t);
	await failWith({
		status: 429,
		headers: {
			"anthropic-ratelimit-unified-reset": "2026-10-03T14:00:00Z",
			"anthropic-ratelimit-tokens-reset": "2026-10-03T13:00:00Z",
			"anthropic-ratelimit-requests-reset": "2026-10-03T11:00:00Z",
		},
	});
	assert.equal(marks()[0].clearsAt, Date.parse("2026-10-03T14:00:00Z"));
});

test("the longer of the x-ratelimit-reset durations wins", async (t) => {
	clock(t);
	await failWith({ status: 429, headers: { "x-ratelimit-reset-requests": "1s", "x-ratelimit-reset-tokens": "6m0s" } });
	assert.equal(marks()[0].clearsAt, START + 6 * 60_000);
});

test("a header reset beats the time in the error text", async (t) => {
	clock(t);
	await failWith(
		{ status: 429, headers: { "retry-after": "120" } },
		"429: usage limit reached, try again in 30 minutes",
	);
	assert.equal(marks()[0].clearsAt, START + 120_000);
});

test("headers of a 2xx response leave the ticket-02 clear time", async (t) => {
	clock(t);
	await failWith({ status: 200, headers: { "retry-after": "120" } });
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000);
});

test("a 2xx response after the 429 overwrites it, so no header reset applies", async (t) => {
	clock(t);
	await failWith([
		{ status: 429, headers: { "retry-after": "120" } },
		{ status: 200, headers: {} },
	]);
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000);
});

test("past and unparseable header values are ignored", async (t) => {
	clock(t);
	await failWith({
		status: 429,
		headers: {
			"retry-after": "garbage",
			"anthropic-ratelimit-requests-reset": "2026-10-03T11:00:00Z",
			"x-ratelimit-reset-requests": "soon",
		},
	});
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000);
});

test("a millisecond duration and a mixed-case header name are read", async (t) => {
	clock(t);
	const first = await failWith({ status: 429, headers: { "X-RateLimit-Reset-Requests": "500ms" } });
	await first.shutdown();
	assert.equal(marks()[0].clearsAt, START + 500);
	writeFileSync(FILE, "[]");
	await failWith({ status: 429, headers: { "Anthropic-RateLimit-Tokens-Reset": "2026-10-03T12:10:00Z" } });
	assert.equal(marks()[0].clearsAt, Date.parse("2026-10-03T12:10:00Z"));
});

test("headers from an earlier run do not leak into a later run's mark", async (t) => {
	clock(t);
	const delegate = await failWith({ status: 429, headers: { "retry-after": "120" } });
	writeFileSync(FILE, "[]");
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000);
});

const FB = (fallback: string) => agentFile({ ...AGENT, model: "opencode-go/paid", fallback });

test("a marked model launches on the first fallback that is not marked, and says so", async (t) => {
	clock(t);
	writeAgent("fb", FB("opencode-go/zero, beta/other-model"));
	await fail(GO_LIMIT);
	await fail('429: {"type":"FreeUsageLimitError"}', "zero", "d2");
	const p = parent();
	await p.start();
	const result = await p.toolCall("delegate", { agent: "fb", task: "t" });
	const argv = p.host.started[0].argv;
	assert.equal(argv[argv.indexOf("--model") + 1], "beta/other-model");
	const text = result.content[0].text;
	assert.match(
		text,
		/Used fallback beta\/other-model because opencode-go\/paid is usage-limited until 2026-10-03T12:05:00\.000Z; opencode-go\/zero is usage-limited until /,
	);
	assert.deepEqual(
		(result.details as { skipped: { model: string }[] }).skipped.map((item) => item.model),
		["opencode-go/paid", "opencode-go/zero"],
	);
	await p.delegate("fb t");
	assert.match(p.notes.join("\n"), /Used fallback beta\/other-model because/);
	const status = (await p.toolCall("delegation_status", {})).content[0].text;
	assert.match(status, /fb \(beta\/other-model, thinking/);
	assert.doesNotMatch(status, /fb \(opencode-go\/paid/);
	assert.match(
		p.tool("delegate").description,
		/default opencode-go\/paid, fallback opencode-go\/zero, fallback beta\/other-model, thinking/,
	);
});

test("an unmarked model gets no fallback note, and an agent without fallbacks is refused as before", async (t) => {
	clock(t);
	writeAgent("fb", FB("beta/other-model"));
	const p = parent();
	await p.start();
	const result = await p.toolCall("delegate", { agent: "fb", task: "t" });
	assert.doesNotMatch(result.content[0].text, /fallback/);
	await fail(GO_LIMIT);
	await assert.rejects(
		p.toolCall("delegate", { agent: "paid", task: "t" }),
		/^Error: opencode-go\/paid is usage-limited/,
	);
});

test("with every candidate marked or unusable the call is refused, one line each", async (t) => {
	clock(t);
	writeAgent("fb", FB("opencode-go/space-free, alpha/deep-model"));
	await fail("429: try again in 30 minutes");
	await fail("429: try again in 30 minutes", "space-free", "d2");
	const p = memorySession({ extraModels: EXTRA, noCredentials: ["alpha/deep-model"] });
	await p.start();
	await p.toolCall("delegate", { agent: "fb", task: "t" }).then(
		() => assert.fail("launched"),
		(err: Error) => {
			const lines = err.message.split("\n");
			assert.match(
				lines[1],
				/^- opencode-go\/paid: usage-limited \(provider opencode-go\) until 2026-10-03T12:30:00\.000Z/,
			);
			assert.match(
				lines[2],
				/^- opencode-go\/space-free: usage-limited \(model opencode-go\/space-free\) until 2026-10-03T12:30:00/,
			);
			assert.match(lines[3], /^- alpha\/deep-model: no credentials/);
		},
	);
	assert.deepEqual(p.host.started, []);
});

test("a fallback without credentials is skipped for the next one", async (t) => {
	clock(t);
	writeAgent("fb", FB("alpha/deep-model, beta/other-model"));
	await fail(GO_LIMIT);
	const p = memorySession({ extraModels: EXTRA, noCredentials: ["alpha/deep-model"] });
	await p.delegate("fb t");
	const argv = p.host.started[0].argv;
	assert.equal(argv[argv.indexOf("--model") + 1], "beta/other-model");
	assert.match(p.notes.join("\n"), /alpha\/deep-model is unavailable \(no credentials/);
});

test("an explicit model that is marked is refused even when the agent has fallbacks, naming the open one", async (t) => {
	clock(t);
	writeAgent("fb", FB("beta/other-model"));
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	await assert.rejects(
		p.toolCall("delegate", { agent: "fb", task: "t", model: "opencode-go/paid" }),
		/usage-limited.*Omit model to launch fb on beta\/other-model, or clear marks/s,
	);
	await p.delegate("fb --model opencode-go/paid t");
	assert.deepEqual(p.host.started, []);
});

// Moving to a fallback mid-run

test("the launch passes the agent's models after the one chosen, and none for an explicit model", async (t) => {
	clock(t);
	writeAgent("fb", FB("alpha/deep-model, beta/other-model"));
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	await p.toolCall("delegate", { agent: "fb", task: "t" });
	await p.toolCall("delegate", { agent: "fb", task: "t", model: "beta/other-model" });
	await p.toolCall("delegate", { agent: "paid", task: "t", model: "alpha/fast-model" });
	assert.deepEqual(
		p.host.started.map((window) => window.env.PI_DELEGATE_FALLBACK),
		["beta/other-model", undefined, undefined],
	);
});

/** A delegate whose launch passed `fallbackEnv`. */
function fallbackDelegate(fallbackEnv: string) {
	const delegate = session({
		parentEnv: "parent-x",
		parent: "delegation-1",
		autoExitEnv: "1",
		fallbackEnv,
		extraModels: EXTRA,
	});
	delete process.env.PI_DELEGATE_PARENT;
	delete process.env.PI_DELEGATE_FALLBACK;
	return delegate;
}

const THROTTLE = {
	provider: "alpha",
	model: "fast-model",
	errorMessage: '429: {"type":"rate_limit_error","message":"Rate limit exceeded. Please try again later."}',
	response: { status: 429, headers: { "Retry-After": "1" } },
};

test("a 429 recovered by Pi's own retry leaves the provider available and never switches models", async (t) => {
	clock(t);
	const child = fallbackDelegate("beta/other-model");
	await child.start();
	await child.fire("agent_start");
	await child.fire("after_provider_response", THROTTLE.response);
	await child.fire("agent_end", { messages: [{ role: "assistant", stopReason: "error", ...THROTTLE }] });
	await child.run("completed");
	assert.deepEqual(marks(), []);
	assert.deepEqual(child.modelSets, []);
	assert.equal(child.continuations.length, 0);
	const p = parent();
	await p.delegate("plain t");
	assert.equal(p.host.started.length, 1);
});

test("a short reset waits once before the next request, then a persistent 429 settles", async (t) => {
	t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: START });
	const child = fallbackDelegate("");
	await child.start();
	await child.run("error", THROTTLE);
	assert.equal(child.continuations.length, 1);
	assert.equal(child.shutdowns(), 0);
	let settled = false;
	const retry = child.run("error", THROTTLE).then(() => {
		settled = true;
	});
	await new Promise((resolve) => setImmediate(resolve));
	t.mock.timers.tick(999);
	await new Promise((resolve) => setImmediate(resolve));
	assert.equal(settled, false);
	t.mock.timers.tick(1);
	await retry;
	assert.deepEqual(child.modelSets, []);
	assert.equal(child.continuations.length, 1);
	assert.equal(child.shutdowns(), 1);
});

test("a fallback takes priority over waiting for a short throttle", async (t) => {
	clock(t);
	const child = fallbackDelegate("beta/other-model");
	await child.run("error", THROTTLE);
	assert.deepEqual(child.modelSets, ["beta/other-model"]);
	assert.equal(child.continuations.length, 1);
	assert.equal(marks()[0].clearsAt, START + 1000);
});

test("quota exhaustion and unknown or long throttle resets never schedule another same-model run", async (t) => {
	clock(t);
	const failures: RunFailure[] = [
		{ ...THROTTLE, errorMessage: GO_LIMIT },
		{ ...THROTTLE, errorMessage: '429: {"code":"insufficient_quota"}' },
		{ ...THROTTLE, errorMessage: "429: account quota exhausted" },
		{ ...THROTTLE, response: { status: 429, headers: { "retry-after": "1", "x-should-retry": "false" } } },
		{ ...THROTTLE, response: undefined },
		{ ...THROTTLE, response: { status: 429, headers: { "retry-after": "31" } } },
	];
	for (const failure of failures) {
		const child = fallbackDelegate("");
		await child.run("error", failure);
		assert.equal(child.continuations.length, 0);
		assert.equal(child.shutdowns(), 1);
		await child.shutdown();
	}
});

test("auth, refusal and permission errors cannot trigger recovery through availability wording", async (t) => {
	clock(t);
	for (const errorMessage of [
		"401: credentials unavailable",
		"403: service unavailable",
		"429: policy refusal",
		"429: invalid_api_key",
	]) {
		const child = fallbackDelegate("beta/other-model");
		await child.run("error", { ...THROTTLE, errorMessage });
		assert.equal(child.continuations.length, 0);
		assert.deepEqual(marks(), []);
		await child.shutdown();
	}
});

test("a usage limit mid-run moves to the next usable, unmarked fallback and continues the session", async (t) => {
	clock(t);
	const delegate = fallbackDelegate("opencode-go/paid,nowhere/model,beta/other-model,alpha/deep-model");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	// opencode-go/paid is now marked and nowhere/model is unknown, so both are passed over.
	assert.deepEqual(delegate.modelSets, ["beta/other-model"]);
	assert.equal(delegate.continuations.length, 1);
	assert.match(
		String(delegate.continuations[0].entries?.[0].content),
		/opencode-go\/paid hit a usage limit, so this session switched to beta\/other-model/,
	);
	assert.equal(delegate.shutdowns(), 0);
	await delegate.run("completed");
	assert.equal(delegate.shutdowns(), 1);
});

test("each fallback is tried once; with none left the failed run settles and exits", async (t) => {
	clock(t);
	const delegate = fallbackDelegate("beta/other-model");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	await delegate.run("error", {
		errorMessage: '429: {"type":"rate_limit_error"}',
		provider: "beta",
		model: "other-model",
	});
	assert.deepEqual(delegate.modelSets, ["beta/other-model"]);
	assert.equal(delegate.continuations.length, 1);
	assert.equal(delegate.shutdowns(), 1);
});

test("an unavailable endpoint mid-run moves to the fallback without marking the provider", async (t) => {
	clock(t);
	const delegate = fallbackDelegate("beta/other-model");
	await delegate.start();
	await delegate.run("error", {
		errorMessage: "429: Endpoint is unavailable",
		provider: "opencode-go",
		model: "paid",
	});
	assert.deepEqual(delegate.modelSets, ["beta/other-model"]);
	assert.match(
		String(delegate.continuations[0].entries?.[0].content),
		/opencode-go\/paid was unavailable \(429: Endpoint is unavailable\), so this session switched to beta\/other-model/,
	);
	assert.deepEqual(marks(), []);
	assert.equal(delegate.shutdowns(), 0);
});

// Fallback entries that are not an exact provider/id resolve as Pi resolves --model: one model each.

const SONNET = [{ provider: "anthropic", id: "claude-sonnet-4", name: "Claude Sonnet 4" }];

/** A delegate whose launch passed `fallbackEnv`, with a Claude model in the registry too. */
function patternDelegate(fallbackEnv: string) {
	const delegate = session({
		parentEnv: "parent-x",
		parent: "delegation-1",
		autoExitEnv: "1",
		fallbackEnv,
		extraModels: [...EXTRA, ...SONNET],
	});
	delete process.env.PI_DELEGATE_PARENT;
	delete process.env.PI_DELEGATE_FALLBACK;
	return delegate;
}

const switchedTo = (delegate: ReturnType<typeof session>, index = 0) =>
	String(delegate.continuations[index]?.entries?.[0].content);

test("a bare alias in fallback resolves to the model Pi would pick for it after a usage limit", async (t) => {
	clock(t);
	const delegate = patternDelegate("sonnet");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	assert.deepEqual(delegate.modelSets, ["anthropic/claude-sonnet-4"]);
	assert.match(switchedTo(delegate), /so this session switched to anthropic\/claude-sonnet-4\./);
	assert.equal(delegate.shutdowns(), 0);
});

test("a bare id resolves to its one model, and a second limit there moves on to the next entry", async (t) => {
	clock(t);
	const delegate = patternDelegate("deep-model,beta/other-model");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	assert.deepEqual(delegate.modelSets, ["alpha/deep-model"]);
	const unavailable = "429: Endpoint is unavailable";
	await delegate.run("error", { errorMessage: unavailable, provider: "alpha", model: "deep-model" });
	// One model per entry: alpha's other model is not tried, the next entry is.
	assert.deepEqual(delegate.modelSets, ["alpha/deep-model", "beta/other-model"]);
	assert.match(
		switchedTo(delegate, 1),
		/alpha\/deep-model was unavailable .*, so this session switched to beta\/other-model\./,
	);
});

test("a * pattern that reaches a delegate's fallback list anyway is not expanded: it matches no model", async (t) => {
	clock(t);
	const delegate = patternDelegate("alpha/*,beta/other-model");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	assert.deepEqual(delegate.modelSets, ["beta/other-model"]);
});

test("fallback entries keep their order whatever form they take, and a marked one is passed over", async (t) => {
	clock(t);
	const now = Date.now();
	const mark = { reason: "limit", recordedAt: now, clearsAt: now + 3_600_000, source: "reactive", hits: 1 };
	writeFileSync(FILE, JSON.stringify([{ ...mark, scope: "alpha/fast-model", delegations: [] }]));
	const delegate = patternDelegate("nowhere/model,alpha/fast-model,deep-model,sonnet");
	await delegate.start();
	await delegate.run("error", { errorMessage: GO_LIMIT, provider: "opencode-go", model: "paid" });
	assert.deepEqual(delegate.modelSets, ["alpha/deep-model"]);
	await delegate.run("error", {
		errorMessage: '429: {"type":"rate_limit_error"}',
		provider: "alpha",
		model: "deep-model",
	});
	assert.deepEqual(delegate.modelSets, ["alpha/deep-model", "anthropic/claude-sonnet-4"]);
});

test("a failure that is not a usage limit, or a stopped run, never moves to a fallback", async (t) => {
	clock(t);
	const failed = fallbackDelegate("beta/other-model");
	await failed.start();
	await failed.run("error", { errorMessage: "400: bad request", provider: "opencode-go", model: "paid" });
	const stopped = fallbackDelegate("beta/other-model");
	await stopped.start();
	await stopped.run("stopped");
	assert.deepEqual([...failed.modelSets, ...stopped.modelSets], []);
	assert.deepEqual([...failed.continuations, ...stopped.continuations], []);
});

// Seeing marks: the result line and delegation_status

/** The `failed` or `done` reply the mailbox would deliver for the parent's first delegation. */
function reply(s: ReturnType<typeof parent>, status: string) {
	const requestId = (s.sendCalls[0].envelope as { id: string }).id;
	const id = (s.entries[0].data as { id: string }).id;
	return {
		envelope: {
			id: `reply-${status}`,
			from: id,
			to: s.parent,
			in_reply_to: [requestId],
			status,
			ts: "",
			body: "the answer",
		},
		path: "/mail/cur/reply.json",
		requests: [],
		handled: false,
	};
}

/** The delegation id of the parent's first delegation. */
const firstId = (s: ReturnType<typeof parent>) => (s.entries[0].data as { id: string }).id;

const resultOf = (s: ReturnType<typeof parent>) =>
	String(
		s.sent.find((m) => (m.message as { details?: { kind?: string } }).details?.kind === "result")?.message.content,
	);

async function sdkChild(t: TestContext, beforeStart?: () => void) {
	const p = parent();
	await p.delegate("plain t");
	const model = fauxProvider({ provider: "alpha", models: [{ id: "fast-model" }], tokensPerSecond: 0 });
	const settingsManager = SettingsManager.inMemory({ retry: { enabled: true, maxRetries: 1, baseDelayMs: 1 } });
	const resourceLoader = new DefaultResourceLoader({
		cwd: root,
		agentDir,
		settingsManager,
		noExtensions: true,
		noSkills: true,
		noPromptTemplates: true,
		noThemes: true,
		noContextFiles: true,
		extensionFactories: [
			(pi) => {
				if (beforeStart) pi.on("agent_start", beforeStart);
				register(pi, new MemoryHost());
			},
		],
	});
	await resourceLoader.reload();
	const { session: child } = await createAgentSession({
		cwd: root,
		agentDir,
		resourceLoader,
		settingsManager,
		model: model.getModel(),
		sessionManager: SessionManager.create(root, sessionDir, { id: firstId(p) }),
	});
	t.after(async () => {
		await child.extensionRunner.emit({ type: "session_shutdown", reason: "quit" });
		child.dispose();
	});
	child.modelRuntime.registerNativeProvider(model.provider);
	await child.bindExtensions({});
	return { child, p, model };
}

test("Pi recovers a throttled delegate in place with the prior tool result and reports one reset retry", async (t) => {
	const { child, p, model } = await sdkChild(t);
	writeFileSync(join(root, "notes.txt"), "unique evidence");
	const throttled = fauxAssistantMessage("uncommitted draft", {
		stopReason: "error",
		errorMessage: "429: rate limit exceeded. Resets in 20ms.",
	});
	let resumed = "";
	model.setResponses([
		fauxAssistantMessage(fauxToolCall("read", { path: "notes.txt" }), { stopReason: "toolUse" }),
		throttled,
		throttled,
		({ messages }) => {
			resumed = JSON.stringify(messages);
			return fauxAssistantMessage("finished");
		},
	]);
	await child.prompt("Read the note");
	assert.equal(child.getLastAssistantText(), "finished");
	assert.match(resumed, /unique evidence/);
	assert.doesNotMatch(resumed, /uncommitted draft/);
	assert.equal(child.messages.filter((message) => message.role === "toolResult").length, 1);
	assert.equal(marks()[0].hits, 1);
	p.scan.queue.push(reply(p, "done"));
	p.events.emit("message:scan", {});
	assert.match(resultOf(p), /Retried alpha\/fast-model after waiting/);
	assert.doesNotMatch(resultOf(p), /fallback/);
});

test("stopping a delegate interrupts its reset wait", { timeout: 5000 }, async (t) => {
	let starts = 0;
	const waiting = Promise.withResolvers<void>();
	const { child, model } = await sdkChild(t, () => {
		if (++starts === 3) waiting.resolve();
	});
	const throttled = fauxAssistantMessage("", {
		stopReason: "error",
		errorMessage: "429: rate limit exceeded. Resets in 30s.",
	});
	model.setResponses([throttled, throttled, fauxAssistantMessage("unexpected result")]);
	const running = child.prompt("Do the work");
	await Promise.race([waiting.promise, running]);
	assert.equal(starts, 3);
	await child.abort();
	await running;
	assert.notEqual(child.getLastAssistantText(), "unexpected result");
});

test("a failed reply from a delegate that hit a usage limit carries the limit line after Status", async (t) => {
	clock(t);
	const p = parent();
	await p.start();
	await p.delegate("plain t");
	await fail(GO_LIMIT, "paid", firstId(p));
	p.scan.queue.push(reply(p, "failed"));
	p.events.emit("message:scan", {});
	const lines = resultOf(p).split("\n");
	assert.match(lines[0], / · failed$/);
	assert.equal(lines[1], "usage: tokens not recorded by the provider, 0.0s");
	assert.equal(
		lines[2],
		"Usage limit: the delegate hit a usage limit on provider opencode-go; it is marked until 2026-10-03T12:05:00.000Z and later delegations skip it.",
	);
});

test("a done reply and a usage mark alone do not prove a fallback", async (t) => {
	clock(t);
	const p = parent();
	await p.start();
	await p.delegate("plain t");
	await fail(GO_LIMIT, "paid", firstId(p));
	p.scan.queue.push(reply(p, "done"));
	p.events.emit("message:scan", {});
	const lines = resultOf(p).split("\n");
	assert.match(lines[0], / · done$/);
	assert.match(lines[2], /Usage limit: .*provider opencode-go/);
	assert.doesNotMatch(resultOf(p), /fallback/);
});

test("a failed reply with no matching mark has no limit line", async (t) => {
	clock(t);
	const p = parent();
	await p.start();
	await p.delegate("plain t");
	await fail(GO_LIMIT, "paid", "someone-else");
	p.scan.queue.push(reply(p, "failed"));
	p.events.emit("message:scan", {});
	const requestId = (p.sendCalls[0].envelope as { id: string }).id;
	assert.equal(
		resultOf(p),
		[
			`[delegate] plain ${firstId(p)} · failed`,
			"usage: tokens not recorded by the provider, 0.0s",
			`[delegate] The task ${requestId} has no copy in sent/; only its id is known.`,
			"",
			"the answer",
		].join("\n"),
	);
});

test("a failed reply after the mark expired says it was marked, not that it is", async (t) => {
	const tick = clock(t);
	const p = parent();
	await p.start();
	await p.delegate("plain t");
	await fail(GO_LIMIT, "paid", firstId(p));
	tick(10 * 60_000); // past clearsAt (5 min), well inside the 24 h history window
	p.scan.queue.push(reply(p, "failed"));
	p.events.emit("message:scan", {});
	const lines = resultOf(p).split("\n");
	assert.match(lines[0], / · failed$/);
	assert.equal(lines[1], "usage: tokens not recorded by the provider, 600.0s");
	assert.equal(
		lines[2],
		"Usage limit: the delegate hit a usage limit on provider opencode-go; it was marked until 2026-10-03T12:05:00.000Z.",
	);
});

test("delegation_status lists active marks, in the details too, until they clear", async (t) => {
	const tick = clock(t);
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	const result = await p.toolCall("delegation_status", {});
	assert.match(
		result.content[0].text,
		/^No delegations are recorded in this session\.\n\nUsage-limit marks:\n- opencode-go \(reactive\) until 2026-10-03T12:05:00\.000Z: 429: .*GoUsageLimitError/s,
	);
	assert.deepEqual((result.details as { marks: unknown[] }).marks, [
		{ scope: "opencode-go", source: "reactive", reason: GO_LIMIT, clearsAt: "2026-10-03T12:05:00.000Z" },
	]);
	tick(5 * 60_000);
	const after = await p.toolCall("delegation_status", {});
	assert.equal(after.content[0].text, "No delegations are recorded in this session.");
	assert.deepEqual((after.details as { marks: unknown[] }).marks, []);
});

const GO_MARK = "opencode-go";

test("/delegate-clear <provider> removes the mark and the next delegation launches", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	await fail(GO_LIMIT, "space-free", "delegation-2");
	const p = parent();
	await p.start();
	await p.command("delegate-clear", GO_MARK);
	assert.deepEqual(p.notes.slice(-1), ["delegate-clear: cleared opencode-go, opencode-go/space-free."]);
	assert.deepEqual(marks(), []);
	await p.delegate("paid t");
	assert.deepEqual(p.errors, []);
});

test("/delegate-clear provider/model clears the model and its provider mark, not siblings", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	await fail(GO_LIMIT, "space-free", "delegation-2");
	const p = parent();
	await p.start();
	await p.command("delegate-clear", "opencode-go/space-free");
	assert.deepEqual(p.notes.slice(-1), ["delegate-clear: cleared opencode-go, opencode-go/space-free."]);
	await fail('429: {"type":"FreeUsageLimitError"}', "zero", "delegation-3");
	await p.command("delegate-clear", "opencode-go/paid");
	assert.deepEqual(
		marks().map((m) => m.scope),
		["opencode-go/zero"],
	);
});

test("/delegate-clear opencode does not clear opencode-go", async (t) => {
	clock(t);
	const mark = (scope: string) => ({
		scope,
		reason: GO_LIMIT,
		recordedAt: START,
		clearsAt: START + 5 * 60_000,
		source: "reactive",
		hits: 1,
		delegations: [],
	});
	writeFileSync(FILE, JSON.stringify([mark("opencode"), mark("opencode/m"), mark("opencode-go")]));
	const p = parent();
	await p.start();
	await p.command("delegate-clear", "opencode");
	assert.deepEqual(p.notes.slice(-1), ["delegate-clear: cleared opencode, opencode/m."]);
	assert.deepEqual(
		marks().map((m) => m.scope),
		["opencode-go"],
	);
	await p.delegate("paid t");
	assert.match(p.errors.join("\n"), /opencode-go\/paid is usage-limited/);
});

test("/delegate-clear all removes every mark", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	await fail(GO_LIMIT, "plain", "delegation-2");
	const p = parent();
	await p.start();
	await p.command("delegate-clear", "all");
	assert.deepEqual(marks(), []);
});

test("/delegate-clear with nothing or nonsense changes nothing and lists the marks", async (t) => {
	clock(t);
	const p = parent();
	await p.start();
	await p.command("delegate-clear", "");
	assert.deepEqual(p.notes.slice(-1), ["delegate-clear: no usage-limit marks are active."]);
	await fail(GO_LIMIT);
	const before = readFileSync(FILE, "utf8");
	await p.command("delegate-clear", "nonsense");
	await p.command("delegate-clear");
	assert.equal(readFileSync(FILE, "utf8"), before);
	assert.deepEqual(p.notes.slice(-2), [
		'delegate-clear: no active mark matches "nonsense". Active marks: opencode-go until 2026-10-03T12:05:00.000Z. Use all, a provider or provider/model.',
		"delegate-clear: name a mark to clear. Active marks: opencode-go until 2026-10-03T12:05:00.000Z. Use all, a provider or provider/model.",
	]);
});

test("a hit after a clear starts at 5 minutes, not an escalated cooldown", async (t) => {
	const tick = clock(t);
	await fail(GO_LIMIT);
	tick(5 * 60_000);
	await fail(GO_LIMIT, "paid", "delegation-2");
	assert.equal(marks()[0].hits, 2);
	const p = parent();
	await p.start();
	await p.command("delegate-clear", GO_MARK);
	await fail(GO_LIMIT, "paid", "delegation-3");
	assert.equal(marks()[0].hits, 1);
	assert.equal(marks()[0].clearsAt, Date.now() + 5 * 60_000);
});

test("/delegate-clear completes all and the active scopes, including in a delegate", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	const p = parent();
	await p.start();
	const complete = (prefix: string) => p.completionsFor("delegate-clear", prefix);
	assert.deepEqual(
		(await complete(""))?.map((c) => c.value),
		["all", GO_MARK],
	);
	assert.deepEqual(
		(await complete("op"))?.map((c) => c.value),
		[GO_MARK],
	);
	assert.equal(await complete("zz"), null);
	const child = session({ parentEnv: "parent-x", parent: "delegation-9" });
	await child.start();
	delete process.env.PI_DELEGATE_PARENT;
	assert.ok(child.commands().includes("delegate-clear"));
	assert.ok(p.commands().includes("delegate-clear"));
});

// --- Proactive OpenCode Go check (ticket 07), through the fake usage client.

const RESET = START + 3 * 3_600_000;
const withUsage = (usage = new FakeUsage()) => ({ usage, p: memorySession({ extraModels: EXTRA, usage }) });
const call = (p: ReturnType<typeof session>, agent: string) => p.toolCall("delegate", { agent, task: "t" });

test("a Go window at 100% launches on the fallback and records a proactive mark", async (t) => {
	clock(t);
	writeAgent("fb", agentFile({ ...AGENT, model: "opencode-go/paid", fallback: "alpha/fast-model" }));
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("5h", 100, RESET), win("wk", 10)] };
	await p.start();
	const result = await call(p, "fb");
	assert.match(result.content[0].text, /Used fallback alpha\/fast-model because opencode-go\/paid is usage-limited/);
	assert.deepEqual(
		marks().map((m) => [m.scope, m.clearsAt]),
		[["opencode-go", RESET]],
	);
	const status = await p.toolCall("delegation_status", {});
	assert.match(
		status.content[0].text,
		/opencode-go \(proactive\) until 2026-10-03T15:00:00\.000Z: Go 5h window at 100%/,
	);
});

test("a rate-limited Go window blocks; with no fallback the launch is refused", async (t) => {
	clock(t);
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("wk", null, null, true)] };
	await p.start();
	await assert.rejects(call(p, "paid"), /opencode-go\/paid is usage-limited .*Go wk window rate-limited/s);
	assert.equal(marks()[0].clearsAt, START + 5 * 60_000); // no reset time: the cooldown
	assert.equal(marks()[0].source, "proactive");
});

test("Go windows below 100% let the agent's model launch", async (t) => {
	clock(t);
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("5h", 99, RESET), win("wk", 40), win("mo", 0)] };
	await p.start();
	assert.match((await call(p, "paid")).content[0].text, /\(opencode-go\/paid,/);
	assert.deepEqual(marks(), []);
});

test("free Go models and other providers never trigger a read", async (t) => {
	clock(t);
	const { usage, p } = withUsage();
	await p.start();
	await call(p, "free");
	await call(p, "zero");
	await call(p, "plain");
	assert.equal(usage.calls.length, 0);
});

test("readings are reused for 60 seconds, then read again", async (t) => {
	const tick = clock(t);
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("5h", 10)] };
	await p.start();
	await call(p, "paid");
	tick(59_000);
	await call(p, "paid");
	assert.equal(usage.calls.length, 1);
	tick(2_000);
	await call(p, "paid");
	assert.equal(usage.calls.length, 2);
	assert.equal(usage.calls[0].key, "fake-key-opencode-go");
});

test("a candidate that already has an active mark is skipped without a read", async (t) => {
	clock(t);
	await fail(GO_LIMIT);
	const { usage, p } = withUsage();
	await p.start();
	await assert.rejects(call(p, "paid"), /usage-limited/);
	assert.equal(usage.calls.length, 0);
});

test("a failed reading fails open, says so in the result and the notice, and shows in delegation_status", async (t) => {
	clock(t);
	const { usage, p } = withUsage();
	usage.go = { ok: false, reason: "HTTP 503" };
	await p.start();
	const result = await call(p, "paid");
	const line = "Could not read opencode-go quota: HTTP 503; launched without a proactive check.";
	assert.ok(result.content[0].text.includes(line));
	await p.delegate("paid t");
	assert.ok(p.notes.at(-1)?.includes(line));
	assert.equal(p.host.started.length, 2);
	const status = await p.toolCall("delegation_status", {});
	assert.match(
		status.content[0].text,
		/Usage-limit marks:\n- could not read opencode-go quota at 2026-10-03T12:00:00\.000Z: HTTP 503/,
	);
	assert.deepEqual((status.details as { readingErrors: unknown }).readingErrors, [
		{ provider: "opencode-go", reason: "HTTP 503", at: "2026-10-03T12:00:00.000Z" },
	]);
	assert.deepEqual((status.details as { marks: unknown }).marks, []);
});

test("a mark file that cannot be written still blocks this launch and never throws", async (t) => {
	clock(t);
	rmSync(FILE);
	mkdirSync(FILE); // a directory where the marks file belongs: reads and writes fail
	t.after(() => rmSync(FILE, { recursive: true }));
	writeAgent("fb", agentFile({ ...AGENT, model: "opencode-go/paid", fallback: "alpha/fast-model" }));
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("5h", 100, RESET)] };
	await p.start();
	const result = await call(p, "fb");
	assert.match(result.content[0].text, /Used fallback alpha\/fast-model because opencode-go\/paid is usage-limited/);
	await assert.rejects(call(p, "paid"), /opencode-go\/paid is usage-limited/);
});

test("a later successful reading clears the provider's reading error", async (t) => {
	const tick = clock(t);
	const { usage, p } = withUsage();
	usage.go = { ok: false, reason: "HTTP 503" };
	await p.start();
	await call(p, "paid");
	usage.go = { ok: true, windows: [win("5h", 10)] };
	tick(61_000);
	await call(p, "paid");
	const status = await p.toolCall("delegation_status", {});
	assert.deepEqual((status.details as { readingErrors: unknown }).readingErrors, []);
	assert.doesNotMatch(status.content[0].text, /could not read/);
});

test("/delegate-clear drops the cached reading, so the next launch reads afresh", async (t) => {
	const tick = clock(t);
	writeAgent("fb", agentFile({ ...AGENT, model: "opencode-go/paid", fallback: "alpha/fast-model" }));
	const { usage, p } = withUsage();
	usage.go = { ok: true, windows: [win("5h", 100, RESET)] };
	await p.start();
	await call(p, "fb");
	assert.equal(marks()[0].source, "proactive");
	await p.command("delegate-clear", GO_MARK);
	usage.go = { ok: true, windows: [win("5h", 20)] };
	tick(5_000);
	assert.match((await call(p, "fb")).content[0].text, /\(opencode-go\/paid,/);
	assert.equal(usage.calls.length, 2);
	assert.deepEqual(marks(), []);
});

const CLAUDE_EXTRA = [
	{ provider: "anthropic", id: "claude-opus-4" },
	{ provider: "anthropic", id: "claude-sonnet-4" },
];
const OAUTH = ["anthropic/claude-opus-4", "anthropic/claude-sonnet-4"];
const claudeSession = (oauth = OAUTH) => {
	const usage = new FakeUsage();
	return { usage, p: memorySession({ extraModels: CLAUDE_EXTRA, oauth, usage }) };
};
const cache = (over: Partial<Extract<ClaudeReading, { ok: true }>> = {}): ClaudeReading => ({
	ok: true,
	fiveHour: win("5h", 10),
	sevenDay: win("7d", 10),
	scoped: null,
	fetchedAt: START,
	...over,
});

test("a Claude 5h window at 100% skips an OAuth candidate for its fallback, with a provider mark", async (t) => {
	clock(t);
	writeAgent("cl", agentFile({ ...AGENT, model: "anthropic/claude-opus-4", fallback: "alpha/fast-model" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ fiveHour: win("5h", 100, RESET) });
	await p.start();
	const result = await call(p, "cl");
	assert.match(
		result.content[0].text,
		/Used fallback alpha\/fast-model because anthropic\/claude-opus-4 is usage-limited/,
	);
	assert.deepEqual(
		marks().map((m) => [m.scope, m.clearsAt, m.source]),
		[["anthropic", RESET, "proactive"]],
	);
});

test("a Claude window at 100% whose reset has passed is stale: the launch goes ahead, no mark", async (t) => {
	clock(t);
	writeAgent("cl", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ fiveHour: win("5h", 100, START - 1000) });
	await p.start();
	await call(p, "cl");
	assert.equal(p.host.started.length, 1);
	assert.deepEqual(marks(), []);
});

test("a scoped Opus week at 100% blocks only the Opus candidate", async (t) => {
	clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	writeAgent("sonnet", agentFile({ ...AGENT, model: "anthropic/claude-sonnet-4" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ scoped: win("Opus", 100, RESET) });
	await p.start();
	await assert.rejects(call(p, "opus"), /anthropic\/claude-opus-4 is usage-limited \(model anthropic\/claude-opus-4\)/);
	assert.deepEqual(
		marks().map((m) => m.scope),
		["anthropic/claude-opus-4"],
	);
	await call(p, "sonnet");
	assert.equal(p.host.started.length, 1);
});

test("a non-OAuth anthropic candidate makes no cache read", async (t) => {
	clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession([]);
	usage.claude = cache({ fiveHour: win("5h", 100, RESET) });
	await p.start();
	await call(p, "opus");
	assert.equal(usage.claudeReads, 0);
	assert.equal(usage.claudeRefreshes, 0);
	assert.deepEqual(marks(), []);
});

test("a stale cache starts one background refresh per 5 minutes and the launch does not wait", async (t) => {
	const tick = clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ fetchedAt: START - 6 * 60_000 });
	await p.start();
	await call(p, "opus");
	assert.equal(usage.claudeRefreshes, 1);
	tick(4 * 60_000);
	await call(p, "opus");
	assert.equal(usage.claudeRefreshes, 1);
	tick(60_000);
	await call(p, "opus");
	assert.equal(usage.claudeRefreshes, 2);
	tick(10 * 60_000);
	usage.claude = cache({ fetchedAt: Date.now() });
	await call(p, "opus");
	assert.equal(usage.claudeRefreshes, 2);
});

test("a refresh that throws never blocks a launch", async (t) => {
	clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ fetchedAt: null });
	usage.refreshClaude = () => {
		throw new Error("boom");
	};
	await p.start();
	await call(p, "opus");
	assert.equal(p.host.started.length, 1);
});

test("a missing Claude cache fails open and shows as a reading error", async (t) => {
	clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession();
	usage.claude = { ok: false, reason: "cache unreadable: ENOENT" };
	await p.start();
	const result = await call(p, "opus");
	assert.ok(
		result.content[0].text.includes(
			"Could not read anthropic quota: cache unreadable: ENOENT; launched without a proactive check.",
		),
	);
	const status = await p.toolCall("delegation_status", {});
	assert.deepEqual((status.details as { readingErrors: unknown }).readingErrors, [
		{ provider: "anthropic", reason: "cache unreadable: ENOENT", at: "2026-10-03T12:00:00.000Z" },
	]);
});

// --- Early clearing (ticket 09): a re-check clears a mark only after the quota reset since it.

const H = 3_600_000;
/** A Go reading whose 5h window began `agoMs` before now (so it resets 5h after that). */
const goCycle = (agoMs: number, percent = 10) => ({
	ok: true as const,
	windows: [
		win("5h", percent, START + 6 * H - agoMs + 5 * H, false, 5 * H),
		win("wk", 10, START + 6 * H + 3 * 24 * H, false, 7 * 24 * H),
	],
});
const CLEARED = "Cleared the usage-limit mark on opencode-go: its quota has reset since the mark was recorded.";

async function markedGo(t: TestContext) {
	const tick = clock(t);
	writeAgent("fb", agentFile({ ...AGENT, model: "opencode-go/paid", fallback: "alpha/fast-model" }));
	await fail(`${GO_LIMIT} try again in 10 hours`);
	tick(6 * H);
	const { usage, p } = withUsage();
	await p.start();
	return { usage, p, tick };
}

test("a reading whose window began after the mark clears it and launches on the agent's model", async (t) => {
	const { usage, p } = await markedGo(t);
	usage.go = goCycle(1 * H);
	const result = await call(p, "fb");
	assert.ok(result.content[0].text.includes(CLEARED));
	assert.ok(!result.content[0].text.includes("Used fallback"));
	assert.deepEqual(marks(), []);
	assert.equal(p.host.started.length, 1);
});

test("a window cycle that began before the mark leaves it and uses the fallback", async (t) => {
	const { usage, p } = await markedGo(t);
	usage.go = goCycle(6 * H + 30 * 60_000);
	const result = await call(p, "fb");
	assert.match(result.content[0].text, /Used fallback alpha\/fast-model/);
	assert.ok(!result.content[0].text.includes("Cleared"));
	assert.equal(marks().length, 1);
});

test("headroom without a reset time leaves the mark", async (t) => {
	const { usage, p } = await markedGo(t);
	usage.go = { ok: true, windows: [win("5h", 10), win("wk", 10)] };
	const result = await call(p, "fb");
	assert.match(result.content[0].text, /Used fallback/);
	assert.equal(marks().length, 1);
});

test("a reset window does not clear the mark while another window is at 100%", async (t) => {
	const { usage, p } = await markedGo(t);
	const reading = goCycle(1 * H);
	usage.go = { ok: true, windows: [reading.windows[0], win("wk", 100, START + 7 * H, false, 7 * 24 * H)] };
	await call(p, "fb");
	assert.equal(marks().length, 1);
});

test("launches within 10 minutes make one re-check; a later one makes another", async (t) => {
	const { usage, p, tick } = await markedGo(t);
	usage.go = goCycle(6 * H + 30 * 60_000);
	await call(p, "fb");
	tick(2 * 60_000);
	await call(p, "fb");
	assert.equal(usage.calls.length, 1);
	tick(9 * 60_000);
	await call(p, "fb");
	assert.equal(usage.calls.length, 2);
});

test("a failed re-check keeps the mark, shows the error, and adds no fail-open note", async (t) => {
	const { usage, p } = await markedGo(t);
	usage.go = { ok: false, reason: "HTTP 503" };
	const result = await call(p, "fb");
	assert.match(result.content[0].text, /Used fallback/);
	assert.ok(!result.content[0].text.includes("Could not read"));
	assert.equal(marks().length, 1);
	const status = await p.toolCall("delegation_status", {});
	assert.deepEqual((status.details as { readingErrors: unknown }).readingErrors, [
		{ provider: "opencode-go", reason: "HTTP 503", at: new Date(START + 6 * H).toISOString() },
	]);
});

test("a model-scoped Claude mark is cleared only by its scoped window resetting", async (t) => {
	const tick = clock(t);
	writeAgent("opus", agentFile({ ...AGENT, model: "anthropic/claude-opus-4" }));
	const { usage, p } = claudeSession();
	usage.claude = cache({ scoped: win("Opus", 100, START + 12 * H, false, 7 * 24 * H) });
	await p.start();
	await assert.rejects(call(p, "opus"), /usage-limited/);
	tick(6 * H);
	const now = START + 6 * H;
	// Only the 5h window reset: the scoped mark stays.
	usage.claude = cache({
		fetchedAt: now,
		fiveHour: win("5h", 5, now + 4 * H, false, 5 * H),
		scoped: win("Opus", 50, now + 24 * H, false, 7 * 24 * H),
	});
	await assert.rejects(call(p, "opus"), /usage-limited/);
	assert.equal(marks().length, 1);
	tick(11 * 60_000);
	const later = now + 11 * 60_000;
	usage.claude = cache({
		fetchedAt: later,
		scoped: win("Opus", 5, later + 7 * 24 * H - H, false, 7 * 24 * H),
	});
	const result = await call(p, "opus");
	assert.ok(result.content[0].text.includes("Cleared the usage-limit mark on anthropic/claude-opus-4:"));
	assert.deepEqual(marks(), []);
});

test("Antigravity real quota errors retain their stated compound reset delay", () => {
	assert.deepEqual(classify("⚠ RESOURCE_EXHAUSTED (code 429): Individual quota reached. Resets in 1h11m59s.", START), {
		resetAt: START + 4_319_000,
	});
	assert.ok(classify('RESOURCE_EXHAUSTED: {"reason":"QUOTA_EXHAUSTED"}', START));
	assert.equal(classify("429: RESOURCE_EXHAUSTED: Resource has been exhausted (e.g. check quota).", START), undefined);
});

test("Google AI Ultra monthly allowance errors classify with day/hour reset delays and mark the whole provider", async (t) => {
	clock(t);
	const DAY = 24 * 60 * 60_000;
	const HOUR = 60 * 60_000;
	const MIN = 60_000;
	assert.deepEqual(
		classify(
			"You've reached your monthly Google AI Ultra allowance in third-party apps. Resets in 12d 4h. Learn more: https://ai.dev/connect",
			START,
		),
		{ resetAt: START + 12 * DAY + 4 * HOUR },
	);
	assert.deepEqual(
		classify("Monthly Google AI Ultra allowance reached (resets in 5h 18m). Use a Gemini API key until then.", START),
		{ resetAt: START + 5 * HOUR + 18 * MIN },
	);

	const ultraModels = [
		{ provider: "google-ai-ultra", id: "gemini-4-neon", cost: { input: 0, output: 0 } },
		{ provider: "google-ai-ultra", id: "gemini-4-carbon", cost: { input: 0, output: 0 } },
	];
	writeAgent("ultra-carbon", agentFile({ ...AGENT, model: "google-ai-ultra/gemini-4-carbon" }));
	const delegate = session({ parentEnv: "parent-x", parent: "delegation-ultra", extraModels: ultraModels });
	delete process.env.PI_DELEGATE_PARENT;
	await delegate.start();
	await delegate.run("error", {
		errorMessage: "429 You've reached your monthly Google AI Ultra allowance in third-party apps. Resets in 12d 4h.",
		provider: "google-ai-ultra",
		model: "gemini-4-neon",
	});
	await delegate.shutdown();

	assert.equal(marks()[0].scope, "google-ai-ultra");
	assert.equal(marks()[0].clearsAt, START + 12 * DAY + 4 * HOUR);
	const p = memorySession({ extraModels: ultraModels });
	await p.start();
	await assert.rejects(
		p.toolCall("delegate", { agent: "ultra-carbon", task: "t" }),
		/google-ai-ultra\/gemini-4-carbon is usage-limited \(provider google-ai-ultra\)/,
	);
});

test("an Agy resource-exhausted error falls back without recording a quota mark", async (t) => {
	clock(t);
	for (const [provider, errorMessage] of [
		["agy-acp", "⚠ RESOURCE_EXHAUSTED (code 429): Resource has been exhausted (e.g. check quota)."],
		["agy-native", "⚠ RESOURCE_EXHAUSTED (code 429): Resource has been exhausted (e.g. check quota)."],
		["agy-native", "Antigravity rate limited: RESOURCE_EXHAUSTED (code 429): try again later."],
	]) {
		const delegate = fallbackDelegate("beta/other-model");
		await delegate.start();
		await delegate.run("error", { errorMessage, provider, model: "gemini-4-neon" });
		assert.deepEqual(delegate.modelSets, ["beta/other-model"], provider);
		assert.match(String(delegate.continuations[0].entries?.[0].content), /returned a resource-exhausted error/);
		assert.deepEqual(marks(), [], provider);
		assert.equal(delegate.shutdowns(), 0);
		await delegate.shutdown();
	}
});
