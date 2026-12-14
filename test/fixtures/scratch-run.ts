import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, sep } from "node:path";
import { after, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { cleanup, resetRoot, session, writeAgent } from "../harness.ts";

after(cleanup);

test("leave a launch prompt and a subprocess file for the runner", async () => {
	resetRoot();
	writeAgent("scout", "Look things up.");
	const s = session();
	await s.delegate("scout inspect the fixture");
	const { argv } = s.tmux.opened[0];
	const prompt = String(argv[argv.indexOf("--append-system-prompt") + 1]);
	assert.ok(existsSync(prompt));
	assert.ok(prompt.startsWith(tmpdir() + sep), prompt);
	assert.ok(homedir().startsWith(tmpdir() + sep), "home must be inside this run");
	execFileSync(process.execPath, [
		"-e",
		`require("node:fs").writeFileSync(require("node:path").join(require("node:os").tmpdir(), "child.txt"), "test")`,
	]);
	assert.ok(existsSync(join(tmpdir(), "child.txt")));
	console.log(`scratch: ${tmpdir()}`);
	if (process.env.SQUIRE_FIXTURE_OUTCOME === "failing") assert.fail("intentional fixture failure");
	if (process.env.SQUIRE_FIXTURE_OUTCOME === "interrupted") {
		process.kill(process.pid, "SIGTERM");
		await delay(5000);
		assert.fail("test process survived termination");
	}
});
