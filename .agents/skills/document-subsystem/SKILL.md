---
name: document-subsystem
description: Writes or updates the reference doc under docs for one part of the PingAI app, with every claim checked against the code. Use when the user asks to document, write docs for, update the docs of, or create a reference for a feature or subsystem.
---

# Document a subsystem

Write or update a detailed, beginner-friendly reference doc for the part of the app named in the arguments (for example `auth`, `pwa`, `i18n`, `shopping-lists`, `price-history`). If no subsystem was given, ask which one before starting.

## Steps

1. **Explore first, do not guess.** Find and read the actual code for this subsystem before writing anything: the relevant routes, components, hooks, context, config, env vars, message files, and libraries. Follow imports until you understand the flow end to end. If something is ambiguous, check the code or ask.

2. **Look for an existing doc** in `docs/README.md`. When one covers the subsystem, update it: correct or delete every sentence that is no longer true, and add a section only when the code has something the doc does not cover. Finding nothing to change is a valid result. When none exists, write one.

3. **Write `docs/<NAME>.md`** (uppercase kebab of the subsystem, e.g. `AUTH.md`, `PWA.md`, `I18N.md`) covering:
   - What it is and how it works, end to end (add a Mermaid flow diagram if it helps).
   - What is automatic vs what needs manual work (a table).
   - Key files, only those whose role is not obvious from the name or that sit outside the feature folder (a table with paths and roles).
   - Config, env vars, and feature flags involved.
   - Libraries whose role a reader cannot guess from the name, one line each, with no versions: `frontend/package.json` and `backend/pom.xml` hold those.
   - Gotchas and lessons that would bite someone (the traps, with the fix).
   - A final "Future improvements & TODOs" section: current limitations, and to-dos that each link an open issue. Remove an entry when its issue closes. Plans live on the GitHub board, not here.

4. **Keep each fact in one doc.** Search `docs/` for the fact before writing it. When another doc holds it, link there; when you change a fact, correct every doc that repeats it.

5. **Check every claim before finishing.** Reread the changed text line by line and find the code behind each number, limit, path, name and "does" or "does not". Run the search again for anything that says a test, file or feature does not exist.

6. **Index it.** Add or correct the doc's line in `docs/README.md`.

Assume the reader is still learning, so explain the concepts clearly. Use tables and Mermaid diagrams wherever they make it easier to follow.

## Conventions

- The repo is PUBLIC: never include secrets, tokens, real IPs, or private URLs; use placeholders.
- No em dashes.
- Do not hard-wrap Markdown; write one physical line per paragraph and per bullet, and let the editor wrap.
- Follow the section order of `docs/PRICE-WORKER.md` and the plain first screen of `docs/IMAGE-UPLOADS.md`.
- Date a measurement or a decision, and leave out "last verified" lines for the whole doc.
- No table of contents (GitHub renders a heading outline) and no list of test files (`docs/TESTING.md` says where tests live); a sentence on what the tests do not cover is welcome.

Do one subsystem per run so the exploration stays focused. The finished file is added to a PR into `dev`, then `main`.
