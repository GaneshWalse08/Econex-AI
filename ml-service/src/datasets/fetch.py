"""Polite, versioned downloads with a manifest.

* robots.txt is checked for every URL (unreachable robots.txt = do not fetch, per RFC 9309).
* A generic User-Agent; no personal details are sent.
* Files stream into data/raw/<category>/<source>/<version>/ under a temporary name, are hashed,
  and only then renamed. An existing file is never overwritten: identical content is reported as
  "unchanged"; different content goes into a new version folder.
* Every attempt (success or not) is appended to data/external/manifests/downloads.csv with URL,
  UTC timestamp, HTTP status, size, sha256 and licence.
"""
from __future__ import annotations

import csv
import hashlib
import json
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path

from src.core.config import SERVICE_ROOT
from src.datasets import robots

DATA = SERVICE_ROOT / "data"
RAW, PROCESSED, EXTERNAL = DATA / "raw", DATA / "processed", DATA / "external"
MANIFEST = EXTERNAL / "manifests" / "downloads.csv"
REGISTRY = SERVICE_ROOT / "config" / "external_sources.json"
MAX_BYTES = 2 * 1024 ** 3  # refuse anything above 2 GB
TIMEOUT = 120

MANIFEST_FIELDS = ["sourceId", "category", "file", "url", "status", "httpStatus", "bytes", "sha256", "md5",
                   "version", "localPath", "downloadedAt", "licence", "note"]


@dataclass
class Download:
    sourceId: str
    category: str
    file: str
    url: str
    status: str  # downloaded | unchanged | new_version | blocked_robots | failed | checksum_mismatch
    httpStatus: int | None = None
    bytes: int | None = None
    sha256: str | None = None
    md5: str | None = None
    version: str | None = None
    localPath: str | None = None
    downloadedAt: str | None = None
    licence: str | None = None
    note: str | None = None


def load_registry(path: Path = REGISTRY) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def now_utc() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


class Client:
    def __init__(self, user_agent: str, min_interval: float = 1.0):
        self.ua = user_agent
        self.min_interval = min_interval
        self._robots: dict[str, robots.Rules | None] = {}
        self._last: dict[str, float] = {}

    def _rules(self, scheme: str, host: str) -> robots.Rules | None:
        if host not in self._robots:
            try:
                req = urllib.request.Request(f"{scheme}://{host}/robots.txt", headers={"User-Agent": self.ua})
                with urllib.request.urlopen(req, timeout=30) as r:
                    self._robots[host] = robots.parse(r.read(512 * 1024).decode("utf-8", "replace"), self.ua)
            except urllib.error.HTTPError as e:
                # 4xx: no robots.txt, everything allowed. 5xx: treat the site as off-limits for now.
                self._robots[host] = robots.Rules() if 400 <= e.code < 500 else None
            except (urllib.error.URLError, TimeoutError, OSError):
                self._robots[host] = None
        return self._robots[host]

    def check(self, url: str) -> tuple[bool, str]:
        u = urllib.parse.urlsplit(url)
        rules = self._rules(u.scheme, u.netloc)
        if rules is None:
            return False, f"robots.txt of {u.netloc} could not be read; not fetching"
        path = u.path + (f"?{u.query}" if u.query else "")
        if not rules.allowed(path or "/"):
            return False, f"robots.txt of {u.netloc} disallows {path}"
        return True, ""

    def _wait(self, host: str) -> None:
        rules = self._robots.get(host)
        gap = max(self.min_interval, (rules.crawl_delay or 0) if rules else 0)
        elapsed = time.monotonic() - self._last.get(host, 0)
        if elapsed < gap:
            time.sleep(gap - elapsed)
        self._last[host] = time.monotonic()

    def get_json(self, url: str) -> dict | list:
        ok, why = self.check(url)
        if not ok:
            raise PermissionError(why)
        self._wait(urllib.parse.urlsplit(url).netloc)
        req = urllib.request.Request(url, headers={"User-Agent": self.ua, "Accept": "application/json"})
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
            return json.loads(r.read(32 * 1024 ** 2).decode("utf-8"))

    def stream(self, url: str, dest: Path, attempts: int = 6) -> tuple[int, int, str, str]:
        """Downloads url to dest (a temp path). Returns (http status, bytes, sha256, md5).

        http.client can end a body early without raising (slow or dropped connections), so the
        byte count is checked against Content-Length and a short transfer is resumed with an HTTP
        Range request; a file that still ends short is refused, never kept."""
        host = urllib.parse.urlsplit(url).netloc
        received, expected, status = 0, None, None
        dest.unlink(missing_ok=True)
        for attempt in range(attempts):
            self._wait(host)
            headers = {"User-Agent": self.ua}
            if received:
                headers["Range"] = f"bytes={received}-"
            req = urllib.request.Request(url, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=TIMEOUT) as r:
                    if received and r.status != 206:  # server ignored Range: start again
                        received = 0
                        dest.unlink(missing_ok=True)
                    status = status or r.status
                    length = r.headers.get("Content-Length")
                    if expected is None and length is not None:
                        expected = int(length) + received
                        if expected > MAX_BYTES:
                            raise ValueError(f"file is {expected / 1e9:.1f} GB, above the {MAX_BYTES / 1e9:.0f} GB limit")
                    with open(dest, "ab") as fh:
                        while chunk := r.read(1024 * 1024):
                            received += len(chunk)
                            if received > MAX_BYTES:
                                raise ValueError("file exceeded the size limit while downloading")
                            fh.write(chunk)
            except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
                if isinstance(e, urllib.error.HTTPError) or attempt == attempts - 1:
                    raise
                continue
            if expected is None or received == expected:
                break
        if expected is not None and received != expected:
            raise IOError(f"incomplete download: {received:,} of {expected:,} bytes after {attempts} attempts")
        check_integrity(dest)
        sha, md5 = hashlib.sha256(), hashlib.md5()
        with open(dest, "rb") as fh:
            while chunk := fh.read(1024 * 1024):
                sha.update(chunk)
                md5.update(chunk)
        return status or 200, received, sha.hexdigest(), md5.hexdigest()


def check_integrity(path: Path) -> None:
    """Format checks that catch truncated or HTML-error files: gzip stream end, zip directory,
    parquet magic bytes at both ends."""
    name = path.name.removesuffix(".part").lower()
    if name.endswith(".gz"):
        import gzip
        with gzip.open(path, "rb") as fh:
            while fh.read(1024 * 1024):
                pass
    elif name.endswith(".zip"):
        import zipfile
        with zipfile.ZipFile(path) as z:
            bad = z.testzip()
            if bad:
                raise IOError(f"corrupt member in zip: {bad}")
    elif name.endswith(".parquet"):
        with open(path, "rb") as fh:
            head = fh.read(4)
            fh.seek(-4, 2)
            if head != b"PAR1" or fh.read(4) != b"PAR1":
                raise IOError("not a complete parquet file")


def sha256_of(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while chunk := fh.read(1024 * 1024):
            h.update(chunk)
    return h.hexdigest()


def source_dir(src: dict) -> Path:
    return RAW / src["category"] / src["id"]


def latest_copy(src: dict, name: str) -> Path | None:
    """Most recent stored copy of a file across version folders (by folder modification time)."""
    base = source_dir(src)
    if not base.exists():
        return None
    copies = [v / name for v in base.iterdir() if v.is_dir() and (v / name).exists()]
    return max(copies, key=lambda p: p.parent.stat().st_mtime) if copies else None


def fetch_file(client: Client, src: dict, url: str, name: str, version: str, expected_md5: str | None = None) -> Download:
    """Downloads one file into raw/<category>/<source>/<version>/<name> without overwriting anything."""
    d = Download(src["id"], src["category"], name, url, "failed", licence=src.get("licence"), downloadedAt=now_utc())
    ok, why = client.check(url)
    if not ok:
        d.status, d.note = "blocked_robots", why
        return d
    target_dir = source_dir(src) / version
    target_dir.mkdir(parents=True, exist_ok=True)
    tmp = target_dir / (name.replace("/", "__") + ".part")
    try:
        d.httpStatus, d.bytes, d.sha256, d.md5 = client.stream(url, tmp)
    except urllib.error.HTTPError as e:
        d.httpStatus, d.note = e.code, f"HTTP {e.code}: {e.reason}"
        tmp.unlink(missing_ok=True)
        return d
    except Exception as e:  # network errors, size guard
        d.note = f"{type(e).__name__}: {e}"
        tmp.unlink(missing_ok=True)
        return d
    if expected_md5 and d.md5 != expected_md5:
        d.status, d.note = "checksum_mismatch", f"md5 {d.md5} differs from the published {expected_md5}"
        tmp.unlink(missing_ok=True)
        return d
    prev = latest_copy(src, name)
    if prev is not None and sha256_of(prev) == d.sha256:
        tmp.unlink(missing_ok=True)
        d.status, d.version, d.localPath = "unchanged", prev.parent.name, str(prev.relative_to(SERVICE_ROOT))
        return d
    final = target_dir / name
    if final.exists():  # same version label but different bytes: never overwrite, add a suffix
        k = 2
        while (source_dir(src) / f"{version}-{k}" / name).exists():
            k += 1
        target_dir = source_dir(src) / f"{version}-{k}"
        target_dir.mkdir(parents=True, exist_ok=True)
        final = target_dir / name
    final.parent.mkdir(parents=True, exist_ok=True)
    tmp.replace(final)
    d.status = "new_version" if prev is not None else "downloaded"
    d.version, d.localPath = target_dir.name, str(final.relative_to(SERVICE_ROOT))
    return d


def git_head(repo: str, branch: str) -> str:
    """Commit id of a public GitHub branch via the git protocol (no web scraping, no API token)."""
    out = subprocess.run(["git", "ls-remote", f"https://github.com/{repo}.git", f"refs/heads/{branch}"],
                         capture_output=True, text=True, timeout=60, check=True).stdout.split()
    if not out:
        raise RuntimeError(f"branch {branch} not found in {repo}")
    return out[0]


def plan(client: Client, src: dict) -> tuple[str, list[tuple[str, str, str | None]], str | None]:
    """Discovery: (version label, [(url, local name, expected md5)], note) for one source."""
    kind = src["kind"]
    if kind == "github":
        sha = git_head(src["repo"], src.get("branch", "main"))
        return sha[:12], [(f"https://raw.githubusercontent.com/{src['repo']}/{sha}/{f}", f.split("/")[-1], None)
                          for f in src["files"]], f"commit {sha}"
    if kind == "huggingface":
        info = client.get_json(f"https://huggingface.co/api/datasets/{src['repo']}")
        if info.get("gated") or info.get("private"):
            raise PermissionError("dataset is gated or private on Hugging Face")
        sha = info["sha"]
        keep = [s["rfilename"] for s in info.get("siblings", [])
                if s["rfilename"].lower().endswith((".csv", ".parquet", ".json", ".jsonl", ".tsv", ".md"))
                and not s["rfilename"].startswith(".")]
        if src.get("files"):  # a source may name its files (e.g. a zip the default filter would skip)
            listed = {s["rfilename"] for s in info.get("siblings", [])}
            keep = [f for f in src["files"] if f in listed]
        return sha[:12], [(f"https://huggingface.co/datasets/{src['repo']}/resolve/{sha}/{f}", f.replace("/", "__"), None)
                          for f in keep], f"revision {sha}; card data: {json.dumps(info.get('cardData', {}).get('license'))}"
    if kind == "zenodo":
        listing = client.get_json(f"https://zenodo.org/api/records/{src['record']}/files")
        entries = listing.get("entries", listing if isinstance(listing, list) else [])
        files = []
        for e in entries:
            chk = (e.get("checksum") or "")
            files.append((e["links"]["content"], e["key"], chk.split(":", 1)[1] if chk.startswith("md5:") else None))
        return f"record-{src['record']}", files, None
    if kind == "http":
        stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d")
        saves, md5s = src.get("saveAs", {}), src.get("expectedMd5", {})
        return stamp, [(src["baseUrl"] + f, saves.get(f, f), md5s.get(f)) for f in src["files"]], None
    raise ValueError(f"source kind '{kind}' is not downloadable")


def append_manifest(rows: list[Download]) -> None:
    MANIFEST.parent.mkdir(parents=True, exist_ok=True)
    new = not MANIFEST.exists()
    with open(MANIFEST, "a", newline="", encoding="utf-8") as fh:
        w = csv.DictWriter(fh, fieldnames=MANIFEST_FIELDS)
        if new:
            w.writeheader()
        for r in rows:
            w.writerow(asdict(r))


def write_licence(src: dict, version: str | None) -> None:
    out = EXTERNAL / "licenses" / f"{src['id']}.txt"
    out.parent.mkdir(parents=True, exist_ok=True)
    lines = [f"Source: {src['title']}", f"Homepage: {src.get('homepage', '')}", f"Licence: {src.get('licence', 'unknown')}",
             f"Licence URL: {src.get('licenceUrl', '')}", f"Redistribution: {src.get('redistribution', 'unknown')}",
             f"Use in ECONEX: {src.get('role', '')}", f"Version recorded: {version or '-'}", f"Recorded at: {now_utc()}"]
    if src.get("access"):
        lines.append(f"Access: {src['access']}")
    out.write_text("\n".join(lines) + "\n", encoding="utf-8")


def download_source(client: Client, src: dict, include_large: bool = False) -> tuple[list[Download], str]:
    """Returns (download rows, summary line). Blocked/existing sources produce one explanatory row."""
    if src["kind"] in ("blocked", "existing"):
        write_licence(src, None)
        status = "blocked_access" if src["kind"] == "blocked" else "existing"
        return [Download(src["id"], src["category"], "-", src.get("homepage", ""), status,
                         downloadedAt=now_utc(), licence=src.get("licence"), note=src.get("access"))], f"{src['id']}: {status}"
    if src.get("large") and not include_large:
        return [], f"{src['id']}: skipped (large archive; run with --include-large)"
    try:
        version, files, note = plan(client, src)
    except Exception as e:
        row = Download(src["id"], src["category"], "-", src.get("homepage", ""), "failed", downloadedAt=now_utc(),
                       licence=src.get("licence"), note=f"discovery failed: {type(e).__name__}: {e}")
        return [row], f"{src['id']}: discovery failed ({e})"
    rows = [fetch_file(client, src, url, name, version, md5) for url, name, md5 in files]
    write_licence(src, version + (f" ({note})" if note else ""))
    counts: dict[str, int] = {}
    for r in rows:
        counts[r.status] = counts.get(r.status, 0) + 1
    return rows, f"{src['id']}: version {version}; " + ", ".join(f"{k} {v}" for k, v in sorted(counts.items()))
