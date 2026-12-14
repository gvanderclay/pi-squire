import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { devNull } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { scratchDir, scratchRoot } from "../scratch.ts";
import { TreeProcess } from "../tree-process-harness.ts";
import { stopAncestors } from "../widget-ancestor-teardown.ts";

test("shutdown after a partial worker startup", async () => {
	const socket = join(scratchDir("tm-"), "tmux.sock");
	const run = (...args: string[]) => execFileSync("tmux", ["-S", socket, ...args], { encoding: "utf8" }).trim();
	const server = Number(run("-f", devNull, "new-session", "-dP", "-F", "#{pid}", "sleep 60"));
	const client = spawn("tmux", ["-S", socket, "-C", "attach-session"], { env: { ...process.env, TMUX: "" } });
	const workers: TreeProcess[] = [];
	try {
		await once(client.stdout, "data");
		// A worker that never reached boot rejects shutdown. Its sibling is live.
		workers.push(new TreeProcess(scratchRoot, "./fixtures/widget-ancestor.ts"));
		workers.push(new TreeProcess(scratchRoot, "./fixtures/widget-ancestor.ts"));
		await workers[1].command("boot", { session: "sibling" });
		const pids = [process.ppid, process.pid, server, client.pid, ...workers.map((worker) => worker.child.pid)];
		console.log(`shutdown: ${JSON.stringify({ dir: scratchRoot, pids })}`);
		await stopAncestors(workers, client, () => run("kill-server"));
	} finally {
		// Keep the reproduction safe if teardown regresses, but report any rescue.
		const live = workers.filter(({ child }) => child.exitCode === null && child.signalCode === null);
		const serving = spawnSync("tmux", ["-S", socket, "has-session"]).status === 0;
		if (live.length || (client.exitCode === null && client.signalCode === null) || serving) {
			console.log("emergency cleanup needed");
			await Promise.all(live.map((worker) => worker.kill()));
			client.kill();
			if (serving) run("kill-server");
		}
	}
});
