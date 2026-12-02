"""Writes parsed market records into the radar tables. Every function is idempotent."""

from __future__ import annotations

import hashlib
from collections import Counter, defaultdict
from collections.abc import Callable, Iterable
from datetime import datetime, time

from django.db import transaction
from django.utils import timezone

from ziyrak.market import catalog
from ziyrak.market.schema import Deal, Lot, RegistryRow, RetailRow

from . import models as m

SYN_PREFIX = "SYN-"


def _aware(dt: datetime) -> datetime:
    return timezone.make_aware(dt) if timezone.is_naive(dt) else dt


def market_for(product: str) -> m.Market:
    d = catalog.classify(product)
    obj, _ = m.Market.objects.get_or_create(
        code=d.code,
        defaults={"title": d.title, "unit": d.unit, "group": d.group, "auto": d.auto, "fx_beta": d.fx_beta},
    )
    return obj


def seller_for(name: str, synthetic: bool = False, simulated: bool = False) -> m.Seller:
    obj, _ = m.Seller.objects.get_or_create(name=name.strip()[:300], synthetic=synthetic, simulated=simulated)
    return obj


def _normalized(market: m.Market, unit: str, qty: float) -> float:
    """Quantity in the market's unit; an automatic market adopts the first unit it sees."""
    name, value = catalog.normalize_unit(unit, qty)
    if not market.unit:
        market.unit = name
        market.save(update_fields=["unit"])
    return value


@transaction.atomic
def ingest_lots(lots: Iterable[Lot], simulated: bool = False) -> int:
    """Store lots; a lot seen again on the same day updates its row. Returns rows added."""
    added = 0
    for lot in lots:
        if not lot.product.strip():
            continue
        market = market_for(lot.product)
        per_contract = _normalized(market, lot.unit, lot.volume) or 1.0
        seen = _aware(lot.observed_at)
        values = {
            "market": market,
            "seller": seller_for(lot.seller, lot.synthetic or simulated, simulated),
            "window": lot.trade_window,
            "product": lot.product[:400],
            "unit_price": lot.start_price / per_contract,
            "offered": per_contract * lot.contracts,
            "contracts": lot.contracts,
            "warehouse": lot.warehouse[:300],
            "last_seen": seen,
            "synthetic": lot.synthetic or simulated,
        }
        obj, created = m.LotObs.objects.get_or_create(
            lot_id=lot.lot_id, day=lot.trade_day, simulated=simulated, defaults={**values, "first_seen": seen}
        )
        if created:
            added += 1
        else:
            for k, v in values.items():
                setattr(obj, k, v)
            obj.save()
    return added


def _deal_key(deal: Deal, occurrence: int) -> str:
    raw = f"{deal.day}|{deal.deal_no}|{deal.contract_no}|{deal.product}|{deal.qty}|{deal.total}|{occurrence}"
    return hashlib.sha1(raw.encode("utf-8")).hexdigest()


@transaction.atomic
def ingest_deals(deals: Iterable[Deal], simulated: bool = False) -> int:
    """Store deals. Identical rows on one page are distinct deals, so their order on the page is in the key."""
    added = 0
    seen: Counter = Counter()
    for deal in deals:
        if not deal.product.strip():
            continue
        ident = (deal.day, deal.deal_no, deal.contract_no, deal.product, deal.qty, deal.total)
        seen[ident] += 1
        key = _deal_key(deal, seen[ident]) if not simulated else "sim-" + _deal_key(deal, seen[ident])[:36]
        if m.DealRow.objects.filter(row_key=key).exists():
            continue
        market = market_for(deal.product)
        qty = _normalized(market, deal.unit, deal.qty) or deal.qty
        m.DealRow.objects.create(
            market=market,
            row_key=key,
            deal_no=deal.deal_no[:40],
            contract_no=deal.contract_no[:40],
            product=deal.product[:400],
            day=deal.day,
            price=deal.total / qty if qty else deal.total,
            qty=qty,
            total=deal.total,
            kind=deal.kind[:40],
            status=deal.status[:60],
            synthetic=deal.synthetic or simulated,
            simulated=simulated,
        )
        added += 1
    return added


def _retail_market(row: RetailRow, market_of: Callable[[str], str | None] | None) -> m.Market | None:
    code = row.mxik[len(SYN_PREFIX):] if row.mxik.startswith(SYN_PREFIX) else (market_of(row.mxik) if market_of else None)
    if not code:
        return None
    market = m.Market.objects.filter(code=code).first()
    if market:
        return market
    known = {d.code: d for d in catalog.load()}
    if code not in known:
        return None
    d = known[code]
    return m.Market.objects.create(code=d.code, title=d.title, unit=d.unit, group=d.group, auto=False, fx_beta=d.fx_beta)


@transaction.atomic
def ingest_retail(
    rows: Iterable[RetailRow], simulated: bool = False, market_of: Callable[[str], str | None] | None = None
) -> int:
    """Store retail receipt lines. `market_of` maps an MXIK code to a market code for real feeds."""
    batch = []
    for row in rows:
        market = _retail_market(row, market_of)
        if market is None:
            continue
        seller = seller_for(row.seller_name, row.synthetic or simulated, simulated)
        if row.seller_tin and not seller.tin:
            seller.tin = row.seller_tin
            seller.region = seller.region or row.region
            seller.save(update_fields=["tin", "region"])
        batch.append(
            m.RetailObs(
                market=market,
                seller=seller,
                region=row.region,
                at=_aware(row.at),
                price=row.price,
                qty=row.qty,
                synthetic=row.synthetic or simulated,
                simulated=simulated,
            )
        )
    m.RetailObs.objects.bulk_create(batch)
    return len(batch)


@transaction.atomic
def ingest_registry(rows: Iterable[RegistryRow]) -> int:
    """Link sellers that share a director, a founder or an address. Returns affiliations added."""
    rows = list(rows)
    by_name = {s.name: s for s in m.Seller.objects.filter(name__in=[r.name for r in rows], simulated=False)}
    keys: dict[tuple[str, str], list[m.Seller]] = defaultdict(list)
    for r in rows:
        seller = by_name.get(r.name)
        if seller is None:
            continue
        if r.tin and seller.tin != r.tin:
            seller.tin = r.tin
            seller.save(update_fields=["tin"])
        if r.director_id:
            keys[("director", r.director_id)].append(seller)
        for f in r.founder_ids:
            keys[("founder", f)].append(seller)
        if r.address_id:
            keys[("address", r.address_id)].append(seller)
    added = 0
    for (kind, ident), sellers in keys.items():
        uniq = sorted({s.id: s for s in sellers}.values(), key=lambda s: s.id)
        for i, a in enumerate(uniq):
            for b in uniq[i + 1 :]:
                _, created = m.Affiliation.objects.get_or_create(
                    a=a, b=b, kind=kind, defaults={"detail": ident[:200], "synthetic": a.synthetic or b.synthetic}
                )
                added += created
    return added


@transaction.atomic
def clear_simulated() -> int:
    """Remove everything the live simulation injected; real and seeded rows stay."""
    n = 0
    n += m.Signal.objects.filter(sellers__simulated=True).distinct().delete()[0]
    n += m.LotObs.objects.filter(simulated=True).delete()[0]
    n += m.DealRow.objects.filter(simulated=True).delete()[0]
    n += m.RetailObs.objects.filter(simulated=True).delete()[0]
    n += m.Seller.objects.filter(simulated=True).delete()[0]
    return n


def day_start(d) -> datetime:
    return timezone.make_aware(datetime.combine(d, time(0, 0)))
