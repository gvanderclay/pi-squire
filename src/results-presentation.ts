import type { ExtensionContext } from "@earendil-works/pi-coding-agent";

export function activityCounts(running: number, verifying: number, failed = 0): string {
	return [running && `${running} running`, verifying && `${verifying} verifying`, failed && `${failed} failed`]
		.filter(Boolean)
		.join(" · ");
}

/** Local presentation signals only; neither observers nor count visibility own task state. */
export class ResultsPresentation {
	private readonly listeners = new Set<() => void>();
	private readonly icon: string = Math.random() < 0.5 ? "👨" : "👩";
	private visible = true;
	private shown = false;
	private ctx: ExtensionContext | undefined;
	private count = 0;
	private verifying = 0;

	subscribe = (listener: () => void): (() => void) => {
		this.listeners.add(listener);
		return () => {
			this.listeners.delete(listener);
		};
	};

	setCountVisible = (visible: boolean): void => {
		this.visible = visible;
		this.footer();
	};

	update(ctx: ExtensionContext | undefined, count: number, verifying = 0): void {
		this.ctx = ctx;
		this.count = count;
		this.verifying = verifying;
		this.footer();
		this.changed();
	}

	changed(): void {
		for (const listener of this.listeners) {
			try {
				listener();
			} catch {
				/* An optional view cannot interrupt task/result processing. */
			}
		}
	}

	private footer(): void {
		if (this.ctx?.hasUI !== true) return;
		const visible: boolean = this.visible && this.count + this.verifying > 0;
		if (!visible && !this.shown) return;
		this.shown = visible;
		const text = this.verifying
			? activityCounts(this.count, this.verifying)
			: `${this.count} delegate${this.count === 1 ? "" : "s"} running`;
		try {
			this.ctx.ui.setStatus("delegate", visible ? `${this.icon} ${text}` : undefined);
		} catch {
			// A failed status update must not interrupt the check that reported progress.
		}
	}
}
