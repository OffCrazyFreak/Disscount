# Returning to work

Use `catch-up` for a read-only summary, `handoff` to transfer work or resume after an interruption, and `reflect` to suggest improvements from earlier sessions. Ask in plain language or use the skill name with a slash in Claude Code or a dollar sign in Codex.

Keep the instructions in `.agents/skills`. The matching entries in `.claude/skills` are relative directory links within this checkout. After copying the repository, verify each link opens the same SKILL.md. A personal skill with the same name can take precedence, so check the loaded source when debugging. Note-saving workflows mentioned in these skills are optional and require a separate request.

## When a link opens as a text file

With `core.symlinks=false`, Git checks out each Claude Code link as a file containing a path. Claude Code cannot load the skill from that file. Open the corresponding [catch-up](skills/catch-up/SKILL.md), [handoff](skills/handoff/SKILL.md) or [reflect](skills/reflect/SKILL.md) instructions directly. For automatic discovery, use a fresh checkout with symbolic links enabled on a system that supports them.
