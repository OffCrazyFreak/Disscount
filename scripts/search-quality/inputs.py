"""Read the query fixtures, judgments, and saved search results."""

import csv
import json
import re
from dataclasses import dataclass
from pathlib import Path

HERE = Path(__file__).resolve().parent
DEPTH = 10
GRADES = frozenset("DRXU")
PRODUCT_KEY = re.compile(r"[A-Za-z0-9_:.-]+")


@dataclass(frozen=True)
class Query:
    text: str
    group: str
    issue: str


@dataclass(frozen=True)
class Result:
    keys: tuple[str, ...]
    total: int
    ms: int


@dataclass(frozen=True)
class Snapshot:
    version: str
    results: dict[int, Result]
    archive: str | None = None


def _tsv(path, header):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.reader(stream, delimiter="\t", strict=True)
        for line, row in enumerate(reader, 1):
            if line == 1 and tuple(row) == header:
                continue
            if len(row) != len(header) or line == 1:
                raise ValueError(f"{path}:{line}: expected columns {' '.join(header)}")
            yield row


def load_queries(dataset, directory=HERE):
    holdout = dataset == "holdout"
    path = directory / ("holdout.tsv" if holdout else "queries.tsv")
    expected = range(1501, 1651) if holdout else range(1, 1501)
    header = (
        ("id", "group", "query", "accept", "reject") if holdout
        else ("id", "query", "group", "audit_issue")
    )
    queries = {}
    seen_text = set()
    for row in _tsv(path, header):
        if holdout:
            query_id, group, query, accept, reject = row
            labels = (group, accept, reject)
            issue = ""
        else:
            query_id, query, group, issue = row
            labels = (group, issue)
        if not query_id.isascii() or not query_id.isdecimal():
            raise ValueError(f"{path}: invalid query ID {query_id!r}")
        query_id = int(query_id)
        if (
            query_id not in expected or query_id in queries
            or not query or query != query.strip() or not query.isprintable()
            or len(query.encode("utf-16-le")) // 2 > 100 or query in seen_text
            or any(character in query for character in "@/\\")
            or any(not label or label != label.strip() or not label.isprintable() for label in labels)
        ):
            raise ValueError(f"{path}: invalid or duplicate query {query_id}")
        queries[query_id] = Query(query, group, issue)
        seen_text.add(query)
    if set(queries) != set(expected):
        raise ValueError(f"{path}: expected every query ID from {expected.start} to {expected.stop - 1}")
    return dict(sorted(queries.items()))


def load_judgments(queries, path=HERE / "judgments.tsv"):
    grades = {query_id: {} for query_id in queries}
    for query_id, key, grade in _tsv(path, ("id", "product_key", "grade")):
        query_id = int(query_id)
        if (
            query_id not in grades or PRODUCT_KEY.fullmatch(key) is None
            or grade not in GRADES or key in grades[query_id]
        ):
            raise ValueError(f"{path}: invalid or duplicate judgment for query {query_id}, key {key!r}")
        grades[query_id][key] = grade
    if sum(map(len, grades.values())) != 7402 or any(len(row) > 5 for row in grades.values()):
        raise ValueError(f"{path}: expected 7,402 judgments and at most five per query")
    return grades


def index_version(value):
    if not isinstance(value, str) or not value.isprintable() or value != value.strip() or value in ("", "none"):
        raise ValueError("invalid or missing index version")
    return value


def parse_result(row):
    total, ms, items = (row.get(field) for field in ("total", "ms", "items"))
    if type(total) is not int or total < 0 or type(ms) is not int or ms < 0:
        raise ValueError("total and ms must be nonnegative integers")
    if not isinstance(items, list) or len(items) != min(total, DEPTH):
        raise ValueError(f"expected min(total, {DEPTH}) items")
    keys = []
    for item in items:
        key = item.get("key") if isinstance(item, dict) else None
        if not isinstance(key, str) or PRODUCT_KEY.fullmatch(key) is None or key in keys:
            raise ValueError("missing, invalid, or repeated product key")
        keys.append(key)
    return Result(tuple(keys), total, ms)


def _json_object(pairs):
    result = {}
    for key, value in pairs:
        if key in result:
            raise ValueError(f"repeated JSON key {key!r}")
        result[key] = value
    return result


def _invalid_constant(value):
    raise ValueError(f"invalid JSON value {value}")


def load_snapshot(path, queries):
    results = {}
    version = None
    archives = set()
    with path.open(encoding="utf-8") as stream:
        for line_number, line in enumerate(stream, 1):
            try:
                row = json.loads(line, object_pairs_hook=_json_object, parse_constant=_invalid_constant)
                if not isinstance(row, dict):
                    raise ValueError("expected a JSON object")
                query_id = row.get("id")
                if type(query_id) is not int or query_id not in queries or query_id in results:
                    raise ValueError(f"unexpected or repeated query ID {query_id!r}")
                if row.get("q") != queries[query_id].text:
                    raise ValueError(f"query text differs from fixture for ID {query_id}")
                row_version = index_version(row.get("v"))
                if version is not None and row_version != version:
                    raise ValueError(f"mixed rebuilds ({version!r} and {row_version!r})")
                version = row_version
                meta = row.get("meta", {})
                if not isinstance(meta, dict):
                    raise ValueError("invalid price metadata")
                archive = meta.get("version")
                archives.add(index_version(archive) if archive is not None else None)
                if len(archives) > 1:
                    raise ValueError("mixed or missing archive versions")
                results[query_id] = parse_result(row)
            except ValueError as error:
                raise ValueError(f"{path}:{line_number}: {error}") from error
    if missing := queries.keys() - results.keys():
        sample = ", ".join(map(str, sorted(missing)[:10]))
        raise ValueError(f"{path}: missing {len(missing)} query IDs (first: {sample})")
    return Snapshot(version, results, archives.pop())
