"""Wiring between the Django app and the framework-free ziyrak core.

Tests replace the LLM with override_llm().
"""

from __future__ import annotations

import logging
import threading
from functools import lru_cache

from django.db import close_old_connections, connection

from ziyrak.analyze import analyze_version
from ziyrak.config import get_settings
from ziyrak.laws.corpus import load_corpus
from ziyrak.laws.retrieve import Retriever
from ziyrak.llm import get_llm as _core_get_llm
from ziyrak.profiles import load_profile

from .store import DjangoStore

log = logging.getLogger(__name__)
_llm_override = None
_running: set[int] = set()
_lock = threading.Lock()


def override_llm(llm) -> None:
    global _llm_override
    _llm_override = llm


def get_store() -> DjangoStore:
    return DjangoStore()


def get_llm():
    if _llm_override is not None:
        return _llm_override
    settings = get_settings()
    return _core_get_llm(settings)


def llm_mode() -> str:
    llm = get_llm()
    return getattr(llm, "name", type(llm).__name__)


@lru_cache(maxsize=1)
def corpus():
    settings = get_settings()
    return load_corpus(settings.path(settings.laws_dir))


@lru_cache(maxsize=None)
def get_retriever(profile_name: str) -> Retriever:
    profile = load_profile(profile_name)
    articles = [a for a in corpus() if a.law in profile.laws]
    return Retriever(articles, dense=get_settings().dense)


def law_by_id(law_id: str):
    return next((a for a in corpus() if a.id == law_id), None)


def is_running(version_id: int) -> bool:
    return version_id in _running


def run_analysis(version_id: int, profile_name: str):
    store = get_store()
    profile = load_profile(profile_name)
    return analyze_version(store, version_id, profile, get_retriever(profile_name), get_llm())


def start_analysis(version_id: int, profile_name: str) -> bool:
    """Run the analysis in a background thread. False if one is already running."""
    with _lock:
        if version_id in _running:
            return False
        _running.add(version_id)

    def work():
        try:
            close_old_connections()
            run_analysis(version_id, profile_name)
        except Exception:  # keep the server alive; the status shows the failure
            log.exception("analysis of version %s crashed", version_id)
            get_store().set_run_status(version_id, "partial", {"error": "internal error"})
        finally:
            connection.close()
            with _lock:
                _running.discard(version_id)

    threading.Thread(target=work, name=f"analyze-{version_id}", daemon=True).start()
    return True
