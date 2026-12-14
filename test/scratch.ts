import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { startRun } from "../scripts/run-tests.ts";

// A direct `node --test <file>` owns a run too. Subprocesses inherit its
// directory but never register cleanup for someone else's path.
export const scratchRoot = process.env.SQUIRE_TEST_TMPDIR === tmpdir() ? tmpdir() : startRun();

export function scratchDir(prefix: string): string {
	return mkdtempSync(join(scratchRoot, prefix));
}
