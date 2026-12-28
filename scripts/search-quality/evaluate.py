"""Compare saved search captures or collect an explicit dev sample."""

import argparse
import csv
import json
from pathlib import Path

from capture import capture
from inputs import load_judgments, load_queries, load_snapshot
from metrics import compare


def select_queries(queries, spec):
    if spec is None:
        return queries
    selected = {}
    for part in spec.split(","):
        first, separator, last = part.strip().partition("-")
        if not first.isascii() or not first.isdecimal() or (
            separator and (not last.isascii() or not last.isdecimal())
        ):
            raise ValueError(f"invalid query ID or range {part!r}")
        start = int(first)
        stop = int(last) if separator else start
        if start not in queries or stop not in queries or start > stop:
            raise ValueError(f"query range outside the chosen fixture: {part!r}")
        for query_id in range(start, stop + 1):
            if query_id in selected:
                raise ValueError(f"repeated selected query ID {query_id}")
            selected[query_id] = queries[query_id]
    return dict(sorted(selected.items()))


def _text_report(report):
    print(f"Index rebuild {report['rebuild']}")
    if report["shared_archive"]:
        print(f"Candidate rebuild {report['candidate_rebuild']}, shared price archive {report['shared_archive']}")
        print("Index inputs such as labels and product links can differ.")
    print("Slice | Queries | Changed rankings | Known nDCG@5 | Judgment coverage@5 | Unknown hits@5")
    for name, row in sorted(report["slices"].items()):
        before, after = row["baseline"], row["candidate"]
        ndcg = _pair(before, after, "known_ndcg_at_5", ".4f")
        coverage = _pair(before, after, "judgment_coverage_at_5", ".1%")
        print(f"{name} | {row['queries']} | {row['rankings_changed']} | {ndcg} | {coverage} | "
              f"{before['counts_at_5']['?']} -> {after['counts_at_5']['?']}")

    print("\nChanged queries (ranked key/grade, ? = unjudged, U = uncertain judgment)")
    for row in report["queries"]:
        if row["ranking_changed"] or row["total_delta"]:
            before, after = row["baseline"], row["candidate"]
            print(f"{row['id']} {row['query']} | total {before['total']} -> {after['total']} | "
                  f"known nDCG@5 {_pair(before, after, 'known_ndcg_at_5', '.4f')}")
            for name, result in (("baseline", before), ("candidate", after)):
                keys = " ".join(f"{item['key']}/{item['grade']}" for item in result["items"])
                print(f"  {name} {keys or '(empty)'}")


def _pair(before, after, metric, spec):
    return " -> ".join(format(value, spec) if value is not None else "n/a"
                       for value in (before[metric], after[metric]))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    compare_args = commands.add_parser("compare", help="evaluate two saved JSONL files")
    compare_args.add_argument("baseline", type=Path)
    compare_args.add_argument("candidate", type=Path)
    compare_args.add_argument("--same-archive", action="store_true",
                              help="allow different rebuilds only with the same recorded price archive")
    compare_args.add_argument("--ids", help="expected query IDs, e.g. 1,3,150-155")
    compare_args.add_argument("--json", action="store_true", help="emit full metrics and every query as JSON")

    capture_args = commands.add_parser("capture", help="collect search results from a dev API")
    capture_args.add_argument("--api", required=True, help="explicit dev URL ending in /v1/search")
    capture_args.add_argument("--output", required=True, type=Path, help="new JSONL file")
    capture_args.add_argument("--delay-ms", default=300, type=int, help="pause after each request (minimum 300)")
    selection = capture_args.add_mutually_exclusive_group(required=True)
    selection.add_argument("--ids", help="query IDs to capture, e.g. 1,3,150-155")
    selection.add_argument("--all", action="store_true", help="capture every query in the chosen fixture")
    for command in (compare_args, capture_args):
        command.add_argument("--dataset", choices=("graded", "holdout"), default="graded")

    args = parser.parse_args()
    try:
        queries = load_queries(args.dataset)
        selected = select_queries(queries, args.ids)
        if args.command == "capture":
            capture(args.api, selected, args.output, args.delay_ms)
            print(f"Saved {len(selected)} queries to {args.output}")
            return

        grades = load_judgments(queries) if args.dataset == "graded" else {}
        baseline = load_snapshot(args.baseline, selected)
        candidate = load_snapshot(args.candidate, selected)
        report = compare(selected, grades, baseline, candidate, same_archive=args.same_archive)
        if args.json:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        else:
            _text_report(report)
    except (OSError, ValueError, csv.Error) as error:
        parser.exit(2, f"error: {error}\n")


if __name__ == "__main__":
    main()
