import json
import tempfile
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from capture import DEV_API, SearchApi, capture
from evaluate import select_queries
from inputs import Query, load_judgments, load_queries, load_snapshot
from metrics import compare


class FixtureTests(unittest.TestCase):
    def test_bundled_fixtures(self):
        queries = load_queries("graded")
        holdout = load_queries("holdout")
        grades = load_judgments(queries)
        self.assertEqual(list(queries), list(range(1, 1501)))
        self.assertEqual(list(holdout), list(range(1501, 1651)))
        self.assertEqual(Counter(q.group for q in holdout.values()), {
            "everyday": 30, "category": 30, "constraints": 30, "language": 30, "brand": 30,
        })
        self.assertFalse({q.text.casefold() for q in queries.values()} & {q.text.casefold() for q in holdout.values()})
        self.assertEqual(Counter(grade for row in grades.values() for grade in row.values()),
                         {"D": 6622, "R": 334, "X": 327, "U": 119})
        self.assertEqual(grades[1]["3850108020908"], "D")
        self.assertEqual(sum(grade == "X" for grade in grades[1475].values()), 1)

    def test_selection_rejects_ambiguous_or_invalid_ranges(self):
        queries = load_queries("graded")
        self.assertEqual(list(select_queries(queries, "7,1-3")), [1, 2, 3, 7])
        for spec in ("1,1", "3-1", "1501", "1,", "1--2"):
            with self.subTest(spec=spec), self.assertRaises(ValueError):
                select_queries(queries, spec)


def result_row(query_id=1, query="mlijeko", keys=(), version="rebuild-A"):
    return {"id": query_id, "q": query, "v": version, "ms": 500, "cache": "MISS",
            "total": len(keys), "items": [{"key": key, "name": "Ignored"} for key in keys]}


class SnapshotTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.path = Path(folder.name) / "raw.jsonl"
        self.queries = {1: Query("mlijeko", "everyday", "ok"), 2: Query("kava", "probe", "modifier")}

    def snapshot(self, *rows):
        self.path.write_text("".join(json.dumps(row) + "\n" for row in rows), encoding="utf-8")
        return load_snapshot(self.path, self.queries)

    def test_grades_follow_products_and_unjudged_differs_from_uncertain(self):
        before = self.snapshot(result_row(keys=("direct", "uncertain", "wrong")), result_row(2, "kava"))
        after = self.snapshot(result_row(keys=("new", "direct", "uncertain", "wrong")), result_row(2, "kava"))
        report = compare(self.queries, {1: {"direct": "D", "uncertain": "U", "wrong": "X"}}, before, after)
        changed, empty = report["queries"]
        self.assertEqual([item["grade"] for item in changed["candidate"]["items"]], ["?", "D", "U", "X"])
        self.assertTrue(changed["ranking_changed"])
        self.assertEqual(changed["known_direct_rr_at_5_delta"], -0.5)
        self.assertLess(changed["known_ndcg_at_5_delta"], 0)
        self.assertIsNone(empty["candidate"]["known_ndcg_at_5"])
        summary = report["slices"]["all"]["candidate"]
        self.assertEqual(summary["judgment_coverage_at_5"], 0.75)
        self.assertEqual(summary["counts_at_5"], {"D": 1, "R": 0, "X": 1, "U": 1, "?": 1})
        self.assertEqual(summary["empty_queries"], 1)
        self.assertEqual(report["slices"]["audit-issue/modifier"]["queries"], 1)

    def test_holdout_has_no_relevance_scores(self):
        before = self.snapshot(result_row(keys=("first",)), result_row(2, "kava"))
        report = compare(self.queries, {}, before, before)
        self.assertEqual(report["queries"][0]["candidate"]["items"], [{"key": "first", "grade": "?"}])
        self.assertIsNone(report["slices"]["all"]["candidate"]["known_ndcg_at_5"])

    def test_rejects_bad_snapshot_rows(self):
        good = result_row(2, "kava")
        invalid = (
            ((result_row(),), "missing"),
            ((result_row(), result_row(), good), "repeated query ID"),
            ((result_row(3), good), "unexpected"),
            ((result_row(query="krivo"), good), "query text"),
            ((result_row(version="none"), good), "index version"),
            ((result_row(version="rebuild-B"), good), "mixed rebuilds"),
            ((result_row(keys=("one", "one")), good), "product key"),
            ((dict(result_row(), total=1), good), "expected min"),
            ((dict(result_row(), ms=True), good), "nonnegative integers"),
            ((dict(result_row(), items=[{}], total=1), good), "product key"),
        )
        for rows, message in invalid:
            with self.subTest(message=message), self.assertRaisesRegex(ValueError, message):
                self.snapshot(*rows)

    def test_rejects_bad_json(self):
        for line in ('{', '{"id": 1, "id": 2}', '{"id": NaN}'):
            with self.subTest(line=line), self.assertRaisesRegex(ValueError, "raw.jsonl:1:"):
                self.path.write_text(line, encoding="utf-8")
                load_snapshot(self.path, self.queries)

    def test_rejects_two_different_rebuilds(self):
        before = self.snapshot(result_row(), result_row(2, "kava"))
        after = self.snapshot(result_row(version="B"), result_row(2, "kava", version="B"))
        with self.assertRaisesRegex(ValueError, "rebuilds differ"):
            compare(self.queries, {}, before, after)


    def test_worker_comparison_requires_matching_archive_metadata(self):
        def sample(rebuild, archive):
            return self.snapshot(*(dict(result_row(i, q.text, version=rebuild), meta={"version": archive})
                                   for i, q in self.queries.items()))

        before = sample("A", "archive-1")
        after = sample("B", "archive-1")
        report = compare(self.queries, {}, before, after, same_archive=True)
        self.assertEqual(report["candidate_rebuild"], "B")
        self.assertEqual(report["shared_archive"], "archive-1")
        with self.assertRaisesRegex(ValueError, "matching price archive"):
            compare(self.queries, {}, before, sample("C", "archive-2"), same_archive=True)
        with self.assertRaisesRegex(ValueError, "matching price archive"):
            compare(self.queries, {}, before, self.snapshot(result_row(), result_row(2, "kava")), same_archive=True)


class CaptureTests(unittest.TestCase):
    def test_requires_an_explicit_dev_or_local_endpoint_and_pacing(self):
        for endpoint in ("https://api.pingai.eu/v1/search", "https://api-dev.pingai.eu@other/v1/search",
                         "http://localhost/v1/search"):
            with self.subTest(endpoint=endpoint), self.assertRaises(ValueError):
                SearchApi(endpoint, 300)
        with self.assertRaises(ValueError):
            SearchApi(DEV_API, 299)
        self.assertEqual(SearchApi("http://[::1]:8080/v1/search", 300).endpoint,
                         "http://[::1]:8080/v1/search")

    def test_capture_round_trip_and_rebuild_failure(self):
        with tempfile.TemporaryDirectory() as folder, patch("capture.SearchApi") as api_type:
            api = api_type.return_value
            api.get.return_value = ({"total": 1, "items": [{"key": "first", "name": "Private fixture"}]}, "HIT", 42)
            queries = {1: Query("čaj", "everyday", "ok")}
            output = Path(folder) / "capture.jsonl"

            api.version.side_effect = ("A", "B")
            with self.assertRaisesRegex(ValueError, "rebuilt during capture"):
                capture(DEV_API, queries, output, 300)
            self.assertFalse(output.exists())

            api.version.side_effect = ("A", "A")
            capture(DEV_API, queries, output, 300)
            self.assertEqual(load_snapshot(output, queries).results[1].keys, ("first",))
            self.assertNotIn("Private fixture", output.read_text(encoding="utf-8"))
            api.get.assert_called_with("?q=%C4%8Daj&v=A&size=10&page=0&sort=best")
            with self.assertRaises(FileExistsError):
                capture(DEV_API, queries, output, 300)
