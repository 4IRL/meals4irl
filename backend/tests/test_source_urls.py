"""Tracking parameters come off every adapter's source links (F51)."""

import pytest
from fastapi.testclient import TestClient

from services.ingest import ADAPTERS, extract_draft
from services.ingest.source_urls import clean_sources, strip_tracking_params
from services.recipe_draft import DraftSource, RecipeDraftResponse


@pytest.mark.parametrize(
    ("url", "expected"),
    [
        ("https://youtu.be/abc?si=xyz", "https://youtu.be/abc"),
        ("https://www.youtube.com/watch?v=abc&si=xyz&t=30s", "https://www.youtube.com/watch?v=abc&t=30s"),
        ("https://WWW.YouTube.com/watch?si=x&v=aBc&pp=y&feature=shared", "https://WWW.YouTube.com/watch?v=aBc"),
        ("https://www.instagram.com/reel/abc/?igsh=x", "https://www.instagram.com/reel/abc/"),
        ("https://a.example/pie?utm_source=mail&utm_custom=1", "https://a.example/pie"),
        ("https://a.example/pie?UTM_Source=mail&FBCLID=1&id=7", "https://a.example/pie?id=7"),
        ("https://a.example/pie?utm%5Fsource=mail&id=7", "https://a.example/pie?id=7"),
        ("https://a.example/pie?gclid&id=7", "https://a.example/pie?id=7"),
        # What stays keeps its order, spelling, blanks and fragment.
        (
            "https://a.example/p%C3%A2te?q=a%20b+c&utm_medium=x&q=%2F&&e=#step%201?utm_source=y",
            "https://a.example/p%C3%A2te?q=a%20b+c&q=%2F&&e=#step%201?utm_source=y",
        ),
        ("https://a.example/pie?utm_source=mail#top", "https://a.example/pie#top"),
        ("https://user@a.example:8080/pie?mc_eid=1", "https://user@a.example:8080/pie"),
    ],
)
def test_strips_tracking_and_nothing_else(url: str, expected: str) -> None:
    assert strip_tracking_params(url) == expected
    assert strip_tracking_params(expected) == expected


@pytest.mark.parametrize(
    "url",
    [
        "https://a.example/pie",
        "https://a.example/pie?",
        "https://a.example/pie?id=%7B1%7D&b=2",
        # `si` and `igsh` track only on their own sites, and a look-alike host is not one.
        "https://a.example/pie?si=1&igsh=2",
        "https://notyoutube.com/watch?si=1",
        # Only a whole name counts, never a value or a part of one.
        "https://a.example/pie?q=utm_source&xutm_source=1&utm=2&gclid2=3",
        "https://a.example/utm_source=1",
        "https://a.example/pie#utm_source=1",
        # Not a link that can be read.
        "https://[abc?utm_source=1",
        "https://?utm_source=1",
        "javascript:alert(1)?utm_source=1",
        "",
    ],
)
def test_leaves_other_urls_untouched(url: str) -> None:
    assert strip_tracking_params(url) == url


def _source(url: str | None, label: str | None = None, original: str | None = None) -> DraftSource:
    return DraftSource(kind="url", url=url, label=label, originalUrl=original)


def test_sources_keep_their_original_and_equal_ones_become_one() -> None:
    sources = [
        _source("https://a.example/b"),
        _source("https://a.example/a?utm_source=1", "A"),
        _source(None, "Grandma"),
        _source("https://a.example/a?utm_source=2"),
        _source("https://a.example/b?fbclid=1", "B"),
    ]
    before = [source.model_copy() for source in sources]
    assert clean_sources(sources) == [
        _source("https://a.example/b", "B", "https://a.example/b?fbclid=1"),
        _source("https://a.example/a", "A", "https://a.example/a?utm_source=1"),
        _source(None, "Grandma"),
    ]
    assert sources == before


def test_every_adapter_is_covered(monkeypatch: pytest.MonkeyPatch) -> None:
    class PageAdapter:
        def extract(self, content, catalog=None):
            return RecipeDraftResponse(title="Pie", sources=[DraftSource(kind="url", url=content)])

    monkeypatch.setitem(ADAPTERS, "url", PageAdapter())
    draft = extract_draft("url", "https://a.example/pie?utm_source=1")
    assert draft.title == "Pie"
    assert draft.sources == [_source("https://a.example/pie", None, "https://a.example/pie?utm_source=1")]


def test_route_strips_pasted_links_and_keeps_the_notes_as_written(client: TestClient) -> None:
    text = "Pie\nhttps://a.example/pie?utm_source=mail\n\nNotes\nVideo: https://youtu.be/abc?si=x.\nhttps://a.example/tin"
    body = client.post("/recipe/draft", json={"rawText": text}).json()
    assert body["sources"] == [
        {
            "kind": "url",
            "url": "https://a.example/pie",
            "label": None,
            "originalUrl": "https://a.example/pie?utm_source=mail",
        },
        {"kind": "video", "url": "https://youtu.be/abc", "label": None, "originalUrl": "https://youtu.be/abc?si=x"},
        {"kind": "url", "url": "https://a.example/tin", "label": None, "originalUrl": None},
    ]
    assert body["notes"] == "Video: https://youtu.be/abc?si=x.\nhttps://a.example/tin"
