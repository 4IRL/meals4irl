"""Takes tracking parameters off a recipe's source links (`docs/recipe-format.md` §3 *Sources*).

Pure string work: no link is ever opened. `services.ingest.extract_draft` applies it to every
adapter's sources.
"""

from collections.abc import Iterable
from urllib.parse import unquote_plus, urlsplit

from services.recipe_draft import DraftSource

# Names that only ever track, on any site. Compared in lower case.
_TRACKING_PREFIX = "utm_"
_TRACKING_PARAMS = frozenset(
    {
        # Ad clicks: Facebook, Google, Microsoft, X, TikTok, Yandex
        "fbclid", "gclid", "gclsrc", "dclid", "gbraid", "wbraid", "msclkid", "twclid", "ttclid", "yclid",
        # Newsletters: Mailchimp, HubSpot
        "mc_cid", "mc_eid", "_hsenc", "_hsmi",
    }
)  # fmt: skip
# Names that track on one site and can mean something on another.
_HOST_PARAMS: tuple[tuple[tuple[str, ...], frozenset[str]], ...] = (
    (("youtube.com", "youtu.be"), frozenset({"si", "pp", "feature"})),
    (("instagram.com",), frozenset({"igsh", "igshid"})),
)


def _tracking_names(host: str) -> frozenset[str]:
    names = _TRACKING_PARAMS
    for domains, extra in _HOST_PARAMS:
        if any(host == domain or host.endswith("." + domain) for domain in domains):
            names |= extra
    return names


def strip_tracking_params(url: str) -> str:
    """`url` without its tracking parameters. The rest keeps its order and its exact spelling; a URL
    with none, or one that is not readable http(s), comes back as it is."""
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError:
        return url
    if parts.scheme not in ("http", "https") or not host:
        return url
    names = _tracking_names(host)

    def tracks(param: str) -> bool:
        name = unquote_plus(param.partition("=")[0]).lower()
        return name.startswith(_TRACKING_PREFIX) or name in names

    # Split by hand: urllib would rewrite the encoding of what stays.
    address, hash_mark, fragment = url.partition("#")
    page, _, query = address.partition("?")
    params = query.split("&")
    kept = [param for param in params if not tracks(param)]
    if len(kept) == len(params):
        return url
    return page + ("?" + "&".join(kept) if kept else "") + hash_mark + fragment


def clean_sources(sources: Iterable[DraftSource]) -> list[DraftSource]:
    """The sources with clean URLs, each URL once. `originalUrl` keeps what a changed one was."""
    cleaned: list[DraftSource] = []
    by_url: dict[str, DraftSource] = {}
    for source in sources:
        if source.url is None:
            cleaned.append(source)
            continue
        url = strip_tracking_params(source.url)
        original = source.url if url != source.url else source.originalUrl
        first = by_url.get(url)
        if first is None:
            by_url[url] = source.model_copy(update={"url": url, "originalUrl": original})
            cleaned.append(by_url[url])
        else:
            first.originalUrl = first.originalUrl or original
            first.label = first.label or source.label
    return cleaned
