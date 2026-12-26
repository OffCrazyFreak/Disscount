---
name: research
description: Researches decisions, in code or outside it, with official sources (Context7 first), open source apps, competitors and practitioners, then challenges the ask. Load it before searching the web or launching research agents, even when the user already names how many. Use on research, deep research, dig deeper, audit, investigate, look into, check the docs, is it possible, what are my options, best way, industry standard, how do others do it, what are people saying, what are competitors doing, compare, verify, are you sure, istraži, istrazi, dubinsko istraživanje, provjeri online, potraži, pronađi sve, and before any nontrivial change that depends on current external facts. Skip trivial edits and approved decisions unless new uncertainty arises.
---

# Research

Evidence first, then a plain-terms explanation, a challenge to the ask, and a recommendation. The user's instructions win over this skill.

## Depth, named in the first line with the agent count

Before searching or launching agents, send one line with the depth and the agent count, such as `Depth: research, 2 agents`.

- Fact check ("does X support Y"): Context7 and vendor docs, plus a practitioner source when the answer drives a change. Do it yourself, usually in 3 to 10 tool calls.
- Research (the user says research, investigate, compare or how do others do it, or a decision needs outside facts): every kind of source in steps 3 to 6, with 1 or 2 researcher agents when you can launch agents.
- Deep research (the user says deep research or landscape, or the decision is costly to undo): an audit of the whole industry. When you can launch agents, run at least 3 researcher agents in parallel (in Claude Code the researcher agent type, which runs Sonnet), as many as the scope needs while the machine has memory to spare. Aim for about 5 to 10 open source apps and competitors combined, each named in the report; when fewer exist, say so.
- Audit of the user's own code, files or board: when you can launch agents, at least 3 agents split by area instead of by kind of source, with the industry sweep only where an outside choice is at stake.
- Asked to research more, again, deeper or to dig deeper: go one depth up (fact check, then research, then deep research; past deep research, add agents for the parts left thin), search where the first pass did not look, follow every open lead, and say what changed.
- In doubt, take the deeper one. Hidden complexity upgrades it; only the user downgrades it.

Different kinds of source keep a decision off blog summaries, and each kind needs more than one independent voice. Follow every lead that could change the answer. Stop when no open lead could, and new sources repeat what you have, or when reworded searches keep finding nothing; then report the gap. A count the user asks for applies to that request only.

Outside a codebase, official means the provider's or institution's own rules and pages, open source apps and competitors mean the options and sellers being compared, and prices or openings come from actual listings, never summary statistics. Skip what does not apply and say so.

## Continuing an investigation

For a follow-up, recover the original question, sources already opened, version checked and remaining uncertainty. For a narrow factual follow-up, check just that point at fact-check depth, even after deep research. Keep the previous depth when continuing the broader investigation. An explicit request for more research goes one depth up within the requested scope. Start the new search with the disputed claim, changes since the last check and the strongest contrary explanation. Reuse earlier leads and verified local history. Recheck changeable facts against current sources. State what changed and why, even when the recommendation stands.

Separate an observation from its explanation. For a local failure, reproduce it or identify the exact missing evidence before relying on an external explanation. For a product claim, record which installed version or account it applies to. When two sources conflict, compare dates, scope and direct evidence. Report unresolved conflict instead of choosing by source count.

Before parallel work, assign each lead once and check available memory, shared tools and usage constraints. Stagger work that competes for the same resource. At each completed round record the decisive evidence, rejected paths and the next open question in the thread. After interruption verify which agents finished before replacing missing work. Never count multiple copies of a finding as independent confirmation.

## Mode

- Research only: no edits, installs or implementation. A report file only when asked or when the result is large.
- Research then implement: report; if a product choice is open, ask and wait; if none, say so and build at the settled scope.
- Advice or review: the facts the answer needs, nothing more.

## Agents

With researcher agents, do steps 1 and 2 yourself, then show a plan of at most 6 lines (questions, sources, out of scope, agents) and continue unless a question card is open. Split steps 3 to 6 so each is covered once, by kind of source, and split a kind further by product or question when it is too big for one agent; cover any leftover step yourself. Launch the agents together, and run steps 7 to 9 once every report is in or named as missing.

Each brief stands alone, because an agent sees nothing of this chat: the user's own words, links and requested counts (an answer the user prefers goes in as a claim to test, never as the goal), the objective and the decision it serves, today's date and installed versions, the questions and what would settle them, where to start and what to distrust, what the other agents cover, a cap of about 20 searches (leads still open at the cap are listed, never dropped), to follow every lead to its end, to read each claim's passage itself and look for an independent second source, to open blocked pages in the preview browser (never forbid it; when memory is tight, ask for `open=false`, one tab at a time, closed after reading), and the return format. The return format is at most 80 lines: per claim the URL or file:line, a short exact quote, its date or version, whether the source was read or inferred, and whether it is confirmed, single source, contradicted or unverified; then counter-evidence, unknowns and blocked URLs. Leave your own leaning out of the brief, and ask for what counts against the likely choice.

## Steps

Track them in the task list when the harness has one, otherwise restate them in the reply. Name any step you skip.

1. Ground. Instructions, the matching `docs/` page, the code and config the decision touches, and its git history (`git log -p`, blame, linked PRs and issues) for why it is the way it is, plus past session transcripts when this was discussed before. Record installed versions (`package.json`, lockfile, `--version`); every source is checked against those, never a main branch. Live state (DNS, provider settings, quotas, prices) comes from the MCP or API now, never from docs. Read the user's own links first and in full; name any you could not read.
2. Questions. List the facts that would change the decision, what evidence would settle each, and the assumptions built into the ask. Check the premise first and say at once when it is false. Separate the facts from product preferences only the user can settle, and ask now, in one card, only those that would change what gets searched. For a comparison, fix the table columns now; a cell without evidence says unknown.
3. Official. Context7: resolve the library, pull the topic. Missing there: say so, read the vendor docs. Then release notes and the source at the installed tag. Open every page; a snippet, a summary or memory is not a source.
4. Open source apps: an in-depth implementation review. Popular apps solving the same problem, of similar size and stack. Read the code path itself: which libraries and services it uses, how the feature is built, its tests and open bugs, and the reasoning in the README, ADRs and the PR or issue where the choice was made. Read the 2 or 3 closest in full and say in the table how deeply each was read. Judge whether it is built well, which approaches and libraries could do it better, and what other ways exist to build the same thing. Note who agrees, who differs, and the constraint that explains it.
5. Competitors: the product as users meet it. Commercial products and direct competitors, open source or not, solving the same problem, because the best ones are rarely open. How the feature works and why, how they explain it to users (onboarding, copy, settings, defaults, notifications), how they handle customers (support, help centre, complaints, reviews, pricing and plan limits), and how their system likely works behind it (engineering blog, API reference, changelog, talks, job ads that name the stack). Try a free tier that needs no signup in the preview browser when possible. Mark what is inferred from the outside.
6. Practitioners. YouTube (subtitles via `yt-dlp` when installed; a page fetch has no transcript, say when a video went unread), engineering blogs, X and Bluesky threads, issues and discussions, Stack Overflow, Reddit, Hacker News, forums. Weigh by author, date, version and confirmation. Record the reasoning, not the verdict. Search for the case against the leading option with its own queries (problems, regret, migrating away).
7. Challenge. Test the assumptions from step 2 against the evidence. Say plainly which look wrong and why, name the options and risks the user did not raise, and state what would overturn the leading option. "None found" is a valid result; skipping the step is not. If a gap, conflict or open lead could change the recommendation, run a targeted follow-up round that lists the pages already read, and repeat while such leads remain.
8. Cross-check. Every claim traces to a page read or a command run this session; anything else is labelled a hypothesis. Treat agent reports as leads. Before including any claim from an agent, reopen its source yourself or rerun the supporting check. Verify the whole sentence, including numbers, dates and quotes. If you cannot check it, omit the claim and describe any gap that affects the decision. Give each single-source or unverified claim one more search for an independent second source. Mark every claim confirmed (two independent sources, or a primary source for its own behaviour), single source, contradicted or unverified; drop what stays unverified unless it matters, and then keep it only marked as unverified, never stated as fact. A page that would not open leaves a claim unverified, never false. In deep research, and for any table or figures handed over as a document, a fresh researcher checks them against the sources; without agents, recheck them yourself. An agent that failed, hit a limit, stopped early, opened no sources or skipped the return format counts as missing evidence, never as "found nothing", even when marked completed; resume or rerun only that one. Dates and versions against step 1. Where sources disagree, say which wins here and why. When a fetch or search is refused, errors, comes back empty, needs JavaScript or shows a bot check, open the page in the T3 preview browser (chrome-devtools only when it is unavailable) before giving up. Name any evidence you still could not reach, the blocked URL included, and what it leaves open.
9. Report, in this order. Open with these lines, in plain terms:

   - Recommendation, confidence (high, medium or low) and the criteria it was judged on.
   - What would flip it.
   - Case against: what you searched for and what you found.
   - Checked: which sources you reopened, which checks you ran and what remains unknown.

   Then a landscape table for research and deep research: app or company, how it does it, why, link, and how deeply it was read. Then the challenge, and alternatives with a recommendation beside each and the strongest reason to pick the other option. One line names the kinds of source used and any kind missing; a link sits beside each claim. Post the findings in chat before any question that depends on them, because a file or an agent's output goes unseen. Research each option before offering it on a card; when the answer is "research first", research and ask again. Manual steps are numbered, each with its direct link from a page read this session. Length matches the depth: the decision fits the first screen, each fact appears once, and findings that would not change the decision are cut.

Before steps 3 to 6, read [sources.md](sources.md) for where to look, how to weigh a source and what to do when a page will not load. In all four, search wide, then narrow, and fetch independent pages in parallel.

## Red flags

| Thought                             | Reality                                                                                  |
| ----------------------------------- | ---------------------------------------------------------------------------------------- |
| "The repo docs already say it"      | Docs hold decisions and traps; live state comes from the MCP, API or vendor page now.    |
| "The main branch shows it"          | The installed version is the truth; read the source at its tag.                          |
| "I remember this API"               | Memory is a hypothesis until a page read this session confirms it.                       |
| "The snippet is enough"             | Open the page; snippets drop the condition that changes the answer.                      |
| "WebFetch showed me the quote"      | WebFetch returns a model's answer about the page; take quotes and numbers from raw text. |
| "The agent reported it with a link" | Reopen the source for every agent claim you include.                                     |
| "One good blog post agrees"         | One source is an anecdote; find who disagrees first.                                     |
| "Three blogs agree"                 | They may repeat each other; check the docs and the code too.                             |
| "I know how the big players do it"  | Read how they do it this session and name each one in the table.                         |
| "The ask sounds right"              | Test it in the challenge step and say so when it does not hold.                          |
| "The page is blocked"               | WebFetch and search get refused where the T3 preview browser loads; try it first.        |
| "Quick fact, skip the depth line"   | One sentence lets the user stop a wrong-sized effort.                                    |

## Boundaries

- Ask only when a remaining choice changes behaviour, scope, cost or risk; never for a fact you can discover.
- Do not restart research for an approved approach unless a new fact or failure could change it.
- Do not widen a focused question into deep research.
- As a delegated researcher, cover only your brief at any depth and leave depth and agent counts out of your report: launch no agents, ask no questions, return open choices with a recommended option, and follow the brief's return format over step 9; with no format, return findings, evidence and open choices.
