// Read-only direct-child adapter. Results remains the task/result authority.
// Rows are keyed by native session id, never by a mutable title or launch id.
import { windowFacts } from "./locators.ts";
import { CHECK_VIEW, type CheckProgress, type CheckRun, checkLabel } from "./result-check.ts";
import { isStarted, locateSession, type Results, recordedName, type StartedRecorded, sessionIdOf } from "./results.ts";
import { sessionIsOwned } from "./session-owner.ts";
import type { Activity } from "./widget-activity.ts";
import { WidgetTitleMirrors } from "./widget-title.ts";
import { WidgetTitleFiles } from "./widget-title-file.ts";
import type { WindowState, WindowStates } from "./window-state.ts";

export type DelegateRow = {
	key: string;
	sessionId: string;
	launchId: string;
	parentKey?: string;
	depth?: number;
	descendantCount?: number;
	expanded?: boolean;
	identity: string;
	agent?: string;
	title: string | undefined;
	state: string;
	running: boolean;
	window: WindowState;
	model: string;
	/** Transcript mtime is a last-active hint, not proof of tool activity. */
	lastActive: number | undefined;
	activity?: Activity;
	check?: {
		commands: readonly string[];
		progress?: CheckProgress;
		runs?: CheckRun[];
		retained: boolean;
	};
};

function checkRow(record: StartedRecorded, now: number): DelegateRow["check"] {
	const view = record[CHECK_VIEW];
	const result = record.result?.check;
	if (!record.check || (!view && !result)) return;
	return {
		commands: record.check.commands,
		progress: view?.state === "verifying" ? view.progress : undefined,
		runs: result?.runs,
		retained: result?.status === "pass" ? now - (record.settledAt ?? 0) < 3000 : !!view,
	};
}

function activeRow({ row }: Entry): boolean {
	return row.running || !!row.check?.retained;
}

export function canExpand(row: DelegateRow): boolean {
	return (
		!!row.descendantCount || (!!row.check && row.check.commands.length > 1 && !!(row.check.progress || row.check.runs))
	);
}

/** All eligible rows remain available; only this viewport incurs metadata I/O. */
export type MetadataViewport = { offset: number; limit: number };
type Metadata = {
	titles: Pick<WidgetTitleFiles, "read" | "clear">;
	mirrors: Pick<WidgetTitleMirrors, "read" | "clear">;
	locate: typeof locateSession;
};
type Located = { locator: string; path: string };
type Entry = { record: StartedRecorded; row: DelegateRow };

function candidates(results: Results): StartedRecorded[] {
	const sessions = new Map<string, StartedRecorded>();
	for (const record of results.list()) {
		if (!isStarted(record)) continue;
		const key: string = sessionIdOf(record);
		sessions.delete(key);
		sessions.set(key, record);
	}
	return [...sessions.values()].reverse().filter((record) => !record.closed);
}

function rowVisible(
	record: StartedRecorded,
	working: boolean,
	window: WindowState,
	current: boolean,
	retained: boolean,
): boolean {
	return retained || (window !== "gone" && (working || ((!!record.result || current) && window === "running")));
}

/** Independently refreshable metadata cache, with no writes to Results or shared accounting. */
export class DirectDelegateView {
	private readonly metadata: Metadata;
	private readonly paths = new Map<string, Located>();

	constructor(metadata: Partial<Metadata> = {}) {
		this.metadata = {
			titles: new WidgetTitleFiles(),
			mirrors: new WidgetTitleMirrors(),
			locate: locateSession,
			...metadata,
		};
	}

	clear(): void {
		this.metadata.titles.clear();
		this.metadata.mirrors.clear();
		this.paths.clear();
	}

	needsWindows(results: Results): boolean {
		return candidates(results).some((record) => {
			if (!record.gone || record.result || windowFacts(record).retainedAfterExit) return true;
			try {
				return sessionIsOwned(sessionIdOf(record));
			} catch {
				return false;
			}
		});
	}

	read(
		results: Results,
		windows: WindowStates,
		sessionDir: string | undefined,
		viewport: MetadataViewport = { offset: 0, limit: 3 },
		currentWindows: ReadonlyMap<string, import("./locators.ts").WindowRecord> = new Map(),
		visibleKeys?: ReadonlySet<string>,
	): DelegateRow[] {
		const running: Set<string> = new Set(results.running().map((record) => record.id));
		const entries: Entry[] = [];
		const now = Date.now();
		for (const saved of candidates(results)) {
			const current = currentWindows.get(saved.id);
			const record: StartedRecorded = current ? { ...saved, ...current } : saved;
			const retained = !!windowFacts(record).retainedAfterExit && windows.listed(record);
			if (!retained && record.gone && !record.result && !current) continue;
			// A verified exact live pane wins over list-windows pane_dead for another active pane.
			const window: WindowState = current ? "running" : windows.state(record);
			const working: boolean = running.has(record.id);
			const check = checkRow(record, now);
			if (!check?.retained && !rowVisible(record, working, window, !!current, retained)) continue;
			entries.push({ record, row: this.row(record, working, window, check) });
		}
		const ordered: Entry[] = [...entries.filter(activeRow), ...entries.filter((entry) => !activeRow(entry))];
		return ordered.map(({ record, row }, index) => {
			if (visibleKeys ? visibleKeys.has(row.key) : index >= viewport.offset && index < viewport.offset + viewport.limit)
				this.enrich(record, row, sessionDir);
			return row;
		});
	}

	private row(
		record: StartedRecorded,
		working: boolean,
		window: DelegateRow["window"],
		check: DelegateRow["check"],
	): DelegateRow {
		const sessionId: string = sessionIdOf(record);
		const running = working && !check;
		let state = running ? "running" : record.result?.status;
		if (record[CHECK_VIEW]?.state === "verifying") state = "verifying";
		if (record.result?.check) state = checkLabel(record.result.check);
		return {
			key: sessionId,
			sessionId,
			launchId: record.id,
			parentKey: record.identity?.parent,
			identity: recordedName(record),
			agent: record.agent,
			title: undefined,
			lastActive: undefined,
			state: state ?? (record.gone ? "missing" : "unknown"),
			check,
			running,
			window,
			model: record.result?.finishedModel ?? record.model,
		};
	}

	private path(record: StartedRecorded, sessionDir: string | undefined): string | undefined {
		const locator: string = JSON.stringify([
			sessionIdOf(record),
			record.sessionPath,
			record.result?.sessionPath,
			record.sessionDir,
			sessionDir,
		]);
		const cached: Located | undefined = this.paths.get(record.id);
		if (cached?.locator === locator) return cached.path;
		const path: string | undefined = this.metadata.locate({ ...record }, sessionDir);
		if (path) this.paths.set(record.id, { locator, path });
		else this.paths.delete(record.id); // No negative cache: first transcript flush must become discoverable.
		return path;
	}

	private enrich(record: StartedRecorded, row: DelegateRow, sessionDir: string | undefined): void {
		const disk = this.metadata.titles.read(this.path(record, sessionDir), row.sessionId);
		if (!disk) this.paths.delete(record.id); // Missing/replaced/mismatched files are rediscovered next refresh.
		const name: string | undefined = disk?.name ?? this.metadata.mirrors.read(row.sessionId);
		row.title = name && name !== row.identity ? name : undefined;
		row.lastActive = disk?.modified;
	}
}

export function delegateTree(rows: DelegateRow[], viewer: string, expanded: ReadonlySet<string>): DelegateRow[] {
	const children = new Map<string, DelegateRow[]>();
	const keys = new Set(rows.map((row) => row.key));
	for (const row of rows) {
		const parent = row.parentKey && keys.has(row.parentKey) ? row.parentKey : viewer;
		const siblings = children.get(parent) ?? [];
		siblings.push(row);
		children.set(parent, siblings);
	}
	const count = (key: string): number =>
		(children.get(key) ?? []).reduce((total, child) => total + 1 + count(child.key), 0);
	const visible: DelegateRow[] = [];
	const walk = (parent: string, depth: number): void => {
		for (const row of children.get(parent) ?? []) {
			row.depth = depth;
			row.descendantCount = count(row.key);
			row.expanded = expanded.has(row.key);
			visible.push(row);
			if (expanded.has(row.key)) walk(row.key, depth + 1);
		}
	};
	walk(viewer, 0);
	return visible;
}
