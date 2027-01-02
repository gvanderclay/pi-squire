import { type ExtensionContext, getAgentDir } from "@earendil-works/pi-coding-agent";
import { parseRoutingInput, readRoutingPolicy, routingProfile } from "./routing-policy.ts";
import type { RoutingInput } from "./routing-types.ts";
import type { ToolDef } from "./tracking.ts";

export type RoutingTool = ToolDef & { prepareArguments: typeof prepareRoutingArguments };

/** Remove only model padding on optional fields that cannot take a profile default. */
function unpad(value: unknown, path: string, optional: string[]): Record<string, unknown> {
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${path} must be an object`);
	const fields: Record<string, unknown> = { ...value };
	for (const key of optional) if (fields[key] === null) delete fields[key];
	return fields;
}

/** Validate before Pi can drop category/data nulls or coerce strings into attestations.
 * A top-level null must reach dispatch: only an unrouted target can treat it as omitted. */
export function prepareRoutingArguments(args: unknown): unknown {
	if (!args || typeof args !== "object" || !("routing" in args) || args.routing == null) return args;
	const routing = unpad(args.routing, "routing request", ["safePublicContext", "requirements", "review"]);
	if (routing.requirements !== undefined)
		routing.requirements = unpad(routing.requirements, "routing.requirements", [
			"contextTokens",
			"input",
			"tools",
			"capabilities",
		]);
	return { ...args, routing: parseRoutingInput(routing) };
}

/** Never prefill a prior attestation or authors. Dispatch reads current policy again after editing. */
export async function promptRouting(
	ctx: ExtensionContext,
	role: string,
	profileName: string,
): Promise<RoutingInput | undefined> {
	const { defaults, independentReview } = routingProfile(readRoutingPolicy(getAgentDir()), profileName);
	const hint: string = defaults ? `defaults: ${defaults.category}/${defaults.data}` : "category/data required";
	const value: string | undefined = await ctx.ui.editor(
		`Routing JSON for ${role} (${hint}${independentReview ? "; review.authors required" : ""})`,
		defaults ? "{}" : '{\n  "category": "standard",\n  "data": "unknown"\n}',
	);
	if (value === undefined) return undefined;
	return parseRoutingInput(JSON.parse(value));
}
