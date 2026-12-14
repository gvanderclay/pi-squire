import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { delimiter, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const base = join(import.meta.dirname, "../.scratch/tmp");

export function startRun(): string {
	mkdirSync(base, { recursive: true });
	const dir = mkdtempSync(join(base, "run-"));
	process.once("exit", () => finishRun(dir));
	if (!import.meta.main) {
		// A directly invoked test owns the files, but shares the caller's process group.
		const interrupt = (signal: NodeJS.Signals): void => finishRun(dir, signal);
		process.once("SIGINT", interrupt);
		process.once("SIGTERM", interrupt);
	}
	for (const key of ["TMPDIR", "TEMP", "TMP", "SQUIRE_TEST_TMPDIR"]) process.env[key] = dir;
	process.env.HOME = join(dir, "home");
	mkdirSync(process.env.HOME);
	delete process.env.PI_CODING_AGENT_DIR;
	delete process.env.XDG_STATE_HOME;
	// Non-Git fixtures must not discover the checkout containing .scratch.
	process.env.GIT_CEILING_DIRECTORIES = [base, process.env.GIT_CEILING_DIRECTORIES].filter(Boolean).join(delimiter);
	return dir;
}

function finishRun(root: string, signal?: NodeJS.Signals): void {
	rmSync(root, { recursive: true, force: true });
	if (signal) process.kill(process.pid, signal);
}

// Test-file processes outlive `node --test` and keep writing, so the run's
// directory is removed only after the whole group is gone.
async function stopGroup(pid: number, signal: NodeJS.Signals): Promise<void> {
	let send: NodeJS.Signals | 0 = signal;
	for (let waited = 0; ; waited += 25) {
		try {
			process.kill(-pid, waited < 1000 ? send : "SIGKILL");
		} catch (error) {
			// Darwin's killpg1 answers EPERM, not ESRCH, while only zombies remain:
			// https://raw.githubusercontent.com/apple-oss-distributions/xnu/main/bsd/kern/kern_sig.c
			const code = (error as NodeJS.ErrnoException).code;
			if (code === "ESRCH" || (code === "EPERM" && process.platform === "darwin")) return;
			throw error;
		}
		send = 0;
		await delay(25);
	}
}

if (import.meta.main) {
	const root = startRun();
	const args = process.argv.slice(2);
	const run = spawn(process.execPath, ["--test", ...(args.length ? args : ["test/*.test.ts"])], {
		detached: true,
		stdio: "inherit",
	});
	const exited = once(run, "exit");
	const interrupt = Promise.withResolvers<NodeJS.Signals>();
	process.on("SIGINT", interrupt.resolve);
	process.on("SIGTERM", interrupt.resolve);
	const interrupted = await Promise.race([interrupt.promise, exited.then(() => undefined)]);
	if (run.pid) await stopGroup(run.pid, interrupted ?? "SIGTERM");
	await exited;
	process.off("SIGINT", interrupt.resolve);
	process.off("SIGTERM", interrupt.resolve);
	const signal = interrupted ?? run.signalCode;
	if (signal) finishRun(root, signal);
	process.exitCode = run.exitCode ?? 1;
}
