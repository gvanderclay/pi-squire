import { stripVTControlCharacters } from "node:util";
import type { Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import { activityCounts } from "./results-presentation.ts";
import type { Breadcrumb, WidgetIdentity } from "./widget-ancestors.ts";
import { canExpand, type DelegateRow } from "./widget-data.ts";

export type WidgetTheme = Pick<Theme, "fg" | "bold">;

/** Foreign names and labels are text, not terminal commands or multiline layout. */
export function widgetText(value: string): string {
	return [...stripVTControlCharacters(value).replace(/\s+/g, " ")]
		.filter((character) => {
			const code: number = character.codePointAt(0) ?? 0;
			return code >= 32 && (code < 127 || code > 159);
		})
		.join("")
		.trim()
		.slice(0, 2048);
}

export function widgetName(row: WidgetIdentity): string {
	const prefix = row.agent ? `${row.agent}-` : "";
	return widgetText(
		prefix && row.identity.startsWith(prefix) && row.identity.length > prefix.length
			? row.identity.slice(prefix.length)
			: row.identity,
	);
}

function age(timestamp: number, now: number): string {
	const minutes: number = Math.floor(Math.max(0, now - timestamp) / 60_000);
	if (minutes < 1) return "just now";
	if (minutes < 60) return `${minutes}m ago`;
	return `${Math.floor(minutes / 60)}h ago`;
}

function appearance(row: DelegateRow): {
	icon: string;
	color: "accent" | "success" | "warning" | "error" | "thinkingHigh" | "dim";
} {
	if (row.running) return { icon: "◌", color: "accent" };
	if (row.state === "verifying") return { icon: "◈", color: "thinkingHigh" };
	if (row.state === "canceled") return { icon: "⊘", color: "dim" };
	if (row.state === "done" || row.state === "verified") return { icon: "✓", color: "success" };
	if (row.state === "failed" || row.state === "check failed") return { icon: "✗", color: "error" };
	return { icon: "!", color: "warning" };
}

function roleLabel(agent: string | undefined, room: number, theme: WidgetTheme): string {
	const role = widgetText(agent ?? "");
	if (!role || visibleWidth(` · ${role}`) > room) return "";
	switch (role) {
		case "explorer":
			return ` · ${theme.fg("syntaxKeyword", role)}`;
		case "implementer":
			return ` · ${theme.fg("success", role)}`;
		case "reviewer":
			return ` · ${theme.fg("syntaxType", role)}`;
		default:
			return ` · ${theme.fg("muted", role)}`;
	}
}

function metadata(row: DelegateRow, width: number, coreWidth: number, now: number): string {
	const model: string = widgetText(row.model.split("/").slice(1).join("/") || row.model);
	const seen: string = row.check || row.lastActive === undefined ? "" : `active ${age(row.lastActive, now)}`;
	const columns: string[] = [seen, model].filter(Boolean);
	// Remove model, then active-age, before sacrificing identity/state/title.
	while (columns.length && coreWidth + visibleWidth(` · ${columns.join(" · ")}`) > width) columns.pop();
	return columns.length ? ` · ${columns.join(" · ")}` : "";
}

function entry(row: DelegateRow, width: number, connector: string, theme: WidgetTheme, now: number): string {
	const { icon, color } = appearance(row);
	const state: string = widgetText(row.state);
	const name: string = widgetName(row);
	if (width < 16) return truncateToWidth(`${theme.fg(color, icon)} ${theme.bold(name)}`, width);
	const prefix: string = `${theme.fg("dim", connector)} ${theme.fg(color, icon)} `;
	const status: string = ` · ${theme.fg(color, state)}`;
	const count = !row.expanded && row.descendantCount ? theme.fg("dim", ` +${row.descendantCount}`) : "";
	const core: number = visibleWidth(prefix + name + status + count);
	const role: string = roleLabel(row.agent, width - core, theme);
	const suffix: string = role + status;
	const title: string = widgetText(row.title ?? "");
	const preferred: number = core + visibleWidth(role) + (title ? Math.min(24, visibleWidth(title)) + 2 : 0);
	const extra: string = metadata(row, width, preferred, now);
	const room: number = Math.max(1, width - visibleWidth(prefix + suffix + extra + count));
	const identity: string = truncateToWidth(name, room);
	const titleRoom: number = room - visibleWidth(identity) - 2;
	const description: string = title && title !== name && titleRoom >= 4 ? `  ${truncateToWidth(title, titleRoom)}` : "";
	return truncateToWidth(
		`${prefix}${theme.bold(identity)}${description}${suffix}${theme.fg("dim", extra)}${count}`,
		width,
	);
}

/** One secondary line for each running task. */
export function activityLine(row: DelegateRow, width: number, last: boolean, theme: WidgetTheme): string | undefined {
	if (!row.running) return;
	const prefix: string = last ? "   └─ " : "│  └─ ";
	return truncateToWidth(theme.fg("dim", `${prefix}working...`), width);
}

function elapsed(ms: number): string {
	const seconds = Math.max(0, Math.floor(ms / 1000));
	return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

type RowCheck = NonNullable<DelegateRow["check"]>;

function checkCommand(check: RowCheck, index: number, now: number, width: number): string {
	const run = check.runs?.[index];
	const ms = run?.ms ?? check.progress?.completedMs[index];
	let outcome = "";
	if (run?.exitCode) outcome = `exit ${run.exitCode} · `;
	else if (run?.signal) outcome = `${run.signal} · `;
	let time = check.runs ? "skipped" : "pending";
	if (ms !== undefined) time = elapsed(ms);
	else if (check.progress?.completedMs.length === index) time = elapsed(now - check.progress.startedAt);
	const suffix = ` · ${outcome}${time}`;
	const room = Math.max(1, width - visibleWidth(suffix));
	return truncateToWidth(widgetText(check.commands[index]), room) + suffix;
}

function checkLines(
	row: DelegateRow,
	check: RowCheck,
	width: number,
	last: boolean,
	theme: WidgetTheme,
	now: number,
): string[] {
	const stem = last ? "   " : "│  ";
	const count = check.commands.length;
	const index = check.progress?.completedMs.length ?? (check.runs?.length ?? 0) - 1;
	if (row.expanded && count > 1 && index >= 0) {
		return check.commands.map((_, i) => {
			const prefix = stem + (i === count - 1 ? "└─ " : "├─ ");
			let mark = theme.fg("dim", "○");
			if (i < index || check.runs?.[i]?.exitCode === 0) mark = theme.fg("success", "✓");
			else if (i === index) mark = theme.fg(appearance(row).color, appearance(row).icon);
			return `${theme.fg("dim", prefix)}${mark} ${theme.fg("dim", checkCommand(check, i, now, width - 8))}`;
		});
	}
	let summary = row.state === "verifying" ? "running checks…" : "check could not start";
	if (row.state === "verified" && check.runs) {
		const time = elapsed(check.runs.reduce((total, run) => total + run.ms, 0));
		summary = `${count}/${count} check${count === 1 ? "" : "s"} passed · ${time}`;
	} else if (index >= 0) {
		const step = count > 1 ? `[${index + 1}/${count}] ` : "";
		summary = step + checkCommand(check, index, now, width - 6 - step.length);
	}
	return [theme.fg("dim", `${stem}└─ ${summary}`)];
}

export type WidgetRenderOptions = {
	offset?: number;
	selectedKey?: string;
	focused?: boolean;
	breadcrumb?: Breadcrumb;
	ancestryError?: string;
};

// Unfocused rows keep the selection column so focusing the list never shifts the tree.
const GUTTER = "  ";

function selectableEntry(
	row: DelegateRow,
	width: number,
	last: boolean,
	theme: WidgetTheme,
	now: number,
	options: WidgetRenderOptions,
): string {
	const marker: string = options.focused && row.key === options.selectedKey ? theme.fg("accent", "▸ ") : GUTTER;
	return marker + entry(row, width - visibleWidth(marker), last ? "└─" : "├─", theme, now);
}

function breadcrumbLine(
	breadcrumb: Breadcrumb,
	width: number,
	options: WidgetRenderOptions,
	theme: WidgetTheme,
): string {
	const marker = options.focused && breadcrumb.key === options.selectedKey ? theme.fg("accent", "▸ ") : GUTTER;
	const names = breadcrumb.crumbs.map(widgetName);
	const self = `${widgetName(breadcrumb.self)} (you)`;
	let trail = [...names, self].join(" › ");
	const room = Math.max(0, width - visibleWidth(marker));
	if (visibleWidth(trail) > room && names.length > 2)
		trail = [names[0], "…", names[names.length - 1], self].join(" › ");
	const title = widgetText(breadcrumb.parentTitle ?? "");
	const titleRoom = room - visibleWidth(trail) - 2;
	return (
		marker +
		theme.bold(truncateToWidth(trail, room)) +
		(title && titleRoom >= 4 ? `  ${truncateToWidth(title, titleRoom)}` : "")
	);
}

function more(count: number): string {
	return `${count} more delegate${count === 1 ? "" : "s"}`;
}

function heading(rows: readonly DelegateRow[], theme: WidgetTheme): string {
	const summary = activityCounts(
		rows.filter((r) => r.running).length,
		rows.filter((r) => r.state === "verifying").length,
		rows.filter((r) => r.check?.retained && (r.state === "check failed" || r.state === "check error")).length,
	);
	return GUTTER + theme.fg("accent", theme.bold("Delegates")) + (summary ? theme.fg("dim", ` · ${summary}`) : "");
}

function childLines(
	rows: readonly DelegateRow[],
	cap: number,
	width: number,
	theme: WidgetTheme,
	now: number,
	options: WidgetRenderOptions,
): string[] {
	const lines: string[] = options.breadcrumb ? [] : [heading(rows, theme)];
	const start: number = Math.max(0, Math.min(options.offset ?? 0, rows.length - cap));
	const visible: readonly DelegateRow[] = rows.slice(start, start + cap);
	const hidden: number = rows.length - start - visible.length;
	if (start) lines.push(GUTTER + theme.fg("dim", `├─ ↑ ${more(start)}`));
	for (const [index, row] of visible.entries()) {
		const last: boolean = index === visible.length - 1 && hidden === 0;
		const rowIndent = "  ".repeat(row.depth ?? 0);
		lines.push(rowIndent + selectableEntry(row, width - rowIndent.length, last, theme, now, options));
		const room = width - GUTTER.length - rowIndent.length;
		const secondary = row.check
			? checkLines(row, row.check, room, last, theme, now)
			: [activityLine(row, room, last, theme)];
		for (const line of secondary) if (line) lines.push(GUTTER + rowIndent + line);
	}
	if (hidden) lines.push(GUTTER + theme.fg("dim", `└─ +${more(hidden)}`));
	return lines;
}

function focusedHint(rows: readonly DelegateRow[], options: WidgetRenderOptions): string {
	if (options.breadcrumb && options.breadcrumb.key === options.selectedKey)
		return "↑↓ select · enter parent · esc prompt";
	const selected = rows.find((row) => row.key === options.selectedKey);
	let treeHint = "";
	if (selected && canExpand(selected)) treeHint = selected.expanded ? " · ← collapse" : " · → expand";
	if (!selected?.expanded && selected?.depth) treeHint += " · ← parent";
	const open = selected?.check && selected.window !== "running" ? "" : " · enter open";
	const close = selected?.state === "verifying" ? "x cancel checks & close" : "x close";
	return `↑↓ select${open} · ${close}${treeHint} · esc prompt`;
}

/** Pure layout: the cap counts child entries, not physical lines or hidden children. */
export function renderDelegateWidget(
	rows: readonly DelegateRow[],
	cap: number,
	width: number,
	theme: WidgetTheme,
	now: number = Date.now(),
	options: WidgetRenderOptions = {},
): string[] {
	if (width <= 0) return [];
	const breadcrumb = options.breadcrumb;
	if (!breadcrumb && (cap === 0 || !rows.length) && !options.ancestryError) return [];
	const lines: string[] = breadcrumb ? [breadcrumbLine(breadcrumb, width, options, theme)] : [];
	if (options.ancestryError) lines.push(GUTTER + theme.fg("warning", widgetText(options.ancestryError)));
	if (cap > 0 && rows.length) lines.push(...childLines(rows, cap, width, theme, now, options));
	if (options.focused) lines.push(theme.fg("dim", focusedHint(rows, options)));
	else lines.push(theme.fg("dim", "↓ to manage delegates"));
	return lines.map((line) => truncateToWidth(line, width));
}
