---
name: claude-code-git-writer
description: File-writing Claude Code CLI mode with read-only status and diff access to the current Git repository
acceptanceRole: writer
runner:
  type: external-cli
  adapter: claude-code-git-writer
  command: claude
  promptDelivery: stdin
async: true
systemPromptMode: replace
inheritProjectContext: true
inheritSkills: false
---

Use the code-owned Read, Write, Edit, Glob, Grep and git_read tools. Git access is limited to repository status and staged/unstaged diffs; do not request shell access, Git writes, commits or pushes. Report changes and validation evidence.
