"""Capture search results from the dev API or a local backend."""

import json
import os
import time
from tempfile import NamedTemporaryFile
from urllib.parse import urlencode, urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from inputs import DEPTH, index_version, parse_result

DEV_API = "https://api-dev.pingai.eu/v1/search"


class NoRedirects(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def _dev_endpoint(endpoint):
    endpoint = endpoint.rstrip("/")
    if endpoint == DEV_API:
        return endpoint
    parsed = urlsplit(endpoint)
    if (
        parsed.scheme == "http" and parsed.hostname in ("localhost", "127.0.0.1", "::1")
        and parsed.port and parsed.path == "/v1/search"
        and parsed.username is None and not parsed.query and not parsed.fragment
    ):
        return endpoint
    raise ValueError(f"use {DEV_API} or an explicit HTTP loopback endpoint ending in /v1/search")


class SearchApi:
    def __init__(self, endpoint, delay_ms):
        if delay_ms < 300:
            raise ValueError("use at least 300 ms between requests")
        self.endpoint = _dev_endpoint(endpoint)
        self.delay = delay_ms / 1000
        self.last_request = 0.0
        self.opener = build_opener(NoRedirects())

    def get(self, suffix):
        time.sleep(max(0, self.delay - (time.monotonic() - self.last_request)))
        started = time.monotonic()
        try:
            request = Request(self.endpoint + suffix, headers={
                "Origin": "https://dev.pingai.eu", "User-Agent": "PingAI-search-quality/1.0",
            })
            with self.opener.open(request, timeout=20) as response:
                payload = json.load(response)
                cache = response.headers.get("CF-Cache-Status")
        finally:
            self.last_request = time.monotonic()
        if not isinstance(payload, dict):
            raise ValueError("expected a JSON object from the search API")
        return payload, cache, round((self.last_request - started) * 1000)

    def version(self):
        payload, _, _ = self.get("/version")
        if payload.get("current") is not True:
            raise ValueError("search index is not current")
        return index_version(payload.get("rebuiltAt"))


def capture(endpoint, queries, output, delay_ms):
    api = SearchApi(endpoint, delay_ms)
    if output.exists():
        raise FileExistsError(f"output already exists: {output}")
    version = api.version()

    def check_version():
        if api.version() != version:
            raise ValueError("index rebuilt during capture, retry against a stable index")

    with NamedTemporaryFile(mode="w", encoding="utf-8", dir=output.parent) as stream:
        for index, (query_id, query) in enumerate(queries.items()):
            if index and index % 40 == 0:
                check_version()
            # Without f, the backend leaves these ranking checks out of the edge cache.
            params = urlencode(dict(q=query.text, v=version, size=DEPTH, page=0, sort="best"))
            try:
                payload, cache, ms = api.get("?" + params)
                items = payload.get("items")
                row = {"id": query_id, "q": query.text, "v": version, "cache": cache, "ms": ms,
                       "total": payload.get("total"), "items": items, "meta": payload.get("meta", {})}
                result = parse_result(row)
            except (OSError, ValueError) as error:
                raise ValueError(f"capture failed at query {query_id}: {error}") from error
            row["items"] = [{"key": key} for key in result.keys]
            stream.write(json.dumps(row, ensure_ascii=False) + "\n")

        check_version()
        stream.flush()
        os.link(stream.name, output)
