import { spawnSync } from "node:child_process";
import { createInterface } from "node:readline";

const cwd = process.argv[2];
if (!cwd) process.exit(1);

const commands = {
	git_status: ["status", "--short", "--untracked-files=normal"],
	git_diff: ["diff", "--no-ext-diff", "--no-textconv", "--no-color"],
	git_diff_staged: ["diff", "--cached", "--no-ext-diff", "--no-textconv", "--no-color"],
};
const tools = Object.keys(commands).map((name) => ({
	name,
	description: `${name.replaceAll("_", " ")} in the current repository (read-only)`,
	inputSchema: { type: "object", properties: {}, additionalProperties: false },
}));

function run(name) {
	const env = { ...process.env, GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_OPTIONAL_LOCKS: "0", GIT_PAGER: "cat" };
	for (const key of Object.keys(env)) if (key.startsWith("GIT_") && !["GIT_CONFIG_NOSYSTEM", "GIT_CONFIG_GLOBAL", "GIT_OPTIONAL_LOCKS", "GIT_PAGER"].includes(key)) delete env[key];
	const result = spawnSync("git", ["-c", "core.fsmonitor=false", "-c", "diff.external=", ...commands[name]], { cwd, env, encoding: "utf8", maxBuffer: 512 * 1024, timeout: 10000 });
	return { content: [{ type: "text", text: result.error ? result.error.message : result.status === 0 ? (result.stdout || "(no changes)") : result.stderr }], isError: Boolean(result.error || result.status !== 0) };
}

for await (const line of createInterface({ input: process.stdin })) {
	let request;
	try { request = JSON.parse(line); } catch { continue; }
	if (request.id === undefined) continue;
	let response;
	if (request.method === "initialize") response = { protocolVersion: request.params?.protocolVersion ?? "2025-03-26", capabilities: { tools: {} }, serverInfo: { name: "git_read", version: "1" } };
	else if (request.method === "tools/list") response = { tools };
	else if (request.method === "tools/call" && Object.hasOwn(commands, request.params?.name) && Object.keys(request.params?.arguments ?? {}).length === 0) response = run(request.params.name);
	else { process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, error: { code: -32601, message: "Unsupported operation" } }) + "\n"); continue; }
	process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: request.id, result: response }) + "\n");
}
