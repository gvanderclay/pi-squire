import { windowFields } from "./window-record.ts";
// Resuming an exited delegate: `delegation_resume` and `/delegate-resume`. The
// session file is a hand-written header (and assistant message); tmux and the
// mailbox are the harness's fakes.

import assert from "node:assert/strict";
import { appendFileSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { TestContext } from "node:test";
import { after, beforeEach, test } from "node:test";

import { MISSING_MAIL } from "../src/mail-preflight.ts";
import {
	agentDir,
	agentFile,
	cleanup,
	type Entry,
	resetRoot,
	root,
	session,
	sessionDir,
	type ToolResult,
	writeAgent,
} from "./harness.ts";

type Session = ReturnType<typeof session>;

const LIMITS = join(agentDir, "pi-squire-limits.json");

beforeEach(() => {
	resetRoot();
	mkdirSync(agentDir, { recursive: true });
	writeFileSync(LIMITS, "[]");
});
after(() => cleanup());

/** A delegation that started and whose window has since exited, with its session file written. */
type Exited = {
	s: Session;
	id: string;
	name: string;
	windowId: string;
	requestId: string;
	file: string;
	cwd: string;
};

const AGENT = { description: "Looks things up", model: "alpha/fast-model", thinking: "low" };

/**
 * Write a Pi session file: its header, then one assistant message from `model`
 * when given, carrying `usage` when given.
 */
function writeSession(file: string, id: string, cwd: string, model?: string, usage?: Usage): void {
	mkdirSync(sessionDir, { recursive: true });
	const header = { type: "session", version: 3, id, timestamp: "2026-10-26T00:00:00.000Z", cwd };
	const lines = [JSON.stringify(header)];
	if (model !== undefined) {
		const [provider, name] = model.split("/");
		const message = {
			role: "assistant",
			provider,
			model: name,
			content: [],
			...(usage === undefined ? {} : { usage }),
		};
		lines.push(JSON.stringify({ type: "message", id: "answer", parentId: null, message }));
	}
	writeFileSync(file, `${lines.join("\n")}\n`);
}

/** One assistant request's token counts, as Pi records them on a message. */
type Usage = { input: number; output: number; cacheRead: number; cacheWrite: number };

/**
 * Start a delegation through `/delegate`, write its session file and let its
 * window exit: `gone` removes the window, `exited` leaves it with a dead pane.
 */
async function exitedDelegate(
	options: {
		window?: "gone" | "exited" | "open";
		model?: string;
		usage?: Usage;
		fallback?: string;
		cwd?: string;
		autoExit?: boolean;
	} = {},
): Promise<Exited> {
	writeAgent(
		"scout",
		agentFile({
			...AGENT,
			...(options.fallback === undefined ? {} : { fallback: options.fallback }),
			...(options.autoExit === undefined ? {} : { auto_exit: String(options.autoExit) }),
		}),
	);
	const s = session();
	await s.start();
	await s.delegate("scout --label first look into it");
	const entry = s.entries[0].data as { id: string; windowId: string; windowName: string; requestId: string };
	const cwd = options.cwd ?? root;
	const file = join(sessionDir, `20261026T000000_${entry.id}.jsonl`);
	writeSession(file, entry.id, cwd, options.model, options.usage);
	if (options.window === "exited") s.tmux.exit(windowFields(entry).windowId);
	else if (options.window !== "open") s.tmux.windows.delete(windowFields(entry).windowId);
	return {
		s,
		id: entry.id,
		name: windowFields(entry).windowName,
		windowId: windowFields(entry).windowId,
		requestId: entry.requestId,
		file,
		cwd,
	};
}

const resume = (s: Session, params: Record<string, unknown>): Promise<ToolResult> =>
	s.toolCall("delegation_resume", params);

async function within<T>(promise: Promise<T>): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		return await Promise.race([
			promise,
			new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => reject(new Error("resume test operation did not settle")), 2000);
			}),
		]);
	} finally {
		if (timer) clearTimeout(timer);
	}
}

const resumeError = async (s: Session, params: Record<string, unknown>): Promise<string> => {
	try {
		await resume(s, params);
	} catch (err) {
		return (err as Error).message;
	}
	throw new Error("the resume was not refused");
};

/** The started records the session holds, in order. */
const starts = (s: Session) =>
	s.entries.filter((entry) => typeof entry.data.requestId === "string").map((entry) => entry.data);

/** A reply envelope as the mailbox emits it. */
function reply(s: Session, from: string, requestId: string, id = `reply-${requestId}`) {
	return {
		envelope: { id, from, to: s.parent, in_reply_to: [requestId], status: "done", ts: "", body: "the answer" },
		path: "/mail/cur/reply.json",
		requests: [],
		handled: false,
	};
}

const resultMessages = (s: Session) =>
	s.sent.filter((m) => (m.message as { details?: { kind?: string } }).details?.kind === "result");

test("the resume opens the session file with --session, never --session-id or --name", async () => {
	const d = await exitedDelegate();
	const launches: {
		args: string[];
		env: Record<string, string>;
		agent: string;
		cwd: string;
		toolCallId: string | undefined;
	}[] = [];
	d.s.events.on("session:launch", (payload) => launches.push(payload as (typeof launches)[number]));
	const result = await resume(d.s, { id: d.id, task: "now the second part" });
	const [, window] = d.s.tmux.opened;
	const { argv } = window;
	assert.equal(argv[argv.indexOf("--session") + 1], d.file);
	assert.ok(!argv.includes("--session-id"));
	assert.ok(!argv.includes("--name"));
	assert.equal(argv[argv.indexOf("--session-dir") + 1], sessionDir);
	assert.equal(argv[argv.indexOf("--model") + 1], "alpha/fast-model");
	assert.equal(argv[argv.indexOf("--thinking") + 1], "low");
	assert.ok(argv.includes("--no-approve"));
	assert.equal(window.name, d.name);
	assert.equal(window.cwd, realpathSync(d.cwd));
	assert.equal(window.env.PI_DELEGATE_PARENT, d.s.parent);
	assert.equal(window.env.PI_DELEGATE_AUTO_EXIT, "1");
	const prompt = argv[argv.indexOf("--append-system-prompt") + 1];
	assert.ok(prompt.endsWith("prompt.md"));
	assert.equal(launches.length, 1, "the resume emits session:launch");
	assert.deepEqual(Object.keys(launches[0]).sort(), [
		"agent",
		"args",
		"chain",
		"cwd",
		"depth",
		"env",
		"parent",
		"root",
		"toolCallId",
	]);
	assert.match(launches[0].toolCallId ?? "", /^call-\d+$/, "the resume passes its delegation_resume call id");
	assert.equal(launches[0].agent, "scout");
	assert.equal(launches[0].cwd, realpathSync(d.cwd));
	assert.match(result.content[0].text, new RegExp(`Resumed delegation ${d.id} as `));
	assert.doesNotMatch(result.content[0].text, /next turn|delegation_close/);
	assert.match(d.s.notes.join("\n"), /resumed .* as /);
});

test("resume ignores old fields and keeps recorded auto-exit unless the call overrides it", async () => {
	for (const autoExit of [undefined, true, false]) {
		const d = await exitedDelegate({ autoExit });
		const expected = autoExit ?? true;
		writeAgent(
			"scout",
			agentFile({
				...AGENT,
				auto_exit: String(!expected),
				"auto-exit": "invalid",
				extensions: "./missing.ts, ~/missing.ts",
			}),
		);
		const result = await resume(d.s, { id: d.id, task: "again" });
		assert.equal((result.structuredContent as { autoExit: boolean }).autoExit, expected);
		const window = d.s.tmux.opened[1];
		assert.equal(window.env.PI_DELEGATE_AUTO_EXIT, expected ? "1" : "0");
		assert.ok(!window.argv.includes("-e") && !window.argv.includes("--extension"), window.argv.join(" "));
		assert.deepEqual(d.s.warnings, []);
		d.s.tmux.windows.delete(windowFields(window).windowId);
		// The next resume continues the same Pi session and can override either boolean.
		const nextId = (result.structuredContent as { id: string }).id;
		const overridden = await resume(d.s, { id: nextId, task: "once more", auto_exit: !expected });
		assert.equal((overridden.structuredContent as { autoExit: boolean }).autoExit, !expected);
	}
});

test("resume still lets session:launch add extension arguments and environment", async () => {
	const d = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, extensions: "{ ignored: true }" }));
	d.s.events.on("session:launch", (payload) => {
		const launch = payload as { args: string[]; env: Record<string, string> };
		assert.ok(!launch.args.includes("-e"), "no frontmatter extension arguments");
		launch.args.push("-e", "/custom/resume.ts");
		launch.env.CUSTOM_LAUNCH = "resume";
	});
	await resume(d.s, { id: d.id, task: "again" });
	assert.deepEqual(d.s.tmux.opened[1].argv.slice(-2), ["-e", "/custom/resume.ts"]);
	assert.equal(d.s.tmux.opened[1].env.CUSTOM_LAUNCH, "resume");
	assert.deepEqual(d.s.warnings, []);
});

test("the new record has its own id, the old session id, and resumedFrom; mail goes to the session", async () => {
	const d = await exitedDelegate();
	const result = await resume(d.s, { id: d.id, task: "now the second part" });
	const details = result.structuredContent as { id: string; resumedFrom: string; outcome: string };
	assert.equal(details.outcome, "started");
	assert.equal(details.resumedFrom, d.id);
	assert.notEqual(details.id, d.id);
	const [, record] = starts(d.s);
	assert.equal(record.id, details.id);
	assert.equal(record.resumedFrom, d.id);
	assert.equal(record.sessionId, d.id);
	assert.equal(record.name, d.name);
	assert.equal(windowFields(record).windowName, d.name);
	assert.equal(d.s.sendCalls.at(-1)?.to, d.id);
	assert.equal(d.s.sendCalls.at(-1)?.body, "now the second part");
	assert.notEqual(record.requestId, d.requestId);
});

test("the resume mails the task only after its window opened, and a failed send kills that window", async () => {
	const d = await exitedDelegate();
	const openAtSend: number[] = [];
	d.s.events.on("message:send", (data) => {
		openAtSend.push(d.s.tmux.opened.length);
		(data as { error?: string }).error = "mailbox: refused";
	});
	const error = await resumeError(d.s, { id: d.id, task: "now the second part" });
	assert.match(error, /could not send the task to .*mailbox: refused/);
	assert.deepEqual(openAtSend, [2], "the resumed window was open when the task was sent");
	const [, window] = d.s.tmux.opened;
	assert.ok(d.s.tmux.killed.includes(windowFields(window).windowId), "the window with no task is killed");
	assert.equal(starts(d.s).length, 1, "no resumed delegation is recorded");
});

test("a failed send whose window cannot be closed keeps the mail error and names the window to close", async () => {
	const d = await exitedDelegate();
	d.s.events.on("message:send", (data) => {
		(data as { error?: string }).error = "mailbox: refused";
	});
	d.s.tmux.kill = () => Promise.reject(new Error("tmux kill-window failed"));
	const error = await resumeError(d.s, { id: d.id, task: "now the second part" });
	const [, window] = d.s.tmux.opened;
	const windowId = windowFields(window).windowId;
	assert.match(error, /could not send the task to .*mailbox: refused; /, "the mail error comes first and is kept");
	assert.ok(
		error.includes(
			`the delegate's tmux window ${windowId} in session ${window.session} could not be closed (tmux kill-window failed) and may still run Pi with no task`,
		),
		error,
	);
	assert.ok(error.includes(`close it yourself (tmux kill-window -t ${windowId})`), error);
	assert.ok(d.s.tmux.windows.has(windowId), "the refused close left the window");
	assert.equal(starts(d.s).length, 1, "no resumed delegation is recorded");
});

test("a failed send whose window already went reports only the mail error", async () => {
	const d = await exitedDelegate();
	d.s.events.on("message:send", (data) => {
		(data as { error?: string }).error = "mailbox: refused";
	});
	d.s.tmux.kill = async (windowId) => {
		d.s.tmux.windows.delete(windowId);
		throw new Error("tmux kill-window failed");
	};
	const error = await resumeError(d.s, { id: d.id, task: "now the second part" });
	assert.match(error, /could not send the task to .*mailbox: refused$/);
	assert.doesNotMatch(error, /could not be closed/);
});

test("a failed send whose close and recheck both fail still names the window", async () => {
	const d = await exitedDelegate();
	d.s.events.on("message:send", (data) => {
		(data as { error?: string }).error = "mailbox: refused";
		d.s.tmux.failList = "server gone";
	});
	d.s.tmux.kill = () => Promise.reject(new Error("tmux kill-window failed"));
	const error = await resumeError(d.s, { id: d.id, task: "now the second part" });
	assert.match(error, /mailbox: refused; the delegate's tmux window @\d+ .*could not be closed/);
});

test("a resumed delegation the poll had not yet seen go is never reported closed without a result", async (t: TestContext) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	// The window is gone but no tick has run, so the old record is still counted as running.
	const d = await exitedDelegate();
	await resume(d.s, { id: d.id, task: "carry on" });
	t.mock.timers.tick(5000);
	for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve));
	const gone = d.s.sent.filter((m) => /closed without a result/.test(String(m.message.content)));
	assert.deepEqual(gone, []);
	// A late reply to the old request still reaches the parent.
	d.s.events.emit("message:inbound", reply(d.s, d.id, d.requestId));
	assert.equal(resultMessages(d.s).length, 1);
});

test("the resumed run's reply, from the old session id, makes the new record done and not the old one", async () => {
	const d = await exitedDelegate();
	await resume(d.s, { id: d.id, task: "again" });
	const [, record] = starts(d.s) as { id: string; requestId: string }[];
	d.s.events.emit("message:inbound", reply(d.s, d.id, record.requestId));
	const [message] = resultMessages(d.s);
	assert.match(String(message.message.content), new RegExp(`${record.id} \\(resumed from ${d.id}\\) · done`));
	assert.equal((message.message as { details?: { sessionPath?: string } }).details?.sessionPath, d.file);
	const results = d.s.entries.filter((entry) => "result" in entry.data);
	assert.deepEqual(
		results.map((entry) => entry.data.id),
		[record.id],
	);
	const status = (await d.s.toolCall("delegation_status", {})).structuredContent as {
		delegations: { id: string; state: string; resumedFrom?: string }[];
	};
	const byId = Object.fromEntries(status.delegations.map((item) => [item.id, item]));
	assert.equal(byId[record.id].state, "done");
	assert.equal(byId[record.id].resumedFrom, d.id);
	assert.notEqual(byId[d.id].state, "done");
});

test("a late reply to the old request settles the old record only, also after a restore", async () => {
	const d = await exitedDelegate();
	await resume(d.s, { id: d.id, task: "again" });
	const [, record] = starts(d.s) as { id: string; requestId: string; windowId: string; windowName: string }[];
	await d.s.shutdown();
	const restored = session({ parent: d.s.parent, entries: structuredClone(d.s.entries) as Entry[] });
	restored.tmux.addWindow(windowFields(record).windowId, windowFields(record).windowName);
	await restored.start();
	restored.events.emit("message:inbound", reply(restored, d.id, d.requestId, "late"));
	assert.equal(resultMessages(restored).length, 1);
	const results = restored.entries.filter((entry) => "result" in entry.data && !("requestId" in entry.data));
	assert.deepEqual(
		results.map((entry) => entry.data.id),
		[d.id],
	);
	const status = (await restored.toolCall("delegation_status", { id: record.id })).structuredContent as {
		delegations: { state: string }[];
	};
	assert.equal(status.delegations[0].state, "running");
	// The restored resumed record still recognises its own reply.
	restored.events.emit("message:inbound", reply(restored, d.id, record.requestId, "second"));
	assert.equal(resultMessages(restored).length, 2);
});

test("status words resumed from and resumed as", async () => {
	const d = await exitedDelegate();
	const { id } = (await resume(d.s, { id: d.id, task: "again" })).structuredContent as { id: string };
	const text = (await d.s.toolCall("delegation_status", {})).content[0].text;
	assert.match(text, new RegExp(`  resumed from ${d.id}\\n`));
	assert.match(text, new RegExp(`  resumed as ${id}\\n`));
});

test("refused: an older record of a resumed chain, naming the newest", async () => {
	const d = await exitedDelegate();
	const { id } = (await resume(d.s, { id: d.id, task: "again" })).structuredContent as { id: string };
	assert.match(
		await resumeError(d.s, { id: d.id, task: "once more" }),
		new RegExp(`resume its newest delegation ${id}`),
	);
});

test("refused: an unknown id and a workspace attempt", async () => {
	const d = await exitedDelegate();
	assert.match(await resumeError(d.s, { id: "nope", task: "x" }), /no delegation "nope"; known: /);
	const attempt = {
		kind: "workspace-attempt",
		id: "attempt-1",
		parentId: "p",
		agent: "scout",
		model: "alpha/fast-model",
		thinking: "low",
		sessionDir,
		plan: {},
		attempt: { phase: "rolled-back", resources: { kind: "none" }, cause: "x" },
	};
	const s = session({ parent: "p", entries: [{ customType: "delegate", data: attempt }] });
	await s.start();
	assert.match(await resumeError(s, { id: "attempt-1", task: "x" }), /is a workspace attempt/);
	assert.equal(s.tmux.opened.length, 0);
});

test("refused: a running delegation, a still-open window after a result, and an unaskable tmux", async () => {
	const running = await exitedDelegate({ window: "open" });
	assert.match(await resumeError(running.s, { id: running.id, task: "x" }), /is running; send it a message/);

	// A result arrived but the window stays open: its Pi may still be running.
	running.s.events.emit("message:inbound", reply(running.s, running.id, running.requestId));
	assert.match(await resumeError(running.s, { id: running.id, task: "x" }), /window .* is still open/);

	const unknown = await exitedDelegate();
	unknown.s.tmux.failList = "no server running";
	assert.match(await resumeError(unknown.s, { id: unknown.id, task: "x" }), /could not ask tmux/);
	for (const d of [running, unknown]) assert.equal(d.s.tmux.opened.length, 1, "nothing was opened");
	assert.equal(unknown.s.sendCalls.length, 1, "no task was mailed");
});

test("refused: a missing session file, a header without a cwd and a missing working directory", async () => {
	const missing = await exitedDelegate();
	rmSync(missing.file);
	assert.match(await resumeError(missing.s, { id: missing.id, task: "x" }), /no session file for session .* was found/);

	const headless = await exitedDelegate();
	writeFileSync(headless.file, `${JSON.stringify({ type: "session", id: headless.id })}\n`);
	assert.match(await resumeError(headless.s, { id: headless.id, task: "x" }), /could not read a working directory/);

	const gone = await exitedDelegate({ cwd: join(root, "removed-worktree") });
	const message = await resumeError(gone.s, { id: gone.id, task: "x" });
	assert.match(message, /removed-worktree, which no longer exists, so it is not resumable/);
	for (const d of [missing, headless, gone]) {
		assert.equal(d.s.tmux.opened.length, 1);
		assert.equal(d.s.sendCalls.length, 1);
	}
});

test("refused: an agent no longer in the roster", async () => {
	const d = await exitedDelegate();
	rmSync(join(root, "agent", "agents", "scout.md"));
	writeAgent("other", agentFile(AGENT));
	assert.match(await resumeError(d.s, { id: d.id, task: "x" }), /agent "scout" is no longer in the roster/);
});

test("refused: an agent whose file turned invalid, naming the file and reason", async () => {
	const d = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, auto_exit: "maybe" }));
	assert.match(
		await resumeError(d.s, { id: d.id, task: "x" }),
		/agent "scout" is disabled because its file is invalid: .*scout\.md has auto_exit "maybe", not true or false/,
	);
	assert.equal(d.s.tmux.opened.length, 1);
});

test("refused: an agent whose display_name turned invalid, naming the file and reason", async () => {
	const d = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, display_name: '"Scout One"' }));
	assert.match(
		await resumeError(d.s, { id: d.id, task: "x" }),
		/agent "scout" is disabled because its file is invalid: .*scout\.md has display_name "Scout One", which may hold only ASCII letters, digits, - and _/,
	);
	assert.equal(d.s.tmux.opened.length, 1);
});

test("refused: a delegateTools entry holding a comma, before the window opens or the task is sent", async () => {
	const d = await exitedDelegate();
	const sent = d.s.sendCalls.length;
	mkdirSync(join(agentDir, "squire"), { recursive: true });
	writeFileSync(join(agentDir, "squire", "settings.json"), JSON.stringify({ delegateTools: ["read,bash"] }));
	const error = await resumeError(d.s, { id: d.id, task: "x" });
	assert.ok(error.includes(join(agentDir, "squire", "settings.json")), error);
	assert.match(error, /delegateTools entry "read,bash" holds a comma/);
	assert.equal(d.s.tmux.opened.length, 1);
	assert.equal(d.s.sendCalls.length, sent);
	assert.equal(starts(d.s).length, 1);
});

test("refused: no message:* provider, worded for the tool and for the command", async () => {
	const tool = await exitedDelegate();
	tool.s.send.answering = false;
	assert.equal(
		await resumeError(tool.s, { id: tool.id, task: "x" }),
		`${MISSING_MAIL}; Ask the user to install a mailbox extension such as pi-session-mail; /delegate-doctor shows details.`,
	);
	// A resume mails after opening, so its taskless window is closed again.
	assert.ok(tool.s.tmux.killed.includes(tool.s.tmux.opened.at(-1)?.windowId ?? ""), "the taskless window is killed");
	assert.equal(starts(tool.s).length, 1, "no resumed delegation is recorded");

	const command = await exitedDelegate();
	command.s.send.answering = false;
	await command.s.command("delegate-resume", `${command.id} again`);
	const text = command.s.errors.join("\n");
	assert.match(text, /^delegate: needs a provider of message:\* to send the task; install a mailbox extension/);
	assert.match(text, /run pi install npm:pi-session-mail, then \/reload/);
});

test("refused: a concurrent resume of the same delegation, and the guard is released afterwards", async () => {
	const d = await exitedDelegate();
	const first = resume(d.s, { id: d.id, task: "one" });
	const second = resumeError(d.s, { id: d.id, task: "two" });
	const [done, refusal] = await Promise.all([
		first.then(
			() => "ok",
			(err: Error) => err.message,
		),
		second,
	]);
	assert.equal(done, "ok");
	assert.match(refusal, /already being resumed|resume its newest/);
	assert.equal(d.s.tmux.opened.length, 2, "one resume opened one window");

	// A failed resume releases the guard.
	const failing = await exitedDelegate();
	failing.s.tmux.failOpen = "no space";
	assert.match(await resumeError(failing.s, { id: failing.id, task: "x" }), /could not open window .* no space/);
	failing.s.tmux.failOpen = undefined;
	await resume(failing.s, { id: failing.id, task: "x again" });
	assert.equal(starts(failing.s).length, 2);
});

test("a refused second resume cannot release the first call's guard for a third before dispatch", async () => {
	const d = await exitedDelegate();
	const protectedDir = join(root, "three-way-resume");
	mkdirSync(join(protectedDir, ".pi"), { recursive: true });
	writeFileSync(join(protectedDir, ".pi", "settings.json"), "{}");
	writeSession(d.file, d.id, protectedDir);
	let release: (choice: string | undefined) => void = () => {};
	let entered: () => void = () => {};
	const gate = new Promise<string | undefined>((resolve) => {
		release = resolve;
	});
	const prompt = new Promise<void>((resolve) => {
		entered = resolve;
	});
	let prompts = 0;
	d.s.context.ui.select = async () => {
		prompts++;
		entered();
		return gate;
	};
	const first = resume(d.s, { id: d.id, task: "one" });
	try {
		await within(prompt);
		assert.match(await within(resumeError(d.s, { id: d.id, task: "two" })), /already being resumed/);
		assert.match(await within(resumeError(d.s, { id: d.id, task: "three" })), /already being resumed/);
		assert.equal(prompts, 1);
		assert.equal(d.s.tmux.opened.length, 1, "only the original launch exists while the first resume is parked");
	} finally {
		release("Do not trust (this session only)");
		await first;
	}
	assert.equal(starts(d.s).length, 2);
	assert.equal(d.s.tmux.opened.length, 2);
});

test("resume rechecks an exited pane after the trust prompt before closing it", async () => {
	const d = await exitedDelegate({ window: "exited" });
	const cwd = join(root, "resume-prompt");
	mkdirSync(join(cwd, ".pi"), { recursive: true });
	writeFileSync(join(cwd, ".pi", "settings.json"), "{}");
	writeSession(d.file, d.id, cwd);
	d.s.context.ui.select = async () => {
		const window = d.s.tmux.windows.get(d.windowId);
		assert.ok(window, "the original pane survives planning");
		window.exited = false;
		return "Do not trust (this session only)";
	};
	await assert.rejects(resume(d.s, { id: d.id, task: "again" }), /is running|still open/);
	assert.deepEqual(d.s.tmux.killed, []);
	assert.equal(d.s.tmux.opened.length, 1);
});

test("an exited window of the delegate is killed first; a window that only shares its name is ignored", async () => {
	const exited = await exitedDelegate({ window: "exited" });
	await resume(exited.s, { id: exited.id, task: "again" });
	assert.deepEqual(exited.s.tmux.killed, [windowFields(exited).windowId]);

	const foreign = await exitedDelegate();
	foreign.s.tmux.addWindow("@99", foreign.name);
	await resume(foreign.s, { id: foreign.id, task: "again" });
	assert.deepEqual(foreign.s.tmux.killed, []);
	assert.ok(foreign.s.tmux.windows.has("@99"));
});

test("without a model it continues where the delegate finished, and moves on past a marked model", async () => {
	const d = await exitedDelegate({ model: "alpha/deep-model", fallback: "beta/other-model" });
	const { model } = (await resume(d.s, { id: d.id, task: "again" })).structuredContent as { model: string };
	assert.equal(model, "alpha/deep-model", "finishedModel, not the agent's default");
	const argv = d.s.tmux.opened[1].argv;
	assert.equal(argv[argv.indexOf("--model") + 1], "alpha/deep-model");

	const marked = await exitedDelegate({ model: "alpha/deep-model", fallback: "beta/other-model" });
	const now = Date.now();
	writeFileSync(
		LIMITS,
		JSON.stringify([
			{
				scope: "alpha/deep-model",
				reason: "limit",
				recordedAt: now,
				clearsAt: now + 3_600_000,
				source: "reactive",
				hits: 1,
				delegations: [],
			},
		]),
	);
	const result = await resume(marked.s, { id: marked.id, task: "again" });
	const details = result.structuredContent as { model: string; skipped: { model: string }[] };
	assert.equal(details.model, "beta/other-model");
	assert.deepEqual(
		details.skipped.map((item) => item.model),
		["alpha/deep-model"],
	);
	assert.match(result.content[0].text, /Used fallback beta\/other-model because alpha\/deep-model is usage-limited/);
	assert.equal(marked.s.tmux.opened[1].env.PI_DELEGATE_FALLBACK, undefined);
});

test("an explicit model is used alone and never substituted", async () => {
	const d = await exitedDelegate({ model: "alpha/deep-model", fallback: "beta/other-model" });
	const now = Date.now();
	writeFileSync(
		LIMITS,
		JSON.stringify([
			{
				scope: "beta/other-model",
				reason: "limit",
				recordedAt: now,
				clearsAt: now + 3_600_000,
				source: "reactive",
				hits: 1,
				delegations: [],
			},
		]),
	);
	assert.match(
		await resumeError(d.s, { id: d.id, task: "x", model: "beta/other-model" }),
		/beta\/other-model is usage-limited/,
	);
	assert.equal(d.s.tmux.opened.length, 1);
	assert.match(await resumeError(d.s, { id: d.id, task: "x", thinking: "loud" }), /unknown thinking level/);
	const ok = await resume(d.s, { id: d.id, task: "x", model: "alpha/fast-model", thinking: "high", auto_exit: false });
	assert.deepEqual(
		(({ model, thinking, autoExit }) => ({ model, thinking, autoExit }))(ok.structuredContent as never),
		{ model: "alpha/fast-model", thinking: "high", autoExit: false },
	);
	const { argv, env } = d.s.tmux.opened[1];
	assert.equal(argv[argv.indexOf("--model") + 1], "alpha/fast-model");
	assert.equal(env.PI_DELEGATE_AUTO_EXIT, "0");
});

test("the fallbacks after the chosen model are passed on for the delegate's own limit handling", async () => {
	const d = await exitedDelegate({ model: "alpha/deep-model", fallback: "beta/other-model, alpha/deep-model" });
	await resume(d.s, { id: d.id, task: "again" });
	assert.equal(d.s.tmux.opened[1].env.PI_DELEGATE_FALLBACK, "beta/other-model");
});

test("old records without sessionId match replies, find sessions and usage-limit marks by id", async () => {
	const d = await exitedDelegate({ window: "open" });
	const now = Date.now();
	writeFileSync(
		LIMITS,
		JSON.stringify([
			{
				scope: "alpha",
				reason: "limit",
				recordedAt: now,
				clearsAt: now + 3_600_000,
				source: "reactive",
				hits: 1,
				delegations: [d.id],
			},
		]),
	);
	assert.equal(starts(d.s)[0].sessionId, undefined);
	d.s.events.emit("message:inbound", {
		...reply(d.s, d.id, d.requestId),
		envelope: { ...reply(d.s, d.id, d.requestId).envelope, status: "failed" },
	});
	const [message] = resultMessages(d.s);
	assert.match(String(message.message.content), /Usage limit: the delegate hit a usage limit on provider alpha/);
	assert.equal((message.message as { details?: { sessionPath?: string } }).details?.sessionPath, d.file);
	assert.doesNotMatch(String(message.message.content), /resumed from/);
});

test("a resumed record's marks are matched by session id", async () => {
	const d = await exitedDelegate();
	await resume(d.s, { id: d.id, task: "again" });
	const [, record] = starts(d.s) as { id: string; requestId: string }[];
	const now = Date.now();
	writeFileSync(
		LIMITS,
		JSON.stringify([
			{
				scope: "alpha",
				reason: "limit",
				recordedAt: now,
				clearsAt: now + 3_600_000,
				source: "reactive",
				hits: 1,
				delegations: [d.id],
			},
		]),
	);
	d.s.events.emit("message:inbound", {
		...reply(d.s, d.id, record.requestId),
		envelope: { ...reply(d.s, d.id, record.requestId).envelope, status: "failed" },
	});
	assert.match(String(resultMessages(d.s)[0].message.content), /Usage limit: the delegate hit a usage limit/);
});

test("a delegate killed mid-turn is resumable, and its gone message points to delegation_resume", async (t: TestContext) => {
	t.mock.timers.enable({ apis: ["setInterval"] });
	const d = await exitedDelegate({ window: "open" });
	d.s.tmux.windows.clear();
	t.mock.timers.tick(5000);
	for (let i = 0; i < 3; i++) await new Promise((resolve) => setImmediate(resolve));
	const gone = d.s.sent.filter((m) => /closed without a result/.test(String(m.message.content)));
	assert.equal(gone.length, 1);
	assert.match(String(gone[0].message.content), /call delegation_resume with this delegation's id/);
	// The session file has no final assistant message: no last-turn guard stops the resume.
	const result = await resume(d.s, { id: d.id, task: "carry on" });
	assert.equal((result.structuredContent as { resumedFrom: string }).resumedFrom, d.id);
});

test("the resumed delegate's window is named like the first and the tool is registered as documented", async () => {
	const d = await exitedDelegate();
	assert.ok(d.s.tools().includes("delegation_resume"));
	const tool = d.s.tool("delegation_resume");
	assert.deepEqual(tool.annotations, {
		readOnlyHint: false,
		destructiveHint: true,
		idempotentHint: false,
		openWorldHint: true,
	});
	assert.deepEqual((tool.parameters as { required: string[] }).required.sort(), ["id", "task"]);
	assert.match(tool.description, /with a follow-up task/);
	assert.ok(d.s.commands().includes("delegate-resume"));
});

test("/delegate-resume parses flags and the task, and reports refusals", async () => {
	const d = await exitedDelegate();
	await d.s.command(
		"delegate-resume",
		`${d.id} --model alpha/deep-model --thinking high --no-auto-exit  do it   twice `,
	);
	assert.deepEqual(d.s.errors, []);
	const { argv, env } = d.s.tmux.opened[1];
	assert.equal(argv[argv.indexOf("--model") + 1], "alpha/deep-model");
	assert.equal(argv[argv.indexOf("--thinking") + 1], "high");
	assert.equal(env.PI_DELEGATE_AUTO_EXIT, "0");
	assert.equal(d.s.sendCalls.at(-1)?.body, "do it   twice");
	assert.match(d.s.notes.join("\n"), new RegExp(`delegate: resumed ${d.id} as `));

	const fail = async (args: string) => {
		d.s.errors.length = 0;
		await d.s.command("delegate-resume", args);
		return d.s.errors.join("\n");
	};
	// No arguments now opens the resume picker, not a usage error (`test/new-delegate.test.ts`).
	assert.equal(await fail(""), "");
	assert.match(await fail("--model x task"), /the first argument is the delegation id/);
	assert.match(await fail(`${d.id}`), /a task is required after the id and flags/);
	assert.match(await fail(`${d.id} --cwd /tmp task`), /unknown flag --cwd/);
	assert.match(await fail(`${d.id} --model`), /--model needs a value; usage: \/delegate-resume/);
	assert.match(await fail(`${d.id} task`), /already was resumed|was already resumed/);
	assert.equal(d.s.tmux.opened.length, 2);
});

test("/delegate-resume completes resumable ids, flags, models and thinking levels", async () => {
	const d = await exitedDelegate();
	await d.s.start();
	const again = await exitedDelegate();
	const ids = (await d.s.completionsFor("delegate-resume", ""))?.map((item) => item.value);
	assert.deepEqual(ids, [d.id]);
	assert.deepEqual(await d.s.completionsFor("delegate-resume", "zzz"), null);
	await resume(again.s, { id: again.id, task: "again" });
	const newest = (await again.s.completionsFor("delegate-resume", ""))?.map((item) => item.value) ?? [];
	assert.ok(!newest.includes(again.id), "an id that was resumed is no longer offered");
	assert.equal(newest.length, 1);
	assert.deepEqual(
		(await d.s.completionsFor("delegate-resume", `${d.id} --`))?.map((item) => item.label),
		["--model", "--thinking", "--auto-exit", "--no-auto-exit"],
	);
	assert.deepEqual(
		(await d.s.completionsFor("delegate-resume", `${d.id} --model alpha/f`))?.map((item) => item.value),
		[`${d.id} --model alpha/fast-model`],
	);
	assert.deepEqual(
		(await d.s.completionsFor("delegate-resume", `${d.id} --thinking hi`))?.map((item) => item.label),
		["high"],
	);
});

test("a resume refuses a model or thinking the agent locks, and says so", async () => {
	const d = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, locked: "[model, thinking]" }));
	const result = await resume(d.s, { id: d.id, task: "more", model: "alpha/deep-model", thinking: "high" });
	const { argv } = d.s.tmux.opened[1];
	assert.equal(argv[argv.indexOf("--model") + 1], "alpha/fast-model");
	assert.equal(argv[argv.indexOf("--thinking") + 1], "low");
	const notice =
		"Agent scout locks model and thinking, so the model alpha/deep-model and thinking high given were not used.";
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [notice]);
});

test("a resume passes tools as a launch does: the parent's active tools now, or none for an empty tools field", async () => {
	const d = await exitedDelegate();
	d.s.pi.setActiveTools(["read", "delegate", "delegation_resume"]);
	await resume(d.s, { id: d.id, task: "again" });
	const inherited = d.s.tmux.opened[1].argv;
	assert.equal(inherited[inherited.indexOf("--tools") + 1], "read,mcp__");

	const e = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, tools: "" }));
	await resume(e.s, { id: e.id, task: "again" });
	const none = e.s.tmux.opened[1].argv;
	assert.ok(none.includes("--no-tools") && !none.includes("--tools"), none.join(" "));
});

/** Mark `scope` usage-limited for an hour. */
function markLimited(scope: string): void {
	const now = Date.now();
	const mark = { scope, reason: "limit", recordedAt: now, clearsAt: now + 3_600_000, source: "reactive", hits: 1 };
	writeFileSync(LIMITS, JSON.stringify([{ ...mark, delegations: [] }]));
}

const argOf = (s: Session, index: number, flag: string): string | undefined => {
	const { argv } = s.tmux.opened[index];
	return argv.includes(flag) ? argv[argv.indexOf(flag) + 1] : undefined;
};

test("unlocked, a resume keeps the model and thinking the delegate last ran on, whatever the file says now", async () => {
	const d = await exitedDelegate({ model: "alpha/deep-model" });
	writeAgent("scout", agentFile({ ...AGENT, model: "beta/other-model", thinking: "high" }));
	const result = await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--model"), "alpha/deep-model");
	assert.equal(argOf(d.s, 1, "--thinking"), "low");
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, []);
});

/**
 * Append session entries to a delegate's session file: each `[id, parentId,
 * level]` is a thinking-level change, each `[id, parentId]` an assistant
 * message. The last entry is the session's leaf, as Pi reads it.
 */
function appendEntries(file: string, entries: readonly (readonly [string, string | null, string?])[]): void {
	const lines = entries.map(([id, parentId, level]) =>
		JSON.stringify(
			level === undefined
				? { type: "message", id, parentId, message: { role: "assistant", content: [] } }
				: { type: "thinking_level_change", id, parentId, timestamp: "", thinkingLevel: level },
		),
	);
	writeFileSync(file, `${readFileSync(file, "utf8")}${lines.join("\n")}\n`);
}

test("unlocked, a resume with no thinking runs on the level the delegate's session last changed to", async () => {
	const d = await exitedDelegate();
	assert.equal(argOf(d.s, 0, "--thinking"), "low");
	appendEntries(d.file, [
		["a", null, "low"],
		["b", "a"],
		["c", "b", "high"],
		["d", "c"],
	]);
	const result = await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--thinking"), "high");
	assert.equal((result.structuredContent as { thinking: string }).thinking, "high");
	assert.equal(starts(d.s)[1].thinking, "high");
});

test("the session's level is read on the active branch: a change on an abandoned branch does not count", async () => {
	const d = await exitedDelegate();
	// c (high) hangs off b, but the leaf d branched from b too, so the branch is a, b, d.
	appendEntries(d.file, [
		["a", null, "minimal"],
		["b", "a"],
		["c", "b", "high"],
		["d", "b"],
	]);
	await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--thinking"), "minimal");
});

test("a session without a thinking change resumes on the level the delegation recorded", async () => {
	const d = await exitedDelegate();
	appendEntries(d.file, [
		["a", null],
		["b", "a"],
	]);
	await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--thinking"), "low");
});

test("locked, a resume runs on the file's thinking whatever the session changed to; a passed value unlocked wins", async () => {
	const locked = await exitedDelegate();
	writeAgent("scout", agentFile({ ...AGENT, thinking: "medium", locked: "[thinking]" }));
	appendEntries(locked.file, [
		["a", null, "low"],
		["b", "a", "high"],
	]);
	await resume(locked.s, { id: locked.id, task: "again" });
	assert.equal(argOf(locked.s, 1, "--thinking"), "medium");

	const passed = await exitedDelegate();
	appendEntries(passed.file, [
		["a", null, "low"],
		["b", "a", "high"],
	]);
	await resume(passed.s, { id: passed.id, task: "again", thinking: "minimal" });
	assert.equal(argOf(passed.s, 1, "--thinking"), "minimal");
});

test("locked after the launch, a resume with nothing passed runs on the file's current model and thinking", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	writeAgent("scout", agentFile({ ...AGENT, model: "alpha/deep-model", thinking: "high", locked: "true" }));
	const result = await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--model"), "alpha/deep-model");
	assert.equal(argOf(d.s, 1, "--thinking"), "high");
	// Without usable usage, cache advice falls back to the last assistant model.
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [
		"alpha/deep-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.",
	]);
});

test("a locked agent that switched to a fallback mid-run resumes on its model again, then the fallbacks", async () => {
	const d = await exitedDelegate({ model: "beta/other-model", fallback: "beta/other-model" });
	writeAgent("scout", agentFile({ ...AGENT, fallback: "beta/other-model", locked: "[model]" }));
	await resume(d.s, { id: d.id, task: "again" });
	assert.equal(argOf(d.s, 1, "--model"), "alpha/fast-model");
	assert.equal(d.s.tmux.opened[1].env.PI_DELEGATE_FALLBACK, "beta/other-model");
});

test("locked after the launch, a resume's other value is refused for the file's current value, with the notice", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	writeAgent("scout", agentFile({ ...AGENT, model: "alpha/deep-model", thinking: "high", locked: "true" }));
	const result = await resume(d.s, { id: d.id, task: "again", model: "beta/other-model", thinking: "low" });
	assert.equal(argOf(d.s, 1, "--model"), "alpha/deep-model");
	assert.equal(argOf(d.s, 1, "--thinking"), "high");
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [
		"Agent scout locks model and thinking, so the model beta/other-model and thinking low given were not used.",
		"alpha/deep-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.",
	]);
});

test("a resume passing a locked alias back as given is no override: no notice, no provider/id refusal", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	writeAgent("scout", agentFile({ ...AGENT, model: "fast-model", locked: "true" }));
	const result = await resume(d.s, { id: d.id, task: "again", model: "fast-model", thinking: "low" });
	assert.equal(argOf(d.s, 1, "--model"), "fast-model");
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, []);
});

test("a resume passing a locked exact model back as given still moves on to its fallbacks", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	writeAgent("scout", agentFile({ ...AGENT, fallback: "beta/other-model", locked: "[model]" }));
	markLimited("alpha/fast-model");
	const result = await resume(d.s, { id: d.id, task: "again", model: "alpha/fast-model" });
	const details = result.structuredContent as { model: string; skipped: { model: string }[]; notices: string[] };
	assert.equal(details.model, "beta/other-model");
	assert.deepEqual(
		details.skipped.map((item) => item.model),
		["alpha/fast-model"],
	);
	// Without usable usage, cache advice falls back to the last assistant model.
	assert.deepEqual(details.notices, [
		"beta/other-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.",
	]);
});

test("a locked field the file leaves unset resumes on the parent's current model and level", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	writeAgent("scout", agentFile({ description: "No model or thinking", locked: "[model, thinking]" }));
	(d.s.context as { model?: { provider: string; id: string } }).model = { provider: "beta", id: "other-model" };
	await resume(d.s, { id: d.id, task: "again", thinking: "high" });
	assert.equal(argOf(d.s, 1, "--model"), "beta/other-model");
	assert.equal(argOf(d.s, 1, "--thinking"), "medium");
});

// ---------------------------------------------------------------------------
// Context-size notice on resume

/** A session whose last request reported `tokens` of context: input plus cache reads and writes. */
const contextOf = (tokens: number): Usage => ({ input: tokens, output: 0, cacheRead: 0, cacheWrite: 0 });
const sizeNotice = (k: number): string =>
	`The source's last successful request sent about ${k}k tokens of context; the child reloads the session, so if this task does not need that context, a fresh delegate with a written summary may be cheaper.`;
const unknownCache = (model: string): string =>
	`The source's cache may not carry over to ${model}: model identity could not be established.`;

test("a resume with a 50k-token last request reports that request without refusing the launch", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(50_000) });
	const result = await resume(d.s, { id: d.id, task: "again" });
	const notice = sizeNotice(50);
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [notice]);
	assert.ok(result.content[0].text.includes(notice));
	assert.ok(d.s.notes.join("\n").includes(notice));
	assert.equal(d.s.tmux.opened.length, 2, "the notice did not refuse the launch");
	assert.equal(d.s.sendCalls.at(-1)?.body, "again");
});

test("a resume just under 50k tokens says nothing about its size", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(49_999) });
	const result = await resume(d.s, { id: d.id, task: "again" });
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, []);
	assert.doesNotMatch(result.content[0].text, /tokens of context/);
});

test("a resume with missing usage on the same model gives no notice", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model" });
	const result = await resume(d.s, { id: d.id, task: "again" });
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, []);
	assert.doesNotMatch(result.content[0].text, /tokens of context/);
});

test("a resume on another model separates cache advice from historical request size", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(74_000) });
	const result = await resume(d.s, { id: d.id, task: "again", model: "beta/other-model" });
	const notices = [
		"beta/other-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.",
		sizeNotice(74),
	];
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, notices);
	for (const notice of notices) assert.ok(result.content[0].text.includes(notice));
});

test("resume cache advice resolves bare and provider-prefixed fuzzy aliases to the source identity", async () => {
	for (const model of ["fast-model", "alpha/fast"]) {
		const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(10_000) });
		writeAgent("scout", agentFile({ ...AGENT, model, locked: "[model]" }));
		const result = await resume(d.s, { id: d.id, task: "again" });
		assert.equal(argOf(d.s, 1, "--model"), model);
		assert.deepEqual((result.structuredContent as { notices: string[] }).notices, []);
	}
});

test("resume cache advice warns when a locked alias resolves to another model, even below 50k", async () => {
	const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(10_000) });
	writeAgent("scout", agentFile({ ...AGENT, model: "deep-model", locked: "[model]" }));
	const result = await resume(d.s, { id: d.id, task: "again" });
	const notice =
		"alpha/deep-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.";
	assert.equal(argOf(d.s, 1, "--model"), "deep-model");
	assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [notice]);
	assert.ok(result.content[0].text.includes(notice));
});

test("an unresolvable resume identifier, including a fabricated Pi custom id, gives conditional cache advice", async () => {
	for (const model of ["unresolvable-identifier", "alpha/unresolvable-identifier"]) {
		const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(74_000) });
		writeAgent("scout", agentFile({ ...AGENT, model, locked: "[model]" }));
		const result = await resume(d.s, { id: d.id, task: "again" });
		assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [
			unknownCache(model),
			sizeNotice(74),
		]);
		assert.ok(result.content[0].text.includes(unknownCache(model)));
		assert.doesNotMatch(result.content[0].text, /differs|new cache/);
		assert.equal(d.s.tmux.opened.length, 2);
	}
});

test("resume size notice describes the last request even after compaction or a branch switch", async () => {
	for (const change of [
		{ type: "compaction", id: "compacted", parentId: "answer", firstKeptEntryId: "compacted", tokensBefore: 115_000 },
		{ type: "branch_summary", id: "branch", parentId: null, fromId: "answer" },
	]) {
		const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(115_000) });
		appendFileSync(d.file, `${JSON.stringify({ ...change, summary: "short summary", usage: contextOf(1000) })}\n`);
		const result = await resume(d.s, { id: d.id, task: "again" });
		assert.deepEqual((result.structuredContent as { notices: string[] }).notices, [sizeNotice(115)]);
		assert.ok(result.content[0].text.includes(sizeNotice(115)));
		assert.doesNotMatch(result.content[0].text, /reopens|copied tokens/);
	}
});

test("resume cache comparison follows the usable request, but trailing error/abort model still supplies defaults", async () => {
	for (const stopReason of ["error", "aborted"]) {
		for (const model of [undefined, "alpha/fast-model"]) {
			const d = await exitedDelegate({ model: "alpha/fast-model", usage: contextOf(74_000) });
			appendFileSync(
				d.file,
				`${JSON.stringify({
					type: "message",
					message: { role: "assistant", provider: "beta", model: "other-model", stopReason, usage: contextOf(0) },
				})}\n`,
			);
			const result = await resume(d.s, { id: d.id, task: "again", ...(model ? { model } : {}) });
			const cache =
				"beta/other-model differs from the source's alpha/fast-model: reloaded context will be written to a new cache.";
			const notices = model === undefined ? [cache, sizeNotice(74)] : [sizeNotice(74)];
			assert.deepEqual((result.structuredContent as { notices: string[] }).notices, notices);
			for (const notice of notices) assert.ok(result.content[0].text.includes(notice));
			assert.equal(argOf(d.s, 1, "--model"), model ?? "beta/other-model", "resume defaults are unchanged");
		}
	}
});
