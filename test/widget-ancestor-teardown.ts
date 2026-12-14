import type { ChildProcess } from "node:child_process";
import { once } from "node:events";
import type { TreeProcess } from "./tree-process-harness.ts";

async function stopWorker(worker: TreeProcess): Promise<void> {
	try {
		await worker.command("shutdown");
	} finally {
		await worker.kill();
	}
}

async function stopClient(client: ChildProcess | undefined): Promise<void> {
	if (!client?.pid || client.exitCode !== null || client.signalCode !== null) return;
	const exited = once(client, "exit");
	client.kill("SIGHUP");
	await exited;
}

export async function stopAncestors(
	workers: TreeProcess[],
	attached: ChildProcess | undefined,
	stopServer: () => void,
): Promise<void> {
	const results = await Promise.allSettled([
		...workers.map(stopWorker),
		stopClient(attached),
		Promise.resolve().then(stopServer),
	]);
	for (const result of results) {
		if (result.status === "rejected") throw result.reason;
	}
}
