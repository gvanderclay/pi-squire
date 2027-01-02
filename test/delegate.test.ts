import { windowLocator } from "../src/tmux.ts";
import { windowFields } from "./window-record.ts";
// `delegate` starts a delegate Pi session: `/delegate <agent> [--model <id>]
// [--thinking <level>] <task>` sends the task over `message:send`, opens a
// background tmux window running the parent's own Pi, and records the
// delegation. These tests drive the extension only through its registration
// function: a temporary agent directory, a fake Pi session, the fake tmux.

import assert from "node:assert/strict";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { MISSING_MAIL } from "../src/mail-preflight.ts";
import { placementProject } from "../src/window-placement.ts";

import {
	agentDir,
	agentFile,
	cleanup,
	resetRoot,
	root,
	session,
	sessionDir,
	writeAgent,
	writeDelegationPrompt,
	writeLegacyAgent,
} from "./harness.ts";

beforeEach(() => resetRoot());
after(() => cleanup());

// ---------------------------------------------------------------------------
// The roster

test("an agent file needs no field, and an unreadable, disabled or badly named one is left out", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	writeAgent("minimal", "Only instructions, no frontmatter.\n");
	writeAgent("unreadable", "---\ndescription: [unclosed\n---\n\nDo it.\n");
	writeAgent("off", agentFile({ enabled: "false" }));
	writeAgent("-bad", agentFile({ description: "Bad name" }));
	const s = session();
	assert.deepEqual(
		(await s.completions(""))?.map((item) => item.label),
		["minimal", "scout"],
	);
	assert.deepEqual(
		(await s.completions("sc"))?.map((item) => item.value),
		["scout"],
	);
});

test("a root with no agents explains how to add one", async () => {
	const s = session();
	await s.delegate("scout do the thing");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.sendCalls, []);
	assert.equal(s.errors.length, 1);
	assert.ok(s.errors[0].includes(`${agentDir}/agents/<name>.md`), s.errors[0]);
	assert.match(s.errors[0], /\.pi\/agents\/<name>\.md in a trusted project/);
});

test("an AGENT.md in the retired squire/agents folder is not an agent, and both messages name the new location", async () => {
	writeLegacyAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	assert.equal(await s.completions(""), null);
	await s.start();
	s.warnings.length = 0;
	await s.delegate("scout do the thing");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.sendCalls, []);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /no agents are defined/);
	assert.ok(s.errors[0].includes(`${agentDir}/agents/<name>.md`), s.errors[0]);
	assert.deepEqual(s.warnings, [
		`delegate: ${agentDir}/squire/agents is no longer read; move each <name>/AGENT.md there to ${agentDir}/agents/<name>.md`,
	]);
});

test("an unknown agent is refused with the roster's names", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	writeAgent("researcher", agentFile({ description: "Digs deeper", model: "alpha/deep-model", thinking: "high" }));
	const s = session();
	await s.delegate("nobody do the thing");
	assert.deepEqual(s.tmux.opened, []);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /nobody/);
	assert.match(s.errors[0], /researcher/);
	assert.match(s.errors[0], /scout/);
});

test("inside a leaf delegate /delegate is refused by admission", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session({ parentEnv: "some-parent" });
	await s.start();
	await s.delegate("scout go");
	assert.equal(s.tmux.opened.length, 0);
	assert.match(s.errors.join("\n"), /maxDepth/);
});

// ---------------------------------------------------------------------------
// Completions

test("completions offer the flags, the model ids and the thinking levels", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.start();
	assert.deepEqual(await s.completions("scout --thi"), [{ value: "scout --thinking", label: "--thinking" }]);
	assert.deepEqual(await s.completions("scout --thinking h"), [{ value: "scout --thinking high", label: "high" }]);
	assert.deepEqual(await s.completions("scout --model alpha/"), [
		{ value: "scout --model alpha/fast-model", label: "alpha/fast-model" },
		{ value: "scout --model alpha/deep-model", label: "alpha/deep-model" },
	]);
});

// ---------------------------------------------------------------------------
// Refusals

test("outside tmux nothing is sent and no window opens", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	s.tmux.inside = false;
	await s.delegate("scout do the thing");
	assert.deepEqual(s.sendCalls, []);
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.entries, []);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /tmux/);
});

test("with no message:* provider the command refuses and opens no window", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session({ send: "none" });
	await s.delegate("scout do the thing");
	assert.equal(s.sendCalls.length, 1);
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.entries, []);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /message:\*/);
});

test("the missing-mail refusal keeps the install action for the command and asks the user in a tool result", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const command = session({ send: "none" });
	await command.delegate("scout do the thing");
	assert.equal(command.errors.length, 1);
	assert.match(
		command.errors[0],
		/^delegate: needs a provider of message:\* to send the task; install a mailbox extension/,
	);
	assert.match(command.errors[0], /run pi install npm:pi-session-mail, then \/reload/);

	const tool = session({ send: "none" });
	await assert.rejects(tool.toolCall("delegate", { agent: "scout", task: "do the thing" }), (error: Error) => {
		assert.equal(
			error.message,
			`${MISSING_MAIL}; Ask the user to install a mailbox extension such as pi-session-mail; /delegate-doctor shows details.`,
		);
		assert.doesNotMatch(error.message, /pi install|\/reload/);
		return true;
	});
	assert.deepEqual(tool.tmux.opened, []);
	assert.deepEqual(tool.entries, []);
});

test("a provider error is reported and opens no window", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session({ send: "error" });
	await s.delegate("scout do the thing");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.entries, []);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /no active session has a mailbox address/);
});

// ---------------------------------------------------------------------------
// Parsing and validation

test("flags override the agent's defaults, and the task arrives verbatim", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout --model alpha/deep-model --thinking high  run   the --model thing ");
	const { argv } = s.tmux.opened[0];
	assert.deepEqual(argv.slice(argv.indexOf("--model"), argv.indexOf("--append-system-prompt")), [
		"--model",
		"alpha/deep-model",
		"--thinking",
		"high",
		"--tools",
		"read,bash,edit,write,mcp__",
	]);
	assert.equal(s.sendCalls[0].body, "run   the --model thing");
});

test("the agent's model and thinking are the defaults", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/deep-model", thinking: "xhigh" }));
	const s = session();
	await s.delegate("scout do the thing");
	const { argv } = s.tmux.opened[0];
	assert.ok(argv.includes("alpha/deep-model"), argv.join(" "));
	assert.equal(argv[argv.indexOf("--thinking") + 1], "xhigh");
});

test("an unknown flag and a missing task are usage errors", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout --verbose do the thing");
	await s.delegate("scout");
	assert.deepEqual(s.tmux.opened, []);
	assert.equal(s.errors.length, 2);
	assert.match(s.errors[0], /unknown flag --verbose/);
	assert.match(s.errors[1], /task is required/);
});

test("an unknown model or thinking level is refused with close matches", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout --model alpha/fast-modle do it");
	await s.delegate("scout --thinking hihg do it");
	await s.delegate("scout --model alpha do it");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.sendCalls, []);
	assert.equal(s.errors.length, 3);
	assert.match(s.errors[0], /unknown model "alpha\/fast-modle"; close matches: alpha\/fast-model/);
	assert.match(s.errors[1], /unknown thinking level "hihg".*close matches: high/);
	assert.match(s.errors[2], /provider\/id/);
});

test("a model without credentials is refused, per call and as the agent default", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	writeAgent("keyless", agentFile({ description: "Needs a key", model: "beta/other-model", thinking: "low" }));
	const s = session({ noCredentials: ["beta/other-model"] });
	await s.delegate("scout --model beta/other-model do it");
	await s.delegate("keyless do it");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.sendCalls, []);
	assert.equal(s.errors.length, 2);
	for (const error of s.errors) assert.match(error, /no credentials for model "beta\/other-model".*provider "beta"/);
});

test("a malformed agent file is warned about at call time and left out of the roster", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	writeAgent("broken", "---\ndescription: bad auto-exit\nauto_exit: maybe\n---\n\nDo it.\n");
	writeAgent("unreadable", "---\ndescription: [unclosed\nmodel: alpha/fast-model\nthinking: low\n---\n\nDo it.\n");
	const s = session();
	await s.start();
	s.warnings.length = 0;
	await s.delegate("scout do the thing");
	assert.equal(s.warnings.length, 2);
	assert.match(s.warnings[0], /broken/);
	assert.match(s.warnings[1], /unreadable/);
	assert.equal(s.tmux.opened.length, 1);
	assert.equal(s.tmux.opened[0].name.startsWith("scout-"), true);
});

// ---------------------------------------------------------------------------
// Launch order, argv, env and record

test("the task is written before the window opens, and the delegate id fits both patterns", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	// A second listener runs after the provider stub and sees the order.
	let openedWhenSent = -1;
	s.events.on("message:send", () => {
		openedWhenSent = s.tmux.opened.length;
	});
	await s.delegate("scout do the thing");
	assert.equal(openedWhenSent, 0);
	const id = s.entries[0].data.id as string;
	assert.equal(s.sendCalls[0].to, id);
	assert.equal(s.sendCalls[0].body, "do the thing");
	assert.match(id, /^[A-Za-z0-9_-]+$/); // a mailbox address
	assert.match(id, /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/); // a Pi session id
});

test("the argv runs the parent's own script pi with the task's flags", async () => {
	writeAgent(
		"scout",
		agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }, "You look things up."),
	);
	const s = session();
	const savedExec = process.execPath;
	const savedArgv = process.argv;
	process.execPath = "/usr/local/bin/node";
	process.argv = ["/usr/local/bin/node", "/opt/pi/dist/bundle/cli.js"];
	try {
		await s.delegate("scout find the answer");
	} finally {
		process.execPath = savedExec;
		process.argv = savedArgv;
	}
	const id = s.entries[0].data.id as string;
	const { argv, cwd, name } = s.tmux.opened[0];
	const promptAt = argv.indexOf("--append-system-prompt");
	assert.deepEqual(argv.slice(0, promptAt), [
		"/usr/local/bin/node",
		"/opt/pi/dist/bundle/cli.js",
		"--session-id",
		id,
		"--name",
		`scout-${id.slice(0, 8)}`,
		"--no-approve",
		"--session-dir",
		sessionDir,
		"--model",
		"alpha/fast-model",
		"--thinking",
		"low",
		// No tools field: the parent's active tools, less the delegation tools.
		"--tools",
		"read,bash,edit,write,mcp__",
	]);
	const promptPath = String(argv[promptAt + 1]);
	assert.ok(isAbsolute(promptPath), promptPath);
	assert.equal(readFileSync(promptPath, "utf8"), "<agent_instructions>\nYou look things up.\n</agent_instructions>");
	assert.equal(argv.length, promptAt + 2);
	assert.equal(cwd, root);
	assert.equal(name, `scout-${id.slice(0, 8)}`);
});

test("without a label the session and the window are named for the agent and 8 id characters", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout find the answer");
	const id = s.entries[0].data.id as string;
	const { argv, name } = s.tmux.opened[0];
	const sessionName = String(argv[argv.indexOf("--name") + 1]);
	assert.equal(sessionName, `scout-${id.slice(0, 8)}`);
	assert.equal(sessionName.length, "scout-".length + 8);
	assert.equal(name, `scout-${id.slice(0, 8)}`);
});

test("--label names the session and the window for the agent and the label", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout --label roster-research --thinking high find the answer");
	const { argv, name } = s.tmux.opened[0];
	assert.equal(argv[argv.indexOf("--name") + 1], "scout-roster-research");
	assert.equal(name, "scout-roster-research");
	assert.equal(argv[argv.indexOf("--thinking") + 1], "high");
	assert.equal(s.sendCalls[0].body, "find the answer");
	assert.equal((s.entries[0].data as { name: string }).name, "scout-roster-research");
});

test("a label that is not one short name segment is refused before anything is sent", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout --label a:b find it");
	await s.delegate(`scout --label ${"x".repeat(33)} find it`);
	await s.delegate("scout --label");
	assert.deepEqual(s.tmux.opened, []);
	assert.deepEqual(s.sendCalls, []);
	assert.equal(s.errors.length, 3);
	assert.match(s.errors[0], /label/);
	assert.match(s.errors[1], /label/);
	assert.match(s.errors[2], /--label needs a value/);
});

test("the delegate's task section names the parent, follows its messages, and checks other sessions' requests with it", async () => {
	const s = session({ parentEnv: "the-parent" });
	await s.start();
	const prompt = (await s.prepare()).systemPromptOptions.sections.squire_delegate_task;
	assert.ok(prompt.includes("the-parent"), prompt);
	assert.match(prompt, /instructions/);
	assert.match(prompt, /Answer peers within scope/);
	assert.match(prompt, /Get parent approval first for any extra work/);
	assert.ok(!/untrusted/.test(prompt), prompt);
	assert.ok(!/mailbox|session_mail|pi-session-mail/.test(prompt), prompt);
});

test("the child sees only its own role body, never the parent prompt or another role", async () => {
	writeDelegationPrompt("# Parent delegation\n\nPARENT-ONLY-GUIDANCE\n");
	writeAgent(
		"scout",
		agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }, "You look things up."),
	);
	writeAgent(
		"researcher",
		agentFile({ description: "Digs deeper", model: "alpha/deep-model", thinking: "high" }, "You dig deeper."),
	);
	const s = session();
	await s.delegate("scout find the answer");
	const { argv } = s.tmux.opened[0];
	const prompt = readFileSync(String(argv[argv.indexOf("--append-system-prompt") + 1]), "utf8");
	assert.equal(prompt, "<agent_instructions>\nYou look things up.\n</agent_instructions>");
	assert.ok(!prompt.includes("You dig deeper."), prompt);
});

test("the appended prompt is an owner-only file under the temporary folder, one per launch", async () => {
	writeAgent(
		"scout",
		agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }, "You look things up."),
	);
	const s = session();
	await s.delegate("scout find the answer");
	await s.delegate("scout find it again");
	const paths = s.tmux.opened.map(({ argv }) => String(argv[argv.indexOf("--append-system-prompt") + 1]));
	assert.notEqual(paths[0], paths[1]);
	for (const path of paths) {
		assert.ok(isAbsolute(path), path);
		assert.ok(dirname(path).startsWith(tmpdir()), path);
		assert.equal(statSync(dirname(path)).mode & 0o077, 0);
		assert.equal(statSync(path).mode & 0o077, 0);
	}
	const prompt = readFileSync(paths[0], "utf8");
	assert.equal(
		prompt,
		"<agent_instructions>\nYou look things up.\n</agent_instructions>",
		"the parent's address is in the per-run section, not the launch prompt",
	);
	for (const element of s.tmux.opened[0].argv) assert.ok(!element.includes("You look things up."), element);
});

test("prompt_mode replace builds the appended prompt byte for byte as every delegate did before prompt_mode", async () => {
	writeAgent(
		"scout",
		agentFile(
			{ description: "Looks things up", model: "alpha/fast-model", thinking: "low", prompt_mode: "replace" },
			"You look things up.\n\nTwo paragraphs.",
		),
	);
	const s = session();
	await s.delegate("scout find the answer");
	const { argv } = s.tmux.opened[0];
	const prompt = readFileSync(String(argv[argv.indexOf("--append-system-prompt") + 1]), "utf8");
	assert.equal(prompt, "You look things up.\n\nTwo paragraphs.");
});

test("a compiled Pi binary is launched alone, with no script argument", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	const savedExec = process.execPath;
	const savedArgv = process.argv;
	process.execPath = "/opt/pi/pi";
	process.argv = ["/opt/pi/pi"];
	try {
		await s.delegate("scout find the answer");
	} finally {
		process.execPath = savedExec;
		process.argv = savedArgv;
	}
	assert.deepEqual(s.tmux.opened[0].argv.slice(0, 2), ["/opt/pi/pi", "--session-id"]);
});

test("the child's env names the parent's root, address, mail/state locations and session dir when set", async () => {
	const keys = ["PI_SESSION_MAIL_ROOT", "XDG_STATE_HOME", "PI_CODING_AGENT_SESSION_DIR"] as const;
	const saved = keys.map((key) => process.env[key]);
	const mail = join(root, "mail override");
	const state = join(root, "state override");
	process.env.PI_SESSION_MAIL_ROOT = mail;
	process.env.XDG_STATE_HOME = state;
	delete process.env.PI_CODING_AGENT_SESSION_DIR;
	try {
		writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
		const s = session();
		await s.delegate("scout do the thing");
		const nativeId = s.tmux.opened[0].argv[s.tmux.opened[0].argv.indexOf("--session-id") + 1];
		assert.deepEqual(s.tmux.opened[0].env, {
			PI_CODING_AGENT_DIR: agentDir,
			PI_SESSION_MAIL_ROOT: mail,
			XDG_STATE_HOME: state,
			PI_SQUIRE_LIVE_LAUNCH: JSON.stringify({ version: 1, sessionId: nativeId, launchId: nativeId }),
			PI_DELEGATE_PARENT: s.parent,
			PI_DELEGATE_ROOT: s.parent,
			PI_DELEGATE_DEPTH: "1",
			PI_DELEGATE_CHAIN: "scout",
			PI_DELEGATE_AUTO_EXIT: "1",
			PI_DELEGATE_AGENT: "scout",
			PI_DELEGATE_MULTIPLEXER: "tmux",
			PI_UNATTENDED: "1",
		});
		process.env.PI_CODING_AGENT_SESSION_DIR = "/tmp/other-sessions";
		const second = session();
		await second.delegate("scout do the thing");
		assert.equal(second.tmux.opened[0].env.PI_CODING_AGENT_SESSION_DIR, "/tmp/other-sessions");
	} finally {
		for (const [index, key] of keys.entries()) {
			if (saved[index] === undefined) delete process.env[key];
			else process.env[key] = saved[index];
		}
	}
});

// ---------------------------------------------------------------------------
// Working directory, project trust and session storage

test("inherited command and tool pin cwd trust and session storage", async (t) => {
	const parentCwd = join(root, "parent checkout");
	const recordedDir = join(root, "recorded sessions");
	mkdirSync(parentCwd, { recursive: true });
	for (const entry of ["command", "tool"] as const) {
		for (const projectTrusted of [false, true]) {
			await t.test(`${entry}, project trusted ${projectTrusted}`, async () => {
				// Neither the tmux server's nor the parent's storage variable may pick the child's storage.
				writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
				process.env.PI_CODING_AGENT_SESSION_DIR = "/tmp/environment-sessions";
				const s = session({ cwd: parentCwd, projectTrusted, sessionDir: recordedDir });
				await s.start();
				const result =
					entry === "tool"
						? await s.toolCall("delegate", { agent: "scout", task: "inspect" })
						: (await s.delegate("scout inspect"), undefined);
				delete process.env.PI_CODING_AGENT_SESSION_DIR;
				const { argv } = s.tmux.opened[0];
				const d = s.entries.find((item) => typeof windowFields(item.data).windowId === "string")?.data;
				assert.ok(d, "a successful start record");
				assert.equal(s.tmux.opened[0].cwd, parentCwd);
				assert.deepEqual(
					argv.filter((x) => x === "--approve" || x === "--no-approve"),
					projectTrusted ? ["--approve"] : ["--no-approve"],
				);
				assert.equal(argv.filter((x) => x === "--session-dir").length, 1);
				assert.equal(argv[argv.indexOf("--session-dir") + 1], recordedDir);
				assert.equal(d.cwd, parentCwd);
				assert.equal(d.sessionDir, recordedDir);
				assert.equal("sessionPath" in d, false, "no session path is fabricated at launch");
				if (result !== undefined) {
					const structured = result.structuredContent as { cwd: string; sessionDir: string };
					assert.equal(structured.cwd, parentCwd);
					assert.equal(structured.sessionDir, recordedDir);
					assert.deepEqual(result.details, result.structuredContent);
					assert.ok(!result.content[0].text.includes(parentCwd), "inherited start text stays compact");
					assert.match(
						result.content[0].text,
						/end your turn.*new turn automatically.*Do not poll delegation_status or mail/,
					);
				}
			});
		}
	}
});

test("the delegation is recorded with no task text, and the parent gets a notice", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	await s.delegate("scout a secret task nobody should record");
	const id = s.entries[0].data.id as string;
	assert.deepEqual(s.entries, [
		{
			customType: "delegate-start-v2",
			data: {
				id,
				identity: {
					parent: s.parent,
					root: s.parent,
					rootPlacement: placementProject(root).companion,
					depth: 1,
					agent: "scout",
					chain: ["scout"],
					autoExit: true,
				},
				agent: "scout",
				model: "alpha/fast-model",
				thinking: "low",
				name: `scout-${id.slice(0, 8)}`,
				locator: windowLocator({ id: s.tmux.opened[0].windowId, name: `scout-${id.slice(0, 8)}` }),
				requestId: (s.sendCalls[0].envelope as { id: string }).id,
				autoExit: true,
				cwd: root,
				sessionDir,
				// The harness root is a temporary directory outside any Git checkout.
				workspace: { mode: "inherited", cwd: root, git: { kind: "non-git" } },
				startedAt: s.entries[0].data.startedAt,
			},
		},
	]);
	assert.equal(typeof s.entries[0].data.startedAt, "number");
	assert.ok(!JSON.stringify(s.entries).includes("secret task"), JSON.stringify(s.entries));
	assert.deepEqual(s.sent, []); // nothing entered the model's context
	assert.equal(s.notes.length, 1);
	assert.match(s.notes[0], /scout/);
	assert.match(s.notes[0], new RegExp(id));
});

test("a window that fails to open is reported with the delegation id and recorded nowhere", async () => {
	writeAgent("scout", agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" }));
	const s = session();
	s.tmux.failOpen = "no server running on /tmp/tmux-501/default";
	await s.delegate("scout do the thing");
	const id = s.sendCalls[0].to as string;
	assert.match(id, /^[0-9a-f-]{36}$/);
	assert.deepEqual(s.entries, []);
	assert.equal(s.sendCalls.length, 1);
	assert.equal(s.errors.length, 1);
	assert.match(s.errors[0], /scout-/);
	assert.match(s.errors[0], /no server running/);
	assert.ok(s.errors[0].includes(id), s.errors[0]);
});

// ---------------------------------------------------------------------------
// Results

/** One recorded delegation, the shape 04 writes with `pi.appendEntry`. */
type Delegation = {
	id: string;
	agent: string;
	model: string;
	requestId: string;
};

/** One envelope, as `mailbox`'s README example carries it. */
type Envelope = {
	id: string;
	from: string;
	to: string;
	in_reply_to: string[];
	status: string;
	ts: string;
	body: string;
};

/** One request copy beside a reply on the provider's payload. */
type RequestCopy = { envelope: Envelope; path: string };

/** The provider's `message:inbound` payload. */
type Inbound = { envelope: Envelope; path: string; requests: RequestCopy[]; handled: boolean };

const SCOUT = agentFile({ description: "Looks things up", model: "alpha/fast-model", thinking: "low" });

/** Write `scout` and start one delegation of it, returning the session. */
async function scoutSession() {
	writeAgent("scout", SCOUT);
	const s = session();
	await s.start();
	await s.delegate("scout find the answer");
	return s;
}

/** A reply to `delegation`'s task, shaped like `mailbox`'s README example. */
function inbound(
	parent: string,
	delegation: Delegation,
	overrides: { status?: string; body?: string; task?: string; replyId?: string; omitTask?: boolean } = {},
): Inbound {
	const replyId = overrides.replyId ?? "reply";
	const taskId = delegation.requestId;
	return {
		envelope: {
			id: replyId,
			from: delegation.id,
			to: parent,
			in_reply_to: [taskId],
			status: overrides.status ?? "done",
			ts: "2026-09-29T00:00:00.000Z",
			body: overrides.body ?? "The answer.",
		},
		path: join(agentDir, "mailbox", parent, "cur", `000000000000002-${replyId}.json`),
		requests:
			overrides.omitTask === true
				? []
				: [
						{
							envelope: {
								id: taskId,
								from: parent,
								to: delegation.id,
								in_reply_to: [],
								status: "",
								ts: "2026-09-29T00:00:00.000Z",
								body: overrides.task ?? "find the answer",
							},
							path: join(agentDir, "mailbox", parent, "sent", `000000000000001-${taskId}.json`),
						},
					],
		handled: false,
	};
}

test("a done reply to a recorded delegation becomes one handled result message", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const payload = inbound(s.parent, delegation);
	s.events.emit("message:inbound", payload);
	assert.equal(payload.handled, true);
	assert.equal(s.sent.length, 1);
	const { message, options } = s.sent[0];
	assert.equal(message.customType, "delegate");
	assert.equal(message.display, true);
	const content = String(message.content);
	assert.match(content, /scout/);
	assert.ok(content.includes(delegation.id), content);
	assert.match(content, /done/);
	assert.ok(!content.includes("alpha/fast-model"));
	assert.ok(!content.includes("Task:"));
	assert.ok(!content.includes("> find the answer"));
	assert.ok(!content.includes("Envelope:"));
	assert.ok(!content.includes("Delegate session:"));
	const { details } = message as unknown as {
		details: { model: string; task: { path: string }; envelopePath: string };
	};
	assert.equal(details.model, "alpha/fast-model");
	assert.equal(details.task.path, payload.requests[0].path);
	assert.equal(details.envelopePath, payload.path);
	assert.deepEqual(options, { triggerTurn: true, deliverAs: "steer" });
});

test("an idle result still requests a parent turn, and that turn's preparation refreshes guidance", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	writeDelegationPrompt("First guidance.\n");
	assert.equal(
		(await s.prepare({ messageType: "custom" })).systemPromptOptions.sections.squire_parent_delegation,
		"First guidance.\n",
	);
	s.events.emit("message:inbound", inbound(s.parent, delegation));
	assert.equal(s.sent.length, 1);
	assert.deepEqual(s.sent[0].options, { triggerTurn: true, deliverAs: "steer" });

	writeDelegationPrompt("Second guidance.\n");
	const wake = await s.prepare({
		messageType: "custom",
		message: { customType: "delegate", content: String(s.sent[0].message.content), display: true },
	});
	assert.equal(wake.systemPromptOptions.sections.squire_parent_delegation, "Second guidance.\n");
});

test("the footer counts running delegations up and clears back to hidden", async () => {
	writeAgent("scout", SCOUT);
	writeAgent("researcher", agentFile({ description: "Digs deeper", model: "alpha/deep-model", thinking: "high" }));
	const s = session();
	await s.start();
	await s.delegate("scout find the answer");
	await s.delegate("researcher read the file");
	assert.deepEqual(s.statuses, [
		{ key: "delegate", text: "<parent> 1 delegate running" },
		{ key: "delegate", text: "<parent> 2 delegates running" },
	]);
	const [scout, researcher] = s.entries.map((entry) => entry.data as Delegation);
	s.events.emit("message:inbound", inbound(s.parent, scout));
	assert.deepEqual(s.statuses.at(-1), { key: "delegate", text: "<parent> 1 delegate running" });
	s.events.emit("message:inbound", inbound(s.parent, researcher, { replyId: "reply-researcher" }));
	assert.deepEqual(s.statuses.at(-1), { key: "delegate", text: undefined });
});

test("without a UI no footer entry is set", async () => {
	writeAgent("scout", SCOUT);
	const s = session({ hasUI: false });
	await s.start();
	await s.delegate("scout find the answer");
	assert.deepEqual(s.statuses, []);
});

test("a resumed parent rebuilds its records and still takes a later reply", async () => {
	writeAgent("scout", SCOUT);
	const first = session();
	await first.start();
	await first.delegate("scout find the answer");
	const saved = structuredClone(first.entries);

	await first.shutdown();
	const resumed = session({ parent: first.parent, entries: saved });
	await resumed.start();
	assert.deepEqual(resumed.statuses.at(-1), { key: "delegate", text: "<parent> 1 delegate running" });

	const delegation = saved[0].data as Delegation;
	const payload = inbound(resumed.parent, delegation);
	resumed.events.emit("message:inbound", payload);
	assert.equal(payload.handled, true);
	assert.equal(resumed.sent.length, 1);
	assert.ok(String(resumed.sent[0].message.content).includes(delegation.id));
	assert.deepEqual(resumed.statuses.at(-1), { key: "delegate", text: undefined }, "the result clears the footer");
});

test("task details keep a 2 KiB preview while model text keeps only its path and a head + tail body", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const task = "t".repeat(3 * 1024);
	const body = `HEAD-MARKER\n${"b".repeat(40 * 1024)}\nCONCLUSION-MARKER`;
	const payload = inbound(s.parent, delegation, { task, body });
	s.events.emit("message:inbound", payload);
	const content = String(s.sent[0].message.content);
	const { details } = s.sent[0].message as unknown as {
		details: { task: { text: string; path: string }; body: string };
	};
	assert.equal(
		details.task.text,
		`${task.slice(0, 2 * 1024)}\n[delegate] Task cut at 2 KiB; the full copy is ${payload.requests[0].path}`,
	);
	assert.equal(details.task.path, payload.requests[0].path);
	assert.ok(!content.includes(`Task: ${payload.requests[0].path}`));
	assert.ok(!content.includes(task.slice(0, 100)));
	assert.ok(!content.includes("Task cut at 2 KiB"));
	assert.ok(details.body.startsWith("HEAD-MARKER\n"), "the head is kept");
	assert.ok(details.body.endsWith("\nCONCLUSION-MARKER"), "the conclusion is kept");
	assert.match(details.body, /\[delegate\] 9 KiB omitted here; the full reply is /);
	assert.ok(details.body.includes(payload.path));
	assert.ok(Buffer.byteLength(details.body) <= 32 * 1024 + 200, "the body is the budget plus the notice");
	assert.ok(content.endsWith("CONCLUSION-MARKER"), "the model-facing text keeps the conclusion");
	assert.ok(
		content.includes(
			`[delegate] Incomplete reply: 8222 UTF-8 bytes omitted from the middle. Before acting on this report or treating it as complete, read the "body" field of the JSON envelope at ${payload.path}; findings, conditions, or required steps may be missing.`,
		),
	);
});

test("a body within the budget is kept whole", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const body = "The answer.\nA second line.\n";
	s.events.emit("message:inbound", inbound(s.parent, delegation, { body }));
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	assert.equal(details.body, body);
	assert.ok(!String(s.sent[0].message.content).includes("omitted here"));
	assert.ok(!String(s.sent[0].message.content).includes("Incomplete reply"));
});

test("a reply between 16 and 32 KiB is delivered whole under the default budget", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const body = `WHOLE-HEAD\n${"w".repeat(24 * 1024)}\nWHOLE-TAIL`;
	assert.ok(Buffer.byteLength(body) > 16 * 1024 && Buffer.byteLength(body) < 32 * 1024);
	s.events.emit("message:inbound", inbound(s.parent, delegation, { body }));
	const content = String(s.sent[0].message.content);
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	assert.equal(details.body, body);
	assert.ok(content.endsWith(body));
	assert.ok(!content.includes("omitted here"));
	assert.ok(!content.includes("Incomplete reply"));
});

test("a cut reply says so before the body, outside the fence it opens, and names the envelope", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const body = `\`\`\`text\n${"x".repeat(40 * 1024 - 12)}\n\`\`\``;
	const payload = inbound(s.parent, delegation, { body });
	s.events.emit("message:inbound", payload);
	const content = String(s.sent[0].message.content);
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	const omitted = Buffer.byteLength(body) - 32 * 1024;
	const notice = `[delegate] Incomplete reply: ${omitted} UTF-8 bytes omitted from the middle. Before acting on this report or treating it as complete, read the "body" field of the JSON envelope at ${payload.path}; findings, conditions, or required steps may be missing.`;
	assert.equal(omitted, 8192);
	assert.ok(content.includes(notice), content);
	assert.ok(content.indexOf(notice) < content.indexOf(details.body), "the notice is before the body");
	assert.ok(content.indexOf(notice) < content.indexOf("```text"), "the notice is outside the fence");
	assert.equal(content.split("Incomplete reply").length, 2, "the notice appears once");
	assert.match(details.body, /\[delegate\] 8 KiB omitted here; the full reply is /);
	assert.ok(details.body.startsWith("```text\n"));
	assert.ok(details.body.endsWith("\n```"));
});

test("a cut reply with no envelope path does not claim one", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const payload = inbound(s.parent, delegation, { body: "x".repeat(40 * 1024) });
	payload.path = "";
	s.events.emit("message:inbound", payload);
	const content = String(s.sent[0].message.content);
	assert.ok(content.includes("Incomplete reply: 8192 UTF-8 bytes omitted from the middle."));
	assert.ok(content.includes("read the full reply, whose envelope path is unknown"));
	assert.ok(!content.includes("JSON envelope at ;"));
	assert.match(content, /\[delegate\] 8 KiB omitted here; the full reply's path is unknown/);
});

test("the result body budget is the resultBodyKiB setting, a quarter head and the rest tail", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	writeFileSync(join(agentDir, "squire", "settings.json"), JSON.stringify({ resultBodyKiB: 4 }));
	const body = "b".repeat(8 * 1024);
	s.events.emit("message:inbound", inbound(s.parent, delegation, { body }));
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	const [head, , tail] = details.body.split("\n");
	assert.equal(Buffer.byteLength(head), 1024, "the head is a quarter of 4 KiB");
	assert.equal(Buffer.byteLength(tail), 3 * 1024, "the tail keeps the rest");
	assert.match(details.body, /\[delegate\] 4 KiB omitted here/);
	assert.match(String(s.sent[0].message.content), /Incomplete reply: 4096 UTF-8 bytes omitted from the middle/);
});

test("a head and tail cut never splits a multi-byte character", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const body = `${"€".repeat(20 * 1024)}x`; // 61 KiB: both cuts land inside a three-byte character
	s.events.emit("message:inbound", inbound(s.parent, delegation, { body }));
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	const [head, , tail] = details.body.split("\n");
	assert.ok(!details.body.includes("\uFFFD"), "no character is split");
	assert.equal(Buffer.byteLength(head), 8190, "the head backs off the split character");
	assert.equal(Buffer.byteLength(tail), 24574, "the tail steps over the split character");
	assert.ok(body.startsWith(head) && body.endsWith(tail));
	assert.match(String(s.sent[0].message.content), /Incomplete reply: 28677 UTF-8 bytes omitted from the middle/);
});

test("an invalid resultBodyKiB warns and keeps the default budget", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	writeFileSync(join(agentDir, "squire", "settings.json"), JSON.stringify({ resultBodyKiB: 2 }));
	s.events.emit("message:inbound", inbound(s.parent, delegation, { body: "b".repeat(40 * 1024) }));
	const { details } = s.sent[0].message as unknown as { details: { body: string } };
	assert.match(details.body, /\[delegate\] 8 KiB omitted here/, "40 KiB cut to the default 32 KiB");
	assert.equal(s.errors.length, 1);
	assert.ok(s.errors[0].includes(join(agentDir, "squire", "settings.json")), s.errors[0]);
	assert.match(s.errors[0], /resultBodyKiB/);
});

test("the caps count UTF-8 bytes, so a cut never splits a character", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const task = "é".repeat(2 * 1024); // 4 KiB in UTF-8
	const payload = inbound(s.parent, delegation, { task });
	s.events.emit("message:inbound", payload);
	const { details } = s.sent[0].message as unknown as { details: { task: { text: string } } };
	assert.equal(
		details.task.text,
		`${task.slice(0, 1024)}\n[delegate] Task cut at 2 KiB; the full copy is ${payload.requests[0].path}`,
	);
	assert.ok(!String(s.sent[0].message.content).includes(task.slice(0, 100)));
});

test("the delegate's session file is found by id, or the id is shown alone", async () => {
	const s = await scoutSession();
	await s.delegate("scout find another answer");
	const [first, second] = s.entries.map((entry) => entry.data as Delegation);
	mkdirSync(sessionDir, { recursive: true });
	const file = join(sessionDir, `20260929T000000_${first.id}.jsonl`);
	writeFileSync(file, "");
	s.events.emit("message:inbound", inbound(s.parent, first, { replyId: "reply-1" }));
	s.events.emit("message:inbound", inbound(s.parent, second, { replyId: "reply-2" }));
	const [one, two] = s.sent.map(
		(item) => item.message as unknown as { content: string; details: { sessionPath?: string } },
	);
	assert.equal(one.details.sessionPath, file);
	assert.equal(two.details.sessionPath, undefined, "no sessionPath when the file is not found");
	assert.ok(!one.content.includes("Delegate session:"), one.content);
	assert.ok(!two.content.includes("Delegate session:"), two.content);
});

test("a stopped or failed status is shown in the header", async () => {
	const s = await scoutSession();
	await s.delegate("scout find another answer");
	const [first, second] = s.entries.map((entry) => entry.data as Delegation);
	s.events.emit("message:inbound", inbound(s.parent, first, { status: "stopped", replyId: "reply-1" }));
	s.events.emit("message:inbound", inbound(s.parent, second, { status: "failed", replyId: "reply-2" }));
	assert.match(String(s.sent[0].message.content), /^\[delegate\] .* · stopped$/m);
	assert.match(String(s.sent[1].message.content), /^\[delegate\] .* · failed$/m);
});

test("a reply to an unrecorded request, and a request, are left to the provider", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const stray = inbound(s.parent, { ...delegation, requestId: "some-other-request" });
	s.events.emit("message:inbound", stray);
	const reply = inbound(s.parent, delegation);
	const request: Inbound = { ...reply, envelope: { ...reply.envelope, in_reply_to: [] } };
	s.events.emit("message:inbound", request);
	assert.equal(stray.handled, false);
	assert.equal(request.handled, false);
	assert.deepEqual(s.sent, []);
});

test("a result is recorded once and the same reply is never shown twice", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const payload = inbound(s.parent, delegation, { replyId: "reply-1" });
	s.events.emit("message:inbound", payload);
	assert.equal(s.sent.length, 1);
	assert.deepEqual(s.entries[1], {
		customType: "delegate",
		data: {
			id: delegation.id,
			settledAt: s.entries[1].data.settledAt,
			// The harness root is outside any Git checkout.
			result: {
				status: "done",
				replyId: "reply-1",
				envelopePath: payload.path,
				workspaceSnapshot: { kind: "non-git" },
			},
		},
	});

	assert.equal(typeof s.entries[1].data.settledAt, "number");
	const again = inbound(s.parent, delegation, { replyId: "reply-1" });
	s.events.emit("message:inbound", again);
	assert.equal(again.handled, true, "the provider still injects nothing");
	assert.equal(s.sent.length, 1);
});

test("a result recorded before a resume is not shown a second time", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	s.events.emit("message:inbound", inbound(s.parent, delegation, { replyId: "reply-1" }));
	const saved = structuredClone(s.entries);

	const resumed = session({ parent: s.parent, entries: saved });
	await resumed.start();
	const again = inbound(resumed.parent, delegation, { replyId: "reply-1" });
	resumed.events.emit("message:inbound", again);
	assert.equal(again.handled, true);
	assert.deepEqual(resumed.sent, []);
	assert.deepEqual(resumed.statuses, [], "the delegation is no longer running");
});

test("a reply whose task copy is missing names the request id alone", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const payload = inbound(s.parent, delegation, { omitTask: true });
	s.events.emit("message:inbound", payload);
	assert.equal(payload.handled, true);
	const content = String(s.sent[0].message.content);
	assert.ok(content.includes(delegation.requestId), content);
	assert.match(content, /no copy in sent\//);
});

test("a reply from another session to the delegate's request is not taken as its result", async () => {
	const s = await scoutSession();
	const delegation = s.entries[0].data as Delegation;
	const payload = inbound(s.parent, delegation);
	payload.envelope.from = "some-other-session";
	s.events.emit("message:inbound", payload);
	assert.equal(payload.handled, false);
	assert.equal(s.sent.length, 0);
	assert.deepEqual(s.statuses.at(-1), { key: "delegate", text: "<parent> 1 delegate running" });
});
