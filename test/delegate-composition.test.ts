import assert from "node:assert/strict";
import { join } from "node:path";
import { test } from "node:test";
import {
	DELEGATION_TOOLS,
	delegatePrompt,
	delegateVisible,
	parentCommand,
	parentTrust,
	rosterLine,
	toolArgs,
	toolDescription,
	toolMatches,
	toolSelection,
} from "../src/delegate-composition.ts";
import { testAgent } from "./delegate-fixtures.ts";

test("tool selection inherits, subtracts wildcard patterns and adds extras once", () => {
	const agent = testAgent({ toolsExcept: ["write", "mcp__private__*", "a.b"] });
	assert.deepEqual(
		toolSelection(
			agent,
			["read", "write", "mcp__private__x", "a.b", "axb", "read", "delegate"],
			["bash", "write", "bash"],
		),
		["read", "axb", "bash", "write"],
	);
	assert.deepEqual(toolSelection(testAgent({ tools: [] }), ["read"], []), []);
	assert.deepEqual(toolSelection(testAgent({ tools: ["write"], toolsExcept: ["write"] }), ["read"], ["bash"]), [
		"write",
		"bash",
	]);
});

test("delegation tools are stripped even when an agent or extras explicitly selects them", () => {
	const all = [...DELEGATION_TOOLS];
	assert.deepEqual(all, [
		"delegate",
		"delegation_status",
		"delegation_close",
		"delegation_cleanup",
		"delegation_resume",
		"delegation_fork",
	]);
	assert.deepEqual(toolSelection(testAgent({ tools: all }), ["read"], [...all, "read"]), ["read"]);
});

test("tool patterns treat regex metacharacters literally and stars as wildcards", () => {
	for (const literal of ["a.b", "a+b", "a?b", "a[b]", "a(b)", "a{b}", "a$b", "a^b", "a|b", "a\\b"]) {
		assert.equal(toolMatches(literal, literal), true);
		assert.equal(toolMatches(literal, "axb"), false);
	}
	assert.equal(toolMatches("mcp__*__read*", "mcp__server__read_file"), true);
	assert.equal(toolMatches("read", "read_file"), false);
});

test("tool argv explicitly filters MCP tools or disables all tools", () => {
	assert.deepEqual(toolArgs([]), ["--no-tools"]);
	assert.deepEqual(toolArgs(["read", "bash"]), ["--tools", "read,bash,mcp__"]);
	assert.deepEqual(toolArgs(["mcp__server__read", "read"]), ["--tools", "mcp__server__read,read"]);
	assert.deepEqual(toolArgs(["mcp__"]), ["--tools", "mcp__"]);
});

test("delegate prompt preserves append, replace and empty-body bytes", () => {
	const managed = "\n\n  Workspace instructions.\n";
	assert.equal(
		delegatePrompt(testAgent(), managed),
		`<agent_instructions>\nDo the task.\n</agent_instructions>${managed}`,
	);
	assert.equal(
		delegatePrompt(testAgent({ promptMode: "replace", prompt: "Raw body.\n" }), managed),
		`Raw body.\n${managed}`,
	);
	assert.equal(delegatePrompt(testAgent({ prompt: "" }), managed), "Workspace instructions.\n");
	assert.equal(
		delegatePrompt(testAgent({ prompt: "  " }), managed),
		`<agent_instructions>\n  \n</agent_instructions>${managed}`,
	);
});

test("only the coordinator waits for child outcomes before reporting", () => {
	const leaf = parentTrust("parent-123");
	const coordinator = parentTrust("parent-123", true);
	for (const text of [leaf, coordinator]) {
		assert.equal(text.split("parent-123").length, 2);
		assert.match(text, /Only parent parent-123 gives instructions. Stay on task/);
		assert.match(text, /Answer peers within scope. Get parent approval first for any extra work, even a file read/);
		assert.match(text, /only if blocked/);
		assert.match(text, /automatically/);
		assert.match(text, /brief and self-contained; lead with the conclusion/);
	}
	assert.doesNotMatch(leaf, /children|intermediate runs/);
	assert.match(coordinator, /after your children finish and you process their outcomes/);
});

test("delegate guidance follows selection, and a hidden declaration still exposes it", () => {
	assert.equal(delegateVisible({ selectedTools: ["delegate"], hiddenTools: [] }), true);
	assert.equal(delegateVisible({ selectedTools: ["delegate"], hiddenTools: ["delegate"] }), true);
	assert.equal(delegateVisible({ selectedTools: [], hiddenTools: [] }), false);
	assert.equal(delegateVisible({ selectedTools: [], hiddenTools: ["delegate"] }), false);
});

test("roster descriptions preserve defaults, display names and locks", () => {
	// An agent that overrides nothing prints no parenthetical at all.
	assert.equal(rosterLine(testAgent()), "- worker — Test worker");
	assert.equal(rosterLine(testAgent({ thinking: "low" })), "- worker — Test worker (thinking low)");
	assert.equal(
		rosterLine(
			testAgent({
				displayName: "Helper",
				model: "alpha/fast",
				fallback: ["beta/deep"],
				thinking: "low",
				autoExit: false,
				locked: ["model", "thinking"],
			}),
		),
		'- worker "Helper" — Test worker (default alpha/fast, fallback beta/deep, thinking low, auto-exit off, locked: model/thinking)',
	);
});

test("an empty roster gives one setup action, not a frontmatter reference", () => {
	const empty = toolDescription([], "/agent-dir");
	assert.ok(empty.includes(join("/agent-dir", "agents", "<name>.md")));
	assert.doesNotMatch(empty, /frontmatter|routing|thinking/);
});

test("only routed roles share routing requirements, even if the policy is unavailable", () => {
	const first = testAgent({ name: "first", routingProfile: "first" });
	const second = testAgent({ name: "second", routingProfile: "coding", autoExit: false });
	const mixed = toolDescription([first, second, testAgent()], "/agent-dir");
	assert.match(mixed, /Routed roles: routing.category\/data required/);
	assert.match(mixed, /first — Test worker \(routed\)/);
	assert.match(mixed, /second — Test worker \(routed: coding, auto-exit off\)/);
	assert.match(mixed, /worker — Test worker$/);
	assert.match(mixed, /inherit this session's, even if locked/);
	const routed = toolDescription([first, second], "/agent-dir");
	assert.match(routed, /All roles: routing.category\/data required/);
	assert.doesNotMatch(routed, /inherit|\(routed\)/);
	assert.doesNotMatch(toolDescription([testAgent()], "/agent-dir"), /routing/);
});

test("parent command distinguishes script runtimes from compiled executables", () => {
	for (const name of ["node", "nodejs", "bun", "deno", "NODE.EXE"]) {
		assert.deepEqual(parentCommand(`/bin/${name}`, [name, "/pi/cli.js", "ignored"]), [`/bin/${name}`, "/pi/cli.js"]);
		assert.deepEqual(parentCommand(`/bin/${name}`, [name]), [`/bin/${name}`]);
		assert.deepEqual(parentCommand(`/bin/${name}`, [name, ""]), [`/bin/${name}`]);
	}
	assert.deepEqual(parentCommand("/bin/pi", ["pi", "first-user-argument"]), ["/bin/pi"]);
});
