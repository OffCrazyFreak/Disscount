# Search quality checks

Use this Python 3.10+ tool to compare two saved result sets. It uses the standard library and runs offline unless you explicitly run `capture`. Run the following commands from `scripts/search-quality`.

```sh
python3 -B -m unittest discover -v
python3 -B evaluate.py compare baseline.jsonl candidate.jsonl
python3 -B evaluate.py compare baseline.jsonl candidate.jsonl --json > comparison.json
```

The default comparison expects all 1,500 audited queries in each file. For a smaller check, save the same selection on both sides and pass `--ids 1,117,1486-1490` to both capture and comparison. A malformed row, wrong query text, missing or extra ID, or duplicate query ID fails the command before reporting scores. Each file must have one rebuild version, and both files must have the same version. A different rebuild can change which products are available.

When testing an index rebuild, pass `--same-archive` to `compare` only if both captures recorded the same price archive in `meta.version` for every query. This allows different rebuild timestamps and reports both. The price archive alone cannot prove that labels, product links or store titles stayed fixed. Record other changes separately and treat this as a check of the combined rollout.

## Capture on dev

Use an explicit dev API or an HTTP loopback backend. The capture requests the first 10 best matches and waits at least 300 ms after each request. It checks the current rebuild before capture, every 40 queries, and after the last result. The output path must be new, and becomes available only after the capture and final rebuild check succeed. Put saved captures and reports in project scratch space.

```sh
python3 -B evaluate.py capture --api https://api-dev.pingai.eu/v1/search \
  --ids 1,117,1486-1490 --output baseline.jsonl
python3 -B evaluate.py capture --api https://api-dev.pingai.eu/v1/search \
  --ids 1,117,1486-1490 --output candidate.jsonl
python3 -B evaluate.py compare baseline.jsonl candidate.jsonl --ids 1,117,1486-1490
```

Keep search parameters and the underlying index rebuild fixed between captures. Capture leaves out the API cache form so the backend serves results for the current deploy. The saved version checks the rebuild. Record which code served each capture separately. Pass `--all` instead of `--ids` when you intend to run the full audit. Use `--dataset holdout` on all commands to work with the provisional holdout.

Each JSONL line stores `id`, `q` (fixture text), `v` (rebuild), `ms` (nonnegative request time in milliseconds), `total` (total matches), and an ordered `items` array with a string `key` for each product. The array must contain exactly the first `min(total, 10)` results. Extra fields, such as a cache status or product names in an existing capture, are accepted. New captures keep the keys and cache status.

## Fixtures

- `queries.tsv` contains queries 1 to 1,500 from the 2026-12-28 prelaunch audit. IDs 1 to 204 cover everyday terms, IDs 205 to 1,432 cover the extended set, and IDs 1,433 to 1,500 cover extra probes. The issue column records the original audit finding for each query.
- `judgments.tsv` contains 7,402 agent grades. Each belongs to a query ID and product key. The grades use the original audit results at ranks 1 to 5, with the audit overrides applied before matching grades to keys.
- `holdout.tsv` contains 150 separate provisional agent-written queries, IDs 1,501 to 1,650, with acceptance and rejection criteria. Keep these out of ranking and synonym tuning. They have no product judgments, so their reports give coverage, ranking changes, totals, and timings. Relevance scores are unavailable until products are graded.

## Read the report

`D` means direct match, `R` means related, `X` means irrelevant, `U` means the auditor was unsure, and `?` means the product has no judgment for this query. An empty rank has no product. A `?` may be a useful new result. Review newly unjudged hits when coverage drops.

The report shows ranking and total changes by query. The JSON report includes both top-10 rankings for every query, grade counts across ranks 1 to 5, empty results, judgment coverage and the median and p95 request times. It groups queries by fixture group, query shape and original audit issue.

Known nDCG@5 uses gains of 3 for a direct match and 1 for a related match, discounted by rank and normalized against the best ordering of the judged products for that query. It averages over queries with at least one known direct or related match. Known direct reciprocal rank@5 uses the rank of the first known direct match, or zero, and averages over queries with a known direct match in the judgments. Uncertain and unjudged products add zero measured gain to these metrics. Check the grade counts and coverage beside any score change, especially when the changed products include `?`. Latency includes network and cache effects.
