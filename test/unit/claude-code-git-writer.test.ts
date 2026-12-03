import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { afterEach, it } from "node:test";
import { resolveClaudeCodeLaunch } from "../../src/runs/shared/claude-code-adapter.ts";
import { resolveExternalCliRunnerStatus } from "../../src/runs/shared/external-cli-contract.ts";

const roots: string[] = [];
afterEach(() => { for (const root of roots.splice(0)) fs.rmSync(root, { recursive: true, force: true }); });

it("passes through Volta's home for the MCP server's node subprocess", () => {
	assert.equal(resolveClaudeCodeLaunch({ adapter: "claude-code-git-writer", command: "claude", cwd: "/repo" }).environment.allowlist.includes("VOLTA_HOME"), true);
	assert.equal(resolveClaudeCodeLaunch({ adapter: "claude-code-writer", command: "claude" }).environment.allowlist.includes("VOLTA_HOME"), false);
});

it("selects a dedicated writer with only the git-read MCP server", () => {
	const launch = resolveClaudeCodeLaunch({ adapter: "claude-code-git-writer", command: "claude", cwd: "/repo" });
	const config = JSON.parse(launch.args[launch.args.indexOf("--mcp-config") + 1]);
	assert.deepEqual(Object.keys(config.mcpServers), ["git_read"]);
	assert.equal(config.mcpServers.git_read.command, "node");
	assert.deepEqual(config.mcpServers.git_read.args.slice(-1), ["/repo"]);
	assert.equal(launch.args.includes("Bash"), false);
	assert.equal(launch.args.includes("mcp__git_read__*"), true);
	assert.equal(resolveExternalCliRunnerStatus({ adapter: "claude-code-writer", command: "claude" }).safety?.mcp, "empty-strict");
});

it("serves only status and staged/unstaged diffs without a shell", () => {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "git-read-"));
	roots.push(root);
	const git = (...args: string[]) => {
		const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
		assert.equal(result.status, 0, result.stderr);
	};
	git("init", "-q");
	git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-qm", "initial");
	fs.writeFileSync(path.join(root, "file.txt"), "staged\n");
	git("add", "file.txt");
	fs.writeFileSync(path.join(root, "file.txt"), "staged\nunstaged\n");
	const requests = [
		{ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } } },
		{ jsonrpc: "2.0", id: 2, method: "tools/list" },
		...(["git_status", "git_diff", "git_diff_staged", "git_commit"] as const).map((name, index) => ({ jsonrpc: "2.0", id: index + 3, method: "tools/call", params: { name, arguments: {} } })),
	];
	const server = path.resolve(import.meta.dirname, "../../src/runs/shared/git-read-mcp.mjs");
	const result = spawnSync("node", [server, root], { input: requests.map((request) => JSON.stringify(request)).join("\n") + "\n", encoding: "utf8" });
	assert.equal(result.status, 0, result.stderr);
	const responses = result.stdout.trim().split("\n").map((line) => JSON.parse(line));
	assert.deepEqual(responses[1].result.tools.map((tool: { name: string }) => tool.name), ["git_status", "git_diff", "git_diff_staged"]);
	assert.match(responses[2].result.content[0].text, /file.txt/);
	assert.match(responses[3].result.content[0].text, /\+unstaged/);
	assert.match(responses[4].result.content[0].text, /\+staged/);
	assert.equal(responses[5].error.code, -32601);
});
