"""Load the demo corpus (data/docs/index.yaml) into the database.

    python manage.py seed_demo             # documents and versions
    python manage.py seed_demo --analyze   # also analyze every version
    python manage.py seed_demo --reset     # delete all documents first

Analysis uses the configured LLM: the free keyword mode when no API key is
set or ZIYRAK_FAKE_LLM=1, otherwise Claude (which costs money).
"""

from __future__ import annotations

from datetime import date, datetime, time
from zoneinfo import ZoneInfo

import yaml
from django.conf import settings
from django.core.management.base import BaseCommand

from core import models as m
from core import services

TZ = ZoneInfo("Asia/Tashkent")


class Command(BaseCommand):
    help = "Load data/docs/index.yaml into the database."

    def add_arguments(self, parser):
        parser.add_argument("--analyze", action="store_true", help="run the analysis on every version")
        parser.add_argument("--reset", action="store_true", help="delete all documents first")

    def handle(self, *args, analyze=False, reset=False, **opts):
        docs_dir = settings.ROOT_DIR / "data" / "docs"
        index = yaml.safe_load((docs_dir / "index.yaml").read_text(encoding="utf-8"))
        if reset:
            m.Document.objects.all().delete()
        store = services.get_store()
        loaded = []
        for entry in index["documents"]:
            doc = m.Document.objects.filter(company=entry["company"], title=entry["title"]).first()
            doc_id = doc.id if doc else store.add_document(
                entry["company"], entry["title"], entry["profile"], entry.get("url"), bool(entry.get("synthetic"))
            )
            for ver in entry["versions"]:
                text = (docs_dir / entry["slug"] / ver["file"]).read_text(encoding="utf-8")
                fetched = datetime.combine(date.fromisoformat(str(ver["date"])), time(9, 0), tzinfo=TZ)
                eff = ver.get("effective_date")
                vid, created = store.add_version(doc_id, text, fetched, date.fromisoformat(str(eff)) if eff else None)
                loaded.append((vid, entry["profile"]))
                if created:
                    self.stdout.write(f"  + {entry['company']} {ver['date']}")
        self.stdout.write(self.style.SUCCESS(f"{len(index['documents'])} documents, {len(loaded)} versions"))
        if analyze:
            for vid, profile in loaded:
                services.run_analysis(vid, profile)
                v = m.Version.objects.get(id=vid)
                self.stdout.write(f"  analyzed version {vid}: {v.run_status}, {v.findings.filter(unfair=True).count()} unfair")
