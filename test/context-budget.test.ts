import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { after, beforeEach, test } from "node:test";
import { agentDir, agentFile, cleanup, DELEGATION_TOOLS, resetRoot, session, writeAgent } from "./harness.ts";
import { policy } from "./routing-fixtures.ts";

beforeEach(() => resetRoot());
after(() => cleanup());

// Descriptions and serialized input/output schemas, not billed tokens. A discovery-capable
// parent declares only start and close; the other four stay callable on demand.
const BUDGET = 14_400;
const DECLARED_BUDGET = 3_850;
const ROUTED_BUDGET = 5_300;
const COORDINATOR_BUDGET = 3_900;
const DECLARED = ["delegate", "delegation_close"];

test("the three-role description and leaf instruction stay concise", async (t) => {
	for (const [name, description] of [
		["explorer", "Read-only code and docs research; cites sources."],
		["implementer", "Edits code, runs tests and updates docs."],
		["reviewer", "Read-only diff review on request."],
	])
		writeAgent(name, agentFile({ description, routing_profile: name }));
	const parent = session();
	await parent.start();
	const description = parent.tool("delegate").description;
	const address = "550e8400-e29b-41d4-a716-446655440000";
	const child = session({ parentEnv: address });
	await child.start();
	const prompt = (await child.prepare()).systemPromptOptions.sections.squire_delegate_task;
	t.diagnostic(`three-role description: ${description.length}; leaf: ${prompt.length} characters`);
	assert.ok(description.length <= 500, description);
	assert.ok(prompt.length <= 320, prompt);
	assert.equal(prompt.split(address).length, 2);
});

test("refresh shows only configured routing defaults and review requirements", async () => {
	writeAgent("worker", agentFile({ routing_profile: "worker" }));
	writeAgent("reviewer", agentFile({ routing_profile: "reviewer" }));
	const s = session();
	await s.start();
	const path = join(agentDir, "squire", "routing.json");
	const config = policy();
	const defaults = { category: "standard", data: "unknown" } as const;
	config.profiles.worker.defaults = defaults;
	writeFileSync(path, JSON.stringify(config));
	await s.prepare();
	const mixed = s.tool("delegate").description;
	assert.match(mixed, /required unless shown/);
	assert.match(mixed, /worker — worker \(defaults: standard\/unknown\)/);
	assert.match(mixed, /reviewer — reviewer \(routing.review.authors required\)/);
	config.profiles.reviewer.defaults = defaults;
	writeFileSync(path, JSON.stringify(config));
	await s.prepare();
	const shared = s.tool("delegate").description;
	assert.match(shared, /All roles: routing.category\/data defaults to standard\/unknown/);
	assert.match(shared, /routing.review.authors required/);
	writeFileSync(path, "invalid");
	await s.prepare();
	assert.doesNotMatch(s.tool("delegate").description, /standard\/unknown/);
});

function sizes(s: ReturnType<typeof session>, names: readonly string[]): Record<string, number> {
	return Object.fromEntries(
		names.map((name) => {
			const tool = s.tool(name);
			return [
				name,
				tool.description.length + JSON.stringify(tool.parameters).length + JSON.stringify(tool.outputSchema).length,
			];
		}),
	);
}

function total(sizes: Record<string, number>): number {
	return Object.values(sizes).reduce((sum, size) => sum + size, 0);
}

test("the delegation tools' model-facing metadata stays within its budget", async (t) => {
	writeAgent("scout", agentFile({ description: "Looks things up" }));
	const s = session();
	await s.start();
	const measured = sizes(s, DELEGATION_TOOLS);
	t.diagnostic(`delegation tool metadata: ${total(measured)} characters; ${JSON.stringify(measured)}`);
	assert.ok(
		total(measured) <= BUDGET,
		`${total(measured)} characters over a budget of ${BUDGET}: ${JSON.stringify(measured)}`,
	);
});

test("the tools a parent with codemode starts with declared stay within their budget", async (t) => {
	writeAgent("scout", agentFile({ description: "Looks things up" }));
	const s = session({ activeTools: ["read", "bash", "codemode", ...DECLARED] });
	await s.start();
	// Measure what is active, not what is registered deferred: an active deferred tool is declared.
	const active = s.pi.getActiveTools();
	const declared = DELEGATION_TOOLS.filter((name) => active.includes(name));
	assert.deepEqual(declared, DECLARED);
	const measured = sizes(s, declared);
	t.diagnostic(`declared tool metadata: ${total(measured)} characters; ${JSON.stringify(measured)}`);
	assert.ok(
		total(measured) <= DECLARED_BUDGET,
		`${total(measured)} characters over a budget of ${DECLARED_BUDGET}: ${JSON.stringify(measured)}`,
	);
});

test("a routed roster's declared tools stay within their budget", async (t) => {
	// The same agent as above, now with routing parameters.
	writeAgent("scout", agentFile({ description: "Looks things up", routing_profile: "worker" }));
	const s = session({ activeTools: ["read", "bash", "codemode", ...DECLARED] });
	await s.start();
	const active = s.pi.getActiveTools();
	const declared = DELEGATION_TOOLS.filter((name) => active.includes(name));
	assert.deepEqual(declared, DECLARED);
	const measured = sizes(s, declared);
	t.diagnostic(`routed declared tool metadata: ${total(measured)} characters; ${JSON.stringify(measured)}`);
	assert.ok(
		total(measured) <= ROUTED_BUDGET,
		`${total(measured)} characters over a budget of ${ROUTED_BUDGET}: ${JSON.stringify(measured)}`,
	);
});

test("a coordinator under codemode declares only its always-active delegation tools", async (t) => {
	mkdirSync(join(agentDir, "squire"), { recursive: true });
	writeFileSync(join(agentDir, "squire", "settings.json"), JSON.stringify({ maxDepth: 2 }));
	writeAgent("scout", agentFile({ description: "Looks things up" }));
	writeAgent("coordinator", agentFile({ allow_nested_delegation: "true" }));
	const parent = session();
	await parent.start();
	const launched = await parent.toolCall("delegate", { agent: "coordinator", task: "coordinate" });
	const id = (launched.structuredContent as { id: string }).id;
	const child = session({ parent: id, activeTools: ["read", "bash", "codemode"] });
	await child.start();
	const prompt = (await child.prepare()).systemPromptOptions.sections.squire_delegate_task;
	assert.ok(prompt.length <= 420, prompt);
	const declared = DELEGATION_TOOLS.filter((name) => child.pi.getActiveTools().includes(name));
	assert.deepEqual(declared, DECLARED);
	const measured = sizes(child, declared);
	t.diagnostic(`coordinator declared metadata: ${total(measured)} characters; ${JSON.stringify(measured)}`);
	assert.ok(total(measured) <= COORDINATOR_BUDGET, JSON.stringify(measured));
	await child.shutdown();
	await parent.shutdown();
});
