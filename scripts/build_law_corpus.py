"""Build the law-article corpus from lex.uz.

Downloads the official Uzbek (Latin script) text of each law, splits it into
articles and writes one JSONL file per law to data/laws/<law>.jsonl:

    {"id": "competition:18", "law": "competition", "article": "18",
     "title": "...", "text": "...", "source": "<url>", "act": "..."}

Articles with a superscript number (for example 12¹) get the id "12-1".
Only the Python standard library is used, so the script runs before the
project environment exists.

Usage:
    python scripts/build_law_corpus.py            # use cached HTML if present
    python scripts/build_law_corpus.py --refresh  # download again
"""

from __future__ import annotations

import argparse
import datetime as dt
import html
import json
import re
import sys
import urllib.request
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "data" / "laws"
RAW_DIR = OUT_DIR / "raw"
USER_AGENT = "ZiyrakAI/0.1"

# law code -> lex.uz document ids. A negative id on lex.uz serves the
# Uzbek Latin-script text; the Russian id is kept for reference.
LAWS = {
    "competition": {"uz": 6518381, "ru": 6518383},  # O'RQ-850, 03.07.2023
    "consumer": {"uz": 4704, "ru": 14643},  # 221-I, 26.04.1996
    "ecommerce": {"uz": 6213382, "ru": 6213428},  # O'RQ-792, 29.09.2022
    "advertising": {"uz": 6052631, "ru": 6052633},  # O'RQ-776, 07.06.2022
    "personal_data": {"uz": 4396419, "ru": 4396428},  # O'RQ-547, 02.07.2019
}

# Element that ends the article body (the signature block at the end of the act).
STOP_CLASSES = {"SIGNATURE"}
HEADING_RE = re.compile(r"^(\d+)(?:\x01(\d+)\x02)?-modda\.?\s*(.*)$", re.S)
SUPERSCRIPT = str.maketrans("0123456789", "⁰¹²³⁴⁵⁶⁷⁸⁹")


def uz_url(doc_id: int) -> str:
    return f"https://lex.uz/docs/-{doc_id}"


def ru_url(doc_id: int) -> str:
    return f"https://lex.uz/ru/docs/{doc_id}"


def fetch(url: str, cache: Path, refresh: bool) -> str:
    if cache.exists() and not refresh:
        return cache.read_text(encoding="utf-8")
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=60) as resp:
        body = resp.read().decode("utf-8")
    cache.parent.mkdir(parents=True, exist_ok=True)
    cache.write_text(body, encoding="utf-8")
    return body


class LexParser(HTMLParser):
    """Collects (class, text) for every lex.uz document element.

    A document element is `<div class="<KIND> lx_elem">`; it holds a menu
    (`lx_elem2`, skipped) and a `<div name=...>` with the text. Siblings
    marked `lx_no_select` (classifier indexes, amendment notes) are not
    `lx_elem` and are ignored.
    """

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.elements: list[tuple[str, str]] = []
        self.title = ""
        self._stack: list[str] = []  # role of each open div
        self._kind: str | None = None
        self._buf: list[str] = []
        self._in_title = False

    def _role(self) -> set[str]:
        return set(self._stack)

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "title":
            self._in_title = True
        if tag == "sup" and "text" in self._role():
            self._buf.append("\x01")
        if tag == "br" and "text" in self._role():
            self._buf.append("\n")
        if tag in ("td", "th") and "text" in self._role():
            self._buf.append(" ")
        if tag != "div":
            return
        classes = (a.get("class") or "").split()
        if "lx_elem" in classes and self._kind is None:
            self._kind = classes[0]
            self._buf = []
            self._stack.append("elem")
        elif self._kind is not None and "lx_elem2" in classes:
            self._stack.append("skip")
        elif self._kind is not None and "name" in a and "skip" not in self._role():
            self._stack.append("text")
        else:
            self._stack.append("other")

    def handle_endtag(self, tag):
        if tag == "title":
            self._in_title = False
        if tag == "sup" and "text" in self._role():
            self._buf.append("\x02")
        if tag in ("p", "tr") and "text" in self._role():
            self._buf.append("\n")
        if tag != "div" or not self._stack:
            return
        role = self._stack.pop()
        if role == "elem":
            text = "".join(self._buf)
            text = re.sub(r"[ \t\xa0]+", " ", text)
            text = re.sub(r" *\n *", "\n", text).strip()
            self.elements.append((self._kind or "", text))
            self._kind = None
            self._buf = []

    def handle_data(self, data):
        if self._in_title:
            self.title += data
        elif "text" in self._role():
            self._buf.append(data)


def plain(text: str) -> str:
    """Turn sup markers into superscript digits."""
    return re.sub(r"\x01(\d+)\x02", lambda m: m.group(1).translate(SUPERSCRIPT), text).replace(
        "\x01", ""
    ).replace("\x02", "")


def split_articles(law: str, page: str, source: str) -> tuple[str, list[dict]]:
    p = LexParser()
    p.feed(page)
    act = html.unescape(p.title).replace("\xa0", " ").strip()
    articles: list[dict] = []
    cur: dict | None = None
    for kind, text in p.elements:
        if kind in STOP_CLASSES:
            cur = None
            break
        if kind == "CLAUSE_DEFAULT":
            m = HEADING_RE.match(text)
            if m:
                num = m.group(1) + (f"-{m.group(2)}" if m.group(2) else "")
                cur = {
                    "id": f"{law}:{num}",
                    "law": law,
                    "article": num,
                    "title": plain(m.group(3)).strip().rstrip("."),
                    "paras": [],
                    "source": source,
                    "act": act,
                }
                articles.append(cur)
                continue
        if kind == "TEXT_HEADER_DEFAULT":
            continue  # chapter heading, not article body
        if cur is not None and text:
            cur["paras"].append(plain(text))
    out = []
    for a in articles:
        paras = a.pop("paras")
        a["text"] = "\n".join(paras)
        out.append({k: a[k] for k in ("id", "law", "article", "title", "text", "source", "act")})
    return act, out


def check(law: str, articles: list[dict]) -> list[str]:
    errors = []
    ids = [a["id"] for a in articles]
    if len(ids) != len(set(ids)):
        dup = sorted({i for i in ids if ids.count(i) > 1})
        errors.append(f"{law}: duplicate article ids {dup}")
    if not articles:
        errors.append(f"{law}: no articles parsed")
    empty = [a["id"] for a in articles if not a["text"].strip()]
    # An article may be repealed and have no body; report but allow.
    if empty:
        print(f"  note: {law}: articles without body text: {empty}")
    return errors


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--refresh", action="store_true", help="download pages again")
    args = ap.parse_args(argv)

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    manifest = []
    errors: list[str] = []
    for law, ids in LAWS.items():
        url = uz_url(ids["uz"])
        page = fetch(url, RAW_DIR / f"{law}.html", args.refresh)
        act, articles = split_articles(law, page, url)
        errors += check(law, articles)
        path = OUT_DIR / f"{law}.jsonl"
        with path.open("w", encoding="utf-8", newline="\n") as f:
            for a in articles:
                f.write(json.dumps(a, ensure_ascii=False) + "\n")
        manifest.append(
            {
                "law": law,
                "act": act,
                "source": url,
                "source_ru": ru_url(ids["ru"]),
                "articles": len(articles),
                "built": dt.date.today().isoformat(),
            }
        )
        print(f"{law}: {len(articles)} articles -> {path.relative_to(ROOT).as_posix()}")

    comp = {a["article"] for a in map(json.loads, (OUT_DIR / "competition.jsonl").open(encoding="utf-8"))}
    for need in ("14", "18", "32"):
        if need not in comp:
            errors.append(f"competition: article {need} missing")

    (OUT_DIR / "manifest.json").write_text(
        json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
    )
    for e in errors:
        print("ERROR:", e, file=sys.stderr)
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main())
