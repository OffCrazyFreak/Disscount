"""Measure ranked search results against the audited product keys."""

from collections import Counter, defaultdict
from math import ceil, log2
from statistics import median

K = 5
GAIN = {"D": 3, "R": 1}


def _dcg(grades):
    return sum(GAIN.get(grade, 0) / log2(rank + 1) for rank, grade in enumerate(grades, 1))


def _measure(result, judgments):
    grades = [judgments.get(key, "?") for key in result.keys]
    top = grades[:K]
    ideal = _dcg(sorted(judgments.values(), key=lambda grade: GAIN.get(grade, 0), reverse=True)[:K])
    first_direct = next((rank for rank, grade in enumerate(top, 1) if grade == "D"), None)
    return {
        "total": result.total,
        "ms": result.ms,
        "items": [
            {"key": key, "grade": grade}
            for key, grade in zip(result.keys, grades)
        ],
        "counts_at_5": {grade: top.count(grade) for grade in ("D", "R", "X", "U", "?")},
        "known_ndcg_at_5": _dcg(top) / ideal if ideal else None,
        "known_direct_rr_at_5": (1 / first_direct if first_direct else 0) if "D" in judgments.values() else None,
        "top_grade": top[0] if top else None,
    }


def _mean(values):
    values = [value for value in values if value is not None]
    return sum(values) / len(values) if values else None


def _summarize(rows):
    counts = Counter()
    for row in rows:
        counts.update(row["counts_at_5"])
    times = sorted(row["ms"] for row in rows)
    top_counts = Counter(row["top_grade"] for row in rows)
    observed = sum(counts.values())
    return {
        "counts_at_5": dict(counts),
        "top_grade_counts": {grade: top_counts[grade] for grade in ("D", "R", "X", "U", "?")},
        "empty_queries": top_counts[None],
        "judgment_coverage_at_5": (observed - counts["?"]) / observed if observed else None,
        "ndcg_eligible_queries": sum(row["known_ndcg_at_5"] is not None for row in rows),
        "direct_rr_eligible_queries": sum(row["known_direct_rr_at_5"] is not None for row in rows),
        "known_ndcg_at_5": _mean(row["known_ndcg_at_5"] for row in rows),
        "known_direct_rr_at_5": _mean(row["known_direct_rr_at_5"] for row in rows),
        "median_ms": median(times),
        "p95_ms": times[ceil(0.95 * len(times)) - 1],
    }


def _delta(before, after):
    return after - before if before is not None and after is not None else None


def compare(queries, judgments, baseline, candidate, *, same_archive=False):
    if same_archive and (not baseline.archive or baseline.archive != candidate.archive):
        raise ValueError("matching price archive versions are required for both captures")
    if baseline.version != candidate.version and not same_archive:
        raise ValueError(f"rebuilds differ between snapshots ({baseline.version!r} and {candidate.version!r})")

    groups = defaultdict(list)
    for query_id, query in queries.items():
        grades = judgments.get(query_id, {})
        before = _measure(baseline.results[query_id], grades)
        after = _measure(candidate.results[query_id], grades)
        row = {
            "id": query_id,
            "query": query.text,
            "group": query.group,
            "audit_issue": query.issue or None,
            "baseline": before,
            "candidate": after,
            "ranking_changed": before["items"] != after["items"],
            "total_delta": after["total"] - before["total"],
            "known_ndcg_at_5_delta": _delta(before["known_ndcg_at_5"], after["known_ndcg_at_5"]),
            "known_direct_rr_at_5_delta": _delta(before["known_direct_rr_at_5"], after["known_direct_rr_at_5"]),
        }
        groups["all"].append(row)
        groups[f"group/{query.group}"].append(row)
        shape = "barcode" if query.text.isascii() and query.text.isdecimal() else (
            "multiword" if len(query.text.split()) > 1 else "single-word"
        )
        groups[f"query/{shape}"].append(row)
        if query.issue:
            groups[f"audit-issue/{query.issue}"].append(row)

    return {
        "rebuild": baseline.version,
        "candidate_rebuild": candidate.version,
        "shared_archive": baseline.archive if same_archive else None,
        "slices": {
            name: {
                "queries": len(rows),
                "rankings_changed": sum(row["ranking_changed"] for row in rows),
                "totals_changed": sum(row["total_delta"] != 0 for row in rows),
                **{side: _summarize([row[side] for row in rows]) for side in ("baseline", "candidate")},
            }
            for name, rows in groups.items()
        },
        "queries": groups["all"],
    }
