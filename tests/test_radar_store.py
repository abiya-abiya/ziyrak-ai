from datetime import date, datetime

import pytest

from ziyrak.market.schema import Deal, Lot, RegistryRow, RetailRow

pytestmark = pytest.mark.django_db

T0 = datetime(2026, 12, 2, 9, 50)


def _lot(lot_id="1", seller="Namuna Savdo MChJ 1", product="Сжиженный газ", price=8_000_000.0, **kw):
    base = dict(
        source="uzex", lot_id=lot_id, product=product, seller=seller, unit="тонна", volume=1.0,
        start_price=price, contracts=20, warehouse="Namuna ombor", trade_day=date(2026, 12, 2),
        trade_window="11:30-11:50", observed_at=T0,
    )
    base.update(kw)
    return Lot(**base)


def test_ingest_lots_creates_market_and_seller():
    from radar import models as m
    from radar.store import ingest_lots

    assert ingest_lots([_lot()]) == 1
    lot = m.LotObs.objects.get()
    assert lot.market.code == "lpg"
    assert lot.seller.name == "Namuna Savdo MChJ 1"
    assert lot.unit_price == 8_000_000.0
    assert lot.offered == 20.0


def test_ingest_lots_normalizes_kg_to_tonna():
    from radar import models as m
    from radar.store import ingest_lots

    ingest_lots([_lot(product="Мука пшеничная 1 сорт", unit="килограмм", volume=100, price=420_000.0)])
    lot = m.LotObs.objects.get()
    assert lot.unit_price == pytest.approx(4_200_000.0)
    assert lot.offered == pytest.approx(2.0)


def test_ingest_lots_is_idempotent():
    from radar import models as m
    from radar.store import ingest_lots

    ingest_lots([_lot(), _lot("2")])
    assert ingest_lots([_lot(contracts=10), _lot("2")]) == 0
    assert m.LotObs.objects.count() == 2
    assert m.LotObs.objects.get(lot_id="1").contracts == 10


def test_ingest_deals_keeps_identical_rows_as_separate_deals():
    from radar import models as m
    from radar.store import ingest_deals

    d = Deal("0", "414629", "Сжиженный газ", 10, "тонна", 116_000_000.0, "внутренний", "", date(2026, 12, 1))
    assert ingest_deals([d, d]) == 2
    assert ingest_deals([d, d]) == 0
    assert m.DealRow.objects.first().price == 11_600_000.0


def test_ingest_retail_by_synthetic_mxik():
    from radar import models as m
    from radar.store import ingest_retail

    row = RetailRow(T0, "SYN-flour_1", "900000001", "Namuna Dökon MChJ 1", "Toşkent", 6500.0, 1)
    assert ingest_retail([row]) == 1
    obs = m.RetailObs.objects.get()
    assert obs.market.code == "flour_1" and obs.synthetic


def test_ingest_registry_builds_pairs():
    from radar import models as m
    from radar.store import ingest_lots, ingest_registry

    ingest_lots([_lot("1", "Namuna A"), _lot("2", "Namuna B"), _lot("3", "Namuna C")])
    rows = [
        RegistryRow("900000001", "Namuna A", "D1", ("F1",), "A1"),
        RegistryRow("900000002", "Namuna B", "D1", ("F2",), "A2"),
        RegistryRow("900000003", "Namuna C", "D3", ("F3",), "A3"),
    ]
    assert ingest_registry(rows) == 1
    aff = m.Affiliation.objects.get()
    assert aff.kind == "director" and {aff.a.name, aff.b.name} == {"Namuna A", "Namuna B"}
    assert ingest_registry(rows) == 0


def test_clear_simulated_keeps_real():
    from radar import models as m
    from radar.store import clear_simulated, ingest_lots

    ingest_lots([_lot("1")])
    ingest_lots([_lot("1", "Simulyatsiya MChJ 1")], simulated=True)
    assert m.LotObs.objects.count() == 2
    clear_simulated()
    assert m.LotObs.objects.count() == 1
    assert not m.Seller.objects.filter(simulated=True).exists()
