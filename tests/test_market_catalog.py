import pytest

from ziyrak.market import catalog
from ziyrak.text.alifbo import to_new


@pytest.mark.parametrize(
    ("product", "code"),
    [
        ("Сжиженный газ", "lpg"),
        ("Сжиженный газ пропан-бутан", "lpg"),
        ("Портландцемент II/А-И 32,5 Н (навал)", "cement_32"),
        ("Портландцемент ЦЕМ II/А-И 42,5Н", "cement_42"),
        ("Мука пшеничная 1 сорт", "flour_1"),
        ("Мука пшеничная высший сорт", "flour_top"),
        ("Арматура 12 мм Ст35ГС немерной длины АО Узметкомбинат", "rebar"),
        ("Арматура 18 ст 35 ГС мерной длины", "rebar"),
        ("Пшеница 3 класс", "wheat"),
        ("Дизельное топливо ЕВРО-Л (А,В,С)-К4 SSDF", "diesel"),
        ("Дизтопливо,  Денау н/б", "diesel"),
        ("Аммиачная селитра «А» (навал)", "ammonium_nitrate"),
        ("Карбамид «Б» количество азота не менее 46,2% (в мешках)", "urea"),
        ("Уголь 2 БР (Форвард)", "coal"),
        ("Семена хлопчатника технические 1 класс 1 сорт", "cottonseed"),
        ("Хлопковое волокно средневолокнистое 1 сорт", "cotton_fiber"),
        ("Сахар-песок", "sugar"),
        ("Масло подсолнечное рафинированное", "sunflower_oil"),
        ("Полиэтилен высокого давления", "polyethylene"),
        ("Сера техническая", "sulfur"),
        ("Отруби пшеничные", "bran"),
    ],
)
def test_classify_known_markets(product, code):
    assert catalog.classify(product).code == code


def test_classify_unknown_creates_auto_market():
    m = catalog.classify("Канат стальной двойной свивки 12 мм")
    again = catalog.classify("Канат стальной двойной свивки 12 мм")
    assert m.auto is True
    assert m.code.startswith("auto:")
    assert m.code == again.code
    assert m.code.isascii()


def test_seller_and_warehouse_words_do_not_split_markets():
    a = catalog.classify("Шпагат вязальный 2 мм,  Namuna Savdo  МЧЖ")
    b = catalog.classify('Шпагат вязальный 2 мм АО "Namuna"')
    assert a.auto and a.code == b.code


def test_every_market_has_uzbek_2026_title():
    for m in catalog.load():
        assert to_new(m.title) == m.title, m.title
        assert m.unit and m.group


def test_catalogue_covers_the_whole_market():
    markets = catalog.load()
    assert len(markets) >= 40
    assert len({m.code for m in markets}) == len(markets)


def test_normalize_unit_kg_to_tonna():
    assert catalog.normalize_unit("килограмм", 100) == ("tonna", pytest.approx(0.1))
    assert catalog.normalize_unit("тонна", 5) == ("tonna", 5)
    assert catalog.normalize_unit("декалитр", 2) == ("litr", 20)
    assert catalog.normalize_unit("штука", 3) == ("dona", 3)
