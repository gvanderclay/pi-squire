// Read-only projection. Shared ancestry locates records; only each direct
// parent's local child facts carry semantic results. Never imports outcomes.
import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { readChildRecords } from "./child-tasks.ts";
import { type Identity, maxDepth, readIdentity } from "./identity.ts";
import { isV2Start, START_TYPE, validateRecordTimes } from "./result-types.ts";
import { isStarted, type Recorded, type Results, type StartedRecorded, sessionIdOf } from "./results.ts";
import { sessionIsOwned } from "./session-owner.ts";
import { locatedRecord, recordLocator } from "./tmux.ts";
import { descendants, readTree, type TreeEntry } from "./tree-registry.ts";
import { assertRootPlacement } from "./window-placement.ts";

export function recordedIdentity(record: StartedRecorded): Identity | undefined {
	if (!recordLocator(record)) throw new Error(`invalid or unsupported window locator for delegation ${record.id}`);
	const durable: Identity | undefined = readIdentity(sessionIdOf(record));
	if (
		durable &&
		record.identity &&
		(durable.parent !== record.identity.parent ||
			durable.root !== record.identity.root ||
			durable.rootPlacement !== record.identity.rootPlacement ||
			durable.depth !== record.identity.depth)
	)
		throw new Error(`conflicting ownership for delegation ${record.id}`);
	const own: Identity | undefined = durable ?? record.identity;
	if (own) assertRootPlacement(own.rootPlacement);
	return own;
}
export function belongsTo(record: Recorded, ctx: ExtensionContext): boolean {
	if (!isStarted(record)) return record.parentId === ctx.sessionManager.getSessionId();
	if (record.identity?.parent && record.identity.parent !== ctx.sessionManager.getSessionId()) return false;
	if (!record.identity && ctx.sessionManager.getHeader?.()?.parentSession) return false;
	const identity: Identity | undefined = recordedIdentity(record);
	if (identity) return identity.parent === ctx.sessionManager.getSessionId();
	// Legacy starts without identity may be restored by their original session,
	// never by a branch copied into a fresh session file.
	return !ctx.sessionManager.getHeader?.()?.parentSession;
}
export function assertChildAuthority(
	record: StartedRecorded,
	ctx: ExtensionContext,
	operation: "resume" | "fork",
): void {
	const child: Identity | undefined = recordedIdentity(record);
	if (!belongsTo(record, ctx))
		throw new Error(
			`only direct parent ${child?.parent ?? "(original session)"} may ${operation} delegation ${record.id}; reopen that parent session`,
		);
	if (!child) throw new Error(`delegation ${record.id} has no original root placement identity; ${operation} refused`);
	const parent: Identity | undefined = readIdentity(ctx.sessionManager.getSessionId());
	if (
		child.root !== (parent?.root ?? ctx.sessionManager.getSessionId()) ||
		child.depth !== (parent?.depth ?? 0) + 1 ||
		(parent && child.rootPlacement !== parent.rootPlacement)
	)
		throw new Error(
			`delegation ${record.id} has inconsistent root/depth or rootPlacement ownership; ${operation} refused`,
		);
	if (child.depth > maxDepth())
		throw new Error(
			`delegation ${record.id} depth ${child.depth} exceeds maxDepth ${maxDepth()} in squire/settings.json`,
		);
}
export function assertResumeAuthority(record: StartedRecorded, ctx: ExtensionContext): void {
	assertChildAuthority(record, ctx, "resume");
	const child = recordedIdentity(record);
	if (!child) throw new Error(`delegation ${record.id} has no original root placement identity; resume refused`);
	const state = readTree(child.root);
	const newer: TreeEntry | undefined = newestSuccessor(state.entries, record.id);
	if (newer)
		throw new Error(
			`delegation ${record.id} was already resumed; resume its newest delegation ${newer.id} instead (it continues the same session)`,
		);
}
function newestSuccessor(entries: TreeEntry[], id: string): TreeEntry | undefined {
	const seen: Set<string> = new Set([id]);
	let newest: TreeEntry | undefined;
	let current: string = id;
	for (;;) {
		const next: TreeEntry | undefined = entries.find(
			(entry) => entry.resumedFrom === current && (entry.phase === "started" || entry.phase === "dispatched"),
		);
		if (!next) return newest;
		if (seen.has(next.id)) throw new Error("invalid shared resume chain; resume refused");
		seen.add(next.id);
		newest = next;
		current = next.id;
	}
}
export type VisibleFact = { record: Recorded; semantic?: Recorded; entry?: TreeEntry };
export type VisibleFacts = { records: Recorded[]; facts: VisibleFact[]; complete: boolean };

export function visibleRecords(results: Results, ctx: ExtensionContext): Recorded[] {
	return visibleRecordFacts(results, ctx).records;
}

/** Same scoped projection, with unoverlaid parent facts and explicit coverage for read-only summaries. */
export function visibleRecordFacts(
	results: Results,
	ctx: ExtensionContext,
	timeoutMs = 5000,
	notify = true,
	read: typeof readTree = readTree,
): VisibleFacts {
	const session: string = ctx.sessionManager.getSessionId();
	const root: string = readIdentity(session)?.root ?? session;
	const records: Map<string, Recorded> = new Map(results.list().map((record) => [record.id, record]));
	const semantic: Map<string, Recorded> = new Map(records);
	const parents: Map<string, Recorded[]> = new Map();
	let complete = true;
	let entries: TreeEntry[];
	try {
		entries = descendants(read(root, timeoutMs), session).filter((entry) => entry.phase !== "not-started");
	} catch (error) {
		if (notify)
			ctx.ui.notify(
				`delegate: descendant accounting unavailable: ${String(error)}; showing saved local children only.`,
				"warning",
			);
		return {
			records: [...records.values()],
			facts: [...records.values()].map((record) => ({ record, semantic: record })),
			complete: false,
		};
	}
	for (const entry of entries) {
		const local: Recorded | undefined = cachedParent(parents, entry.identity.parent, ctx, notify).find(
			(record) => record.id === entry.id,
		);
		if (rememberSemantic(semantic, entry.id, local)) complete = false;
		const record: Recorded = local ?? entry.launch ?? registryView(entry);
		if (reattached(entry, record) && isStarted(record)) {
			records.set(entry.id, {
				...record,
				identity: entry.identity,
				locator: recordLocator(entry) ?? recordLocator(record),
			});
		} else if (!records.has(entry.id)) records.set(entry.id, { ...record, identity: entry.identity });
	}
	const ordered: Recorded[] = hierarchy(withCloses(records, entries), session);
	return {
		records: ordered,
		facts: ordered.map((record) => ({
			record,
			semantic: semantic.get(record.id),
			entry: entries.find((entry) => entry.id === record.id),
		})),
		complete,
	};
}
function cachedParent(
	parents: Map<string, Recorded[]>,
	parent: string,
	ctx: ExtensionContext,
	notify: boolean,
): Recorded[] {
	let records: Recorded[] | undefined = parents.get(parent);
	if (!records) {
		records = parentRecords(parent, ctx, notify);
		parents.set(parent, records);
	}
	return records;
}
function rememberSemantic(semantic: Map<string, Recorded>, id: string, local: Recorded | undefined): boolean {
	if (local && !semantic.has(id)) semantic.set(id, local);
	return !semantic.has(id);
}
function reattached(entry: TreeEntry, record: Recorded): boolean {
	return entry.gone === true && !entry.finished && sessionIsOwned(entry.sessionId) && isStarted(record);
}
function withCloses(records: Map<string, Recorded>, entries: TreeEntry[]): Recorded[] {
	for (const entry of entries) {
		const record: Recorded | undefined = records.get(entry.id);
		if (entry.closed && record && isStarted(record)) records.set(entry.id, { ...record, closed: true });
	}
	return [...records.values()];
}
function parentRecords(parent: string, ctx: ExtensionContext, notify: boolean): Recorded[] {
	try {
		const records = readChildRecords(parent, true);
		for (const record of records) if (isStarted(record)) validateRecordTimes(record);
		return records;
	} catch (error) {
		if (notify)
			ctx.ui.notify(
				`delegate: child facts for ${parent} unavailable: ${String(error)}; showing registry metadata only.`,
				"warning",
			);
		return [];
	}
}
export function restoredStarts(ctx: ExtensionContext): StartedRecorded[] {
	const session: string = ctx.sessionManager.getSessionId();
	const root: string = readIdentity(session)?.root ?? session;
	return readTree(root)
		.entries.filter((entry) => entry.identity.parent === session && entry.phase === "started")
		.flatMap((entry) => (entry.launch && entry.requestId && recordLocator(entry) ? [entry.launch] : []));
}
function registryView(entry: TreeEntry): StartedRecorded {
	return {
		id: entry.id,
		sessionId: entry.sessionId,
		identity: entry.identity,
		accountingOnly: true,
		agent: entry.identity.agent,
		autoExit: entry.identity.autoExit,
		model: "unknown",
		thinking: "unknown",
		...(recordLocator(entry) ? { locator: recordLocator(entry) } : {}),
		requestId: entry.requestId ?? "not-recorded",
		cwd: entry.cwd,
		sessionDir: entry.sessionDir,
		workspace: entry.workspace,
		resumedFrom: entry.resumedFrom,
		forkedFrom: entry.forkedFrom,
	};
}
function hierarchy(records: Recorded[], viewer: string): Recorded[] {
	const byParent: Map<string, Recorded[]> = new Map();
	const latest: Map<string, string> = new Map();
	for (const record of records) {
		const parent: string = isStarted(record) ? (record.identity?.parent ?? viewer) : record.parentId;
		byParent.set(parent, [...(byParent.get(parent) ?? []), record]);
		if (isStarted(record)) latest.set(sessionIdOf(record), record.id);
	}
	const ordered: Recorded[] = [];
	const seen: Set<string> = new Set();
	const walk = (parent: string): void => {
		for (const record of byParent.get(parent) ?? []) {
			if (seen.has(record.id)) continue;
			seen.add(record.id);
			ordered.push(record);
			if (isStarted(record) && latest.get(sessionIdOf(record)) === record.id) walk(sessionIdOf(record));
		}
	};
	walk(viewer);
	return [...ordered, ...records.filter((record) => !seen.has(record.id))];
}
/** A view can know terminal accounting while its owner has not received mail. */
export function accountingFor(record: StartedRecorded): string | undefined {
	if (!record.identity) return undefined;
	let entry: TreeEntry | undefined;
	try {
		entry = readTree(record.identity.root).entries.find((item) => item.id === record.id);
	} catch {
		return "unavailable";
	}
	if (!entry) return undefined;
	if (entry.closed) return "closed";
	if (entry.closing) return "closing";
	if (entry.finished) return "finished";
	if (entry.gone) return sessionIsOwned(entry.sessionId) ? "reattached" : "gone";
	return entry.phase;
}
export function historicalRecord(id: string, ctx: ExtensionContext): StartedRecorded | undefined {
	let found: StartedRecorded | undefined;
	for (const entry of ctx.sessionManager.getEntries())
		if (entry.type === "custom" && ["delegate", START_TYPE].includes(entry.customType)) {
			const value = entry.data as StartedRecorded | undefined;
			if (entry.customType === START_TYPE && !isV2Start(value))
				throw new Error("invalid v2 delegate start; historical lookup refused");
			if (!found && value?.id === id && typeof value.requestId === "string") found = locatedRecord(value);
		}
	return found;
}
