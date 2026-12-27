import assert from "node:assert/strict";
import { test } from "node:test";
import { visibleWidth } from "@earendil-works/pi-tui";
import type { DelegateRow } from "../src/widget-data.ts";
import { renderDelegateWidget } from "../src/widget-render.ts";

const theme = { fg: (_color: string, text: string) => text, bold: (text: string) => text };
const rows: DelegateRow[] = Array.from({ length: 8 }, (_, index) => ({
	key: String(index),
	sessionId: String(index),
	launchId: `launch-${index}`,
	identity: `worker-${index}`,
	title: "表情🔎",
	state: "running",
	running: true,
	window: "running",
	model: "provider/model",
	lastActive: undefined,
}));
test("focused viewport exposes hidden above/below counts and only focused hints", () => {
	const normal = renderDelegateWidget(rows, 3, 100, theme).join("\n");
	assert.match(normal, /worker-0/);
	assert.doesNotMatch(normal, /select|details|prompt|▸/);
	const focused = renderDelegateWidget(rows, 3, 100, theme, 0, { offset: 2, focused: true, selectedKey: "4" }).join(
		"\n",
	);
	assert.match(focused, /↑ 2 more delegates/);
	assert.match(focused, /\+3 more delegates/);
	assert.match(focused, /▸ ├─ ◌ worker-4/);
	assert.doesNotMatch(focused, /worker-0|worker-1|worker-5/);
	assert.match(focused, /enter open/);
	assert.match(focused, /^ {2}Delegates · 8 running\n {2}├─ ↑ 2 more delegates\n/);
	assert.match(focused, /\n {2}└─ \+3 more delegates\n/);
});
test("verification preserves step and elapsed time when clipping commands and strips terminal controls", () => {
	const row: DelegateRow = {
		...rows[0],
		agent: "implementer",
		identity: "implementer-auth-fix",
		title: undefined,
		state: "verifying",
		running: false,
		window: "gone",
		check: {
			commands: ["true", `\x1b[31mpnpm\n test ${"表".repeat(100)}\x1b[0m`],
			progress: { startedAt: 1000, completedMs: [200] },
			retained: true,
		},
	};
	const lines = renderDelegateWidget([row], 1, 41, theme, 73000);
	assert.match(lines[1], /◈ auth-fix · implementer · verifying$/);
	assert.match(lines[2], /\[2\/2\] pnpm test .* · 1m 12s$/);
	for (const expanded of [true, false]) {
		for (let width = 1; width <= 80; width++) {
			for (const line of renderDelegateWidget([{ ...row, expanded }], 1, width, theme, 73000)) {
				assert.ok(visibleWidth(line) <= width);
				assert.ok(!line.includes("\x1b[31m") && !line.includes("\n"));
			}
		}
	}
});

test("selection gutter and overflow remain width-safe on tiny/wide terminals", () => {
	for (let width = 1; width <= 120; width++) {
		const lines = renderDelegateWidget(rows, 1, width, theme, 0, { offset: 7, focused: true, selectedKey: "7" });
		for (const line of lines) assert.ok(visibleWidth(line) <= width, JSON.stringify({ width, line }));
	}
	assert.deepEqual(renderDelegateWidget(rows, 0, 80, theme, 0, { focused: true }), []);
});
