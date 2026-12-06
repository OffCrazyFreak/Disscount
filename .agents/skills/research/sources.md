# Where to look

Starting points for steps 3 to 6. A source is a page read this session, not an entry here.

## Official

- Context7 MCP: resolve the library id, then fetch docs for the topic. Try the exact package name first, then the vendor.
- Vendor documentation, release notes, changelog, pricing and plan-limit pages, status page.
- The repository at the installed version's tag: `git`, `README`, `CHANGELOG`, `docs/`, the file that implements the behaviour.
- Standards and specifications (RFCs, W3C, WHATWG, OWASP) when the question is about a protocol or a security rule.

## Open source apps

- GitHub search by topic, dependency or file name (`package.json` containing the library, a config file the feature needs).
- Curated lists: `awesome-*` repos, the framework's showcase pages, "built with" pages, the vendor's examples repository.
- For each app: README, `docs/`, `ARCHITECTURE.md`, ADR folders, the PR or issue where the choice was made, the maintainers' blog and talks.
- Read the implementation, not just the docs: the feature's source files, its dependencies in the manifest, its tests and open bugs, to judge how well it is built and what would do it better.
- Rank by stars, npm or PyPI downloads, commit recency, release cadence, whether the repository is archived, and who depends on it. Prefer apps of a similar size and stack.

## Competitors

- Product directories: Product Hunt, AlternativeTo, OpenAlternative, G2 and Capterra, to find the commercial products and direct competitors.
- For each product: public docs, help centre, API reference, status page, changelog or release notes, pricing and plan-limit pages.
- How the system works from the outside: engineering blog, conference talks, job ads that name the stack, public API responses, and a free tier that needs no signup, tried in the preview browser.
- Comparison and review pages (G2, Capterra, Reddit threads, the product's own "vs" pages) for what users say it does well and badly; a "vs" page favours its author, so use its claims only once another source confirms them.
- How they treat users: onboarding and settings screens, notification and email copy, help centre and FAQ, support channels, app store and Trustpilot reviews sorted by most recent and most helpful.

## Practitioners

- YouTube: conference talks, maintainer walkthroughs, long-form reviews. `yt-dlp --skip-download --write-auto-sub --sub-lang en` gives the subtitles when the tool is installed.
- Engineering blogs of companies that run the option at scale, and of the maintainers themselves.
- X and Bluesky: threads by maintainers, founders and engineers who ran it, found by product name and the maintainers' accounts.
- GitHub issues and discussions on the option's own repository, sorted by reactions and comments.
- Stack Overflow (accepted and top-voted answers, with dates), Reddit (r/webdev, r/reactjs, r/nextjs, r/selfhosted, the product's subreddit), Hacker News (search by product name), Lobsters.
- Discord and Discourse archives when the vendor keeps them public; the vendor's community forum.
- Newsletters and podcasts from known voices in the area, for the reasoning behind their position.

## When a page will not load

- Reddit, Medium, G2, Trustpilot, store pages and many vendor sites refuse WebFetch or search but load in the T3 preview browser: `preview_open`, then `preview_snapshot` for the text. Close the tabs you opened.
- Raw text beats a fetch summary for quotes and numbers: `curl`, `gh api`, the page's `.md` or `.json` version (Reddit adds `.json`), or the preview snapshot.

## Weighing a source

Who wrote it and what they know. When it was written and for which version. Whether the claim is first-hand (they ran it) or repeated. Whether independent sources confirm it. A vendor's page is authoritative for its own behaviour and biased on comparisons, its own "vs" pages included; a competitor's comparison page is biased the other way. Listicles, AI summaries, aggregators and search-optimised pages only lead to the original; open it. Pages repeating one origin count as one voice. Label predictions and marketing wording as such.
