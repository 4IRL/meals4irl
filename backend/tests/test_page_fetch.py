"""The page reader behind recipe addresses: what it refuses, and what it connects to.

Nothing here leaves the machine. `resolve` is a table of invented answers and `connect` leads every
allowed address to a server on this machine, noting which address was asked for.
"""

import gzip
import socket
import ssl
import threading
import time
import zlib
from collections.abc import Callable, Iterator
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest

from services.ingest import page_fetch
from services.ingest.base import UnreadableSource
from services.ingest.page_fetch import MAX_PAGE_BYTES, MAX_REDIRECTS, Page, PageFetcher, is_public_address

# Public addresses, never contacted.
PUBLIC = "93.184.216.34"
PUBLIC_2 = "8.8.4.4"
PUBLIC_V6 = "2606:2800:220:1:248:1893:25c8:1946"

Answer = Callable[[BaseHTTPRequestHandler], None]


class Site:
    """A server on this machine that stands in for every site, and a fetcher that reaches only it."""

    def __init__(self) -> None:
        self.answers: dict[str, Answer] = {}
        self.names: dict[str, list[str]] = {"cook.example": [PUBLIC]}
        self.requests: list[tuple[str, dict[str, str]]] = []
        self.lookups: list[str] = []
        self.connections: list[tuple[str, int]] = []
        site = self

        class Handler(BaseHTTPRequestHandler):
            def do_GET(self) -> None:
                site.requests.append((self.path, {key.lower(): value for key, value in self.headers.items()}))
                try:
                    site.answers[self.path](self)
                except (BrokenPipeError, ConnectionResetError):
                    pass

            def log_message(self, *_args) -> None:
                pass

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self.server.daemon_threads = True
        threading.Thread(target=self.server.serve_forever, args=(0.01,), daemon=True).start()

    def resolve(self, host: str, _port: int) -> list[str]:
        self.lookups.append(host)
        if host not in self.names:
            raise socket.gaierror("unknown name")
        return self.names[host]

    def connect(self, address: str, port: int, timeout: float) -> socket.socket:
        self.connections.append((address, port))
        return socket.create_connection(self.server.server_address[:2], timeout=timeout)

    def fetcher(self, total_seconds: float = 5) -> PageFetcher:
        return PageFetcher(self.resolve, self.connect, total_seconds)

    def page(self, path: str, body: bytes, status: int = 200, **headers: str) -> None:
        def answer(request: BaseHTTPRequestHandler) -> None:
            request.send_response(status)
            for name, value in {"Content_Type": "text/html", **headers}.items():
                request.send_header(name.replace("_", "-"), value)
            request.end_headers()
            request.wfile.write(body)

        self.answers[path] = answer


@pytest.fixture
def site() -> Iterator[Site]:
    site = Site()
    yield site
    site.server.shutdown()
    site.server.server_close()


def refusal(fetcher: PageFetcher, url: str) -> str:
    with pytest.raises(UnreadableSource) as caught:
        fetcher.fetch(url)
    return str(caught.value)


def test_reads_a_page_from_the_address_that_was_checked(site: Site) -> None:
    site.page("/pie?size=2", b"<p>Pie</p>", Content_Type="text/html; charset=ISO-8859-1")
    page = site.fetcher().fetch("http://Cook.example/pie?size=2#steps")
    assert page == Page("http://cook.example/pie?size=2", b"<p>Pie</p>", "ISO-8859-1")
    assert site.lookups == ["cook.example"]
    assert site.connections == [(PUBLIC, 80)]
    _, headers = site.requests[0]
    assert headers["host"] == "cook.example"
    assert not {"cookie", "referer", "authorization"} & headers.keys()


def test_a_dns_answer_that_changes_is_never_used(site: Site) -> None:
    """The name is looked up once, so a second, private answer has nothing to act on."""
    answers = iter([[PUBLIC], ["127.0.0.1"]])
    site.page("/", b"ok")
    fetcher = PageFetcher(lambda _host, _port: next(answers), site.connect, 5)
    assert fetcher.fetch("http://cook.example/").body == b"ok"
    assert site.connections == [(PUBLIC, 80)]
    # The next page is checked afresh.
    assert refusal(fetcher, "http://cook.example/") == page_fetch.UNREACHABLE
    assert len(site.connections) == 1


@pytest.mark.parametrize(
    "address",
    [
        "0.0.0.0", "10.1.2.3", "100.64.0.1", "100.100.100.100", "100.127.255.254", "127.0.0.1", "127.8.8.8",
        "168.63.129.16", "169.254.1.1", "169.254.169.254", "172.16.0.1", "172.31.255.255", "192.0.0.8",
        "192.0.2.1", "192.168.1.1", "198.18.0.1", "198.51.100.1", "203.0.113.9", "224.0.0.251",
        "239.255.255.250", "240.0.0.1", "255.255.255.255",
        "::", "::1", "::ffff:127.0.0.1", "::ffff:7f00:1", "::ffff:93.184.216.34", "::127.0.0.1",
        "64:ff9b::7f00:1", "64:ff9b:1::1", "100::1", "2001::1", "2001:db8::1", "2002:7f00:1::", "3fff::1",
        "fc00::1", "fd7a:115c:a1e0::1", "fd00:ec2::254", "fe80::1", "fe80::1%eth0", "fec0::1", "ff02::1",
        "", "cook.example",
    ],
)  # fmt: skip
def test_addresses_that_are_not_public_are_refused(site: Site, address: str) -> None:
    assert not is_public_address(address)
    # Alone, and hidden behind a public one.
    for answer in ([address], [PUBLIC, address]):
        site.names["cook.example"] = answer
        assert refusal(site.fetcher(), "http://cook.example/") == page_fetch.UNREACHABLE
    assert site.connections == []


@pytest.mark.parametrize("address", [PUBLIC, PUBLIC_2, PUBLIC_V6, "100.63.255.255", "100.128.0.1", "172.32.0.1"])
def test_public_addresses_are_allowed(address: str) -> None:
    assert is_public_address(address)


def test_connects_over_ipv4_only(site: Site) -> None:
    site.page("/", b"ok")
    site.names["cook.example"] = [PUBLIC_V6, PUBLIC]
    site.fetcher().fetch("http://cook.example/")
    assert site.connections == [(PUBLIC, 80)]
    site.names["cook.example"] = [PUBLIC_V6]
    assert refusal(site.fetcher(), "http://cook.example/") == page_fetch.UNREACHABLE
    assert len(site.connections) == 1


@pytest.mark.parametrize(
    "host",
    [
        "127.0.0.1", "192.168.0.1", "2130706433", "017700000001", "0x7f000001", "0177.0.0.1", "0x7f.0.0.1",
        "127.1", "127.0.1", "127.0.0.01", "127.0.0.0x1", "127.0.0.1.", "１２７.0.0.1", "127。0。0。1", "①27.0.0.1",
        "93.184.216.034", "999.1.1.1", "1.2.3.4.5",
        "[::1]", "[::ffff:127.0.0.1]", "[::ffff:7f00:1]", "[fe80::1%25eth0]", f"[{PUBLIC_V6}]",
        "localhost", "LOCALHOST", "router", "localhost.", "-a.example", "a_.b c.example", "a%2eexample.com",
    ],
)  # fmt: skip
def test_hosts_that_name_the_inside_are_refused_in_every_spelling(site: Site, host: str) -> None:
    """Even when a resolver would call them public: a spelling only a resolver understands is not looked up."""
    refused_after_lookup = {"127.0.0.1", "192.168.0.1", "127.0.0.1.", "１２７.0.0.1", "127。0。0。1", "①27.0.0.1"}

    def resolve(name: str, _port: int) -> list[str]:
        site.lookups.append(name)
        return [name] if name in ("127.0.0.1", "192.168.0.1") else [PUBLIC]

    assert refusal(PageFetcher(resolve, site.connect, 5), f"http://{host}/") == page_fetch.UNREACHABLE
    assert bool(site.lookups) == (host in refused_after_lookup)
    assert site.connections == []


@pytest.mark.parametrize(
    ("url", "message"),
    [
        ("file:///etc/passwd", page_fetch.NOT_AN_ADDRESS),
        ("ftp://cook.example/pie", page_fetch.NOT_AN_ADDRESS),
        ("gopher://cook.example/", page_fetch.NOT_AN_ADDRESS),
        ("javascript:alert(1)", page_fetch.NOT_AN_ADDRESS),
        ("//cook.example/pie", page_fetch.NOT_AN_ADDRESS),
        ("cook.example/pie", page_fetch.NOT_AN_ADDRESS),
        ("http://", page_fetch.NOT_AN_ADDRESS),
        ("http://[abc", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example:port/", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example:99999/", page_fetch.NOT_AN_ADDRESS),
        ("http://cook..example/", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example\\@127.0.0.1/", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example/a\r\nHost: b", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example/\ud800", page_fetch.NOT_AN_ADDRESS),
        ("http://cook.example/" + "a" * 2048, page_fetch.NOT_AN_ADDRESS),
        ("http://me:secret@cook.example/", page_fetch.HAS_LOGIN),
        ("http://cook.example@127.0.0.1/", page_fetch.HAS_LOGIN),
        ("http://@cook.example/", page_fetch.HAS_LOGIN),
        ("http://cook.example:22/", page_fetch.OTHER_PORT),
        ("http://cook.example:8000/", page_fetch.OTHER_PORT),
        ("https://cook.example:0/", page_fetch.OTHER_PORT),
    ],
)
def test_addresses_of_the_wrong_form_are_refused_before_any_lookup(site: Site, url: str, message: str) -> None:
    assert refusal(site.fetcher(), url) == message
    assert (site.lookups, site.connections) == ([], [])


def test_every_unreachable_address_gives_the_same_message(site: Site) -> None:
    """Refused, unknown, closed and not TLS look alike, so the import cannot map the home network."""

    def closed(_address: str, _port: int, _timeout: float) -> socket.socket:
        raise ConnectionRefusedError("[Errno 111] 192.168.1.7")

    site.names["inside.example"] = ["192.168.1.7"]
    messages = {
        refusal(site.fetcher(), "http://inside.example/"),
        refusal(site.fetcher(), "http://unknown.example/"),
        refusal(PageFetcher(site.resolve, closed, 5), "http://cook.example/"),
        refusal(site.fetcher(), "https://cook.example/"),
    }
    assert messages == {page_fetch.UNREACHABLE}


def test_tls_checks_the_certificate_against_the_name() -> None:
    tls = PageFetcher()._tls
    assert (tls.verify_mode, tls.check_hostname) == (ssl.CERT_REQUIRED, True)


def test_tries_the_next_address_when_one_is_closed(site: Site) -> None:
    site.page("/", b"ok")
    site.names["cook.example"] = [PUBLIC, PUBLIC_2]

    def connect(address: str, port: int, timeout: float) -> socket.socket:
        if address == PUBLIC:
            raise ConnectionRefusedError
        return site.connect(address, port, timeout)

    assert PageFetcher(site.resolve, connect, 5).fetch("http://cook.example/").body == b"ok"
    assert site.connections == [(PUBLIC_2, 80)]


@pytest.mark.parametrize("status", [301, 302, 303, 307, 308])
def test_follows_a_redirect_and_checks_the_new_name(site: Site, status: int) -> None:
    site.names["www.cook.example"] = [PUBLIC_2]
    site.page("/p", b"", status, Location="http://www.cook.example/pie", Set_Cookie="id=1")
    site.page("/pie", b"ok")
    assert site.fetcher().fetch("http://cook.example/p").url == "http://www.cook.example/pie"
    assert site.connections == [(PUBLIC, 80), (PUBLIC_2, 80)]
    assert "cookie" not in site.requests[1][1]


@pytest.mark.parametrize(
    "location",
    [
        "http://inside.example/", "http://127.0.0.1/", "//169.254.169.254/latest/meta-data/", "http://2130706433/",
        "http://[::1]/", "http://cook.example:8000/", "http://me:pw@cook.example/", "file:///etc/passwd",
        "http://[abc", "http://localhost/",
    ],
)  # fmt: skip
def test_a_redirect_to_a_refused_address_ends_there(site: Site, location: str) -> None:
    site.names |= {"inside.example": ["10.0.0.5"], "127.0.0.1": ["127.0.0.1"], "169.254.169.254": ["169.254.169.254"]}
    site.page("/p", b"", 302, Location=location)
    # The same message as any other failure: where the redirect led is not told.
    assert refusal(site.fetcher(), "http://cook.example/p") == page_fetch.UNREACHABLE
    assert site.connections == [(PUBLIC, 80)]


def test_the_name_is_checked_again_when_a_site_redirects_to_itself(site: Site) -> None:
    answers = iter([[PUBLIC], ["192.168.1.1"]])
    site.page("/", b"", 302, Location="/admin")
    fetcher = PageFetcher(lambda _host, _port: next(answers), site.connect, 5)
    assert refusal(fetcher, "http://cook.example/") == page_fetch.UNREACHABLE
    assert site.connections == [(PUBLIC, 80)]


def test_redirects_are_limited(site: Site) -> None:
    for number in range(MAX_REDIRECTS + 1):
        site.page(f"/{number}", b"", 302, Location=f"/{number + 1}")
    site.page(f"/{MAX_REDIRECTS + 1}", b"ok")
    assert site.fetcher().fetch("http://cook.example/1").body == b"ok"
    site.requests.clear()
    assert refusal(site.fetcher(), "http://cook.example/0") == page_fetch.UNREACHABLE
    assert len(site.requests) == MAX_REDIRECTS + 1


def test_a_redirect_outside_ascii_is_followed(site: Site) -> None:
    site.page("/p", b"", 302, Location="/crème brûlée".encode().decode("latin-1"))
    site.page("/cr%C3%A8me%20br%C3%BBl%C3%A9e", b"ok")
    assert site.fetcher().fetch("http://cook.example/p").body == b"ok"


@pytest.mark.parametrize(
    ("status", "message"),
    [(404, page_fetch.NO_SUCH_PAGE), (410, page_fetch.NO_SUCH_PAGE), (402, page_fetch.REFUSED_BY_SITE),
     (403, page_fetch.REFUSED_BY_SITE), (429, page_fetch.REFUSED_BY_SITE), (503, page_fetch.REFUSED_BY_SITE)],
)  # fmt: skip
def test_a_site_that_refuses_is_reported_and_not_asked_again(site: Site, status: int, message: str) -> None:
    site.page("/", b"no", status)
    assert refusal(site.fetcher(), "http://cook.example/") == message
    assert len(site.requests) == 1


def test_only_web_pages_are_read(site: Site) -> None:
    site.page("/pie.pdf", b"%PDF", Content_Type="application/pdf")
    assert refusal(site.fetcher(), "http://cook.example/pie.pdf") == page_fetch.NOT_A_PAGE


def test_unpacks_gzip(site: Site) -> None:
    site.page("/", gzip.compress(b"<p>Pie</p>" * 50_000), Content_Encoding="gzip")
    assert site.fetcher().fetch("http://cook.example/").body == b"<p>Pie</p>" * 50_000


def test_an_unknown_or_broken_encoding_is_refused(site: Site) -> None:
    site.page("/br", b"x", Content_Encoding="br")
    site.page("/twice", b"x", Content_Encoding="gzip, gzip")
    site.page("/broken", b"not gzip", Content_Encoding="gzip")
    for path in ("br", "twice", "broken"):
        assert refusal(site.fetcher(), f"http://cook.example/{path}") == page_fetch.UNREACHABLE


def test_a_page_over_the_limit_is_refused_while_reading(site: Site) -> None:
    sent = 0

    def endless(request: BaseHTTPRequestHandler) -> None:
        nonlocal sent
        request.send_response(200)
        request.send_header("Content-Type", "text/html")
        request.end_headers()
        while sent < 20 * MAX_PAGE_BYTES:
            request.wfile.write(b"a" * 65536)
            sent += 65536

    site.answers["/"] = endless
    assert refusal(site.fetcher(), "http://cook.example/") == page_fetch.TOO_LARGE
    assert sent < 4 * MAX_PAGE_BYTES
    site.page("/most", b"a" * MAX_PAGE_BYTES)
    assert len(site.fetcher().fetch("http://cook.example/most").body) == MAX_PAGE_BYTES


def test_a_gzip_bomb_is_refused_while_unpacking(site: Site, monkeypatch: pytest.MonkeyPatch) -> None:
    packer = zlib.compressobj(9, zlib.DEFLATED, zlib.MAX_WBITS | 16)
    bomb = b"".join(packer.compress(b"\0" * 2**20) for _ in range(300)) + packer.flush()
    assert len(bomb) < MAX_PAGE_BYTES
    unpacked = 0
    real = zlib.decompressobj

    class Counting:
        def __init__(self, wbits: int) -> None:
            self._inner = real(wbits)

        @property
        def eof(self) -> bool:
            return self._inner.eof

        def decompress(self, data: bytes, max_length: int) -> bytes:
            nonlocal unpacked
            out = self._inner.decompress(data, max_length)
            unpacked += len(out)
            return out

    monkeypatch.setattr(page_fetch.zlib, "decompressobj", Counting)
    site.page("/", bomb, Content_Encoding="gzip")
    assert refusal(site.fetcher(), "http://cook.example/") == page_fetch.TOO_LARGE
    assert unpacked == MAX_PAGE_BYTES + 1


@pytest.mark.parametrize("part", ["headers", "body", "chunks"])
def test_a_server_that_drips_runs_out_of_time(site: Site, part: str) -> None:
    stop = threading.Event()

    def drip(request: BaseHTTPRequestHandler) -> None:
        starts = {
            "headers": b"HTTP/1.1 200 OK\r\nX: ",
            "body": b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\n\r\n",
            "chunks": b"HTTP/1.1 200 OK\r\nContent-Type: text/html\r\nTransfer-Encoding: chunked\r\n\r\n",
        }
        request.wfile.write(starts[part])
        for _ in range(200):
            request.wfile.write(b"1\r\na\r\n" if part == "chunks" else b"a")
            if stop.wait(0.05):
                return

    site.answers["/"] = drip
    started = time.monotonic()
    assert refusal(site.fetcher(total_seconds=0.4), "http://cook.example/") == page_fetch.UNREACHABLE
    assert time.monotonic() - started < 2
    stop.set()


def test_redirects_share_one_time_limit(site: Site) -> None:
    def slow(request: BaseHTTPRequestHandler) -> None:
        time.sleep(0.2)
        request.send_response(302)
        request.send_header("Location", "/")
        request.end_headers()

    site.answers["/"] = slow
    assert refusal(site.fetcher(total_seconds=0.3), "http://cook.example/") == page_fetch.UNREACHABLE
    assert len(site.requests) <= 2


def test_a_slow_lookup_runs_out_of_time(site: Site) -> None:
    release = threading.Event()

    def resolve(_host: str, _port: int) -> list[str]:
        release.wait(5)
        return [PUBLIC]

    started = time.monotonic()
    assert refusal(PageFetcher(resolve, site.connect, 0.2), "http://cook.example/") == page_fetch.UNREACHABLE
    assert time.monotonic() - started < 2
    release.set()
    assert site.connections == []


def test_no_proxy_is_taken_from_the_environment(site: Site, monkeypatch: pytest.MonkeyPatch) -> None:
    for name in ("http_proxy", "HTTP_PROXY", "ALL_PROXY"):
        monkeypatch.setenv(name, "http://127.0.0.1:9")
    site.page("/", b"ok")
    assert site.fetcher().fetch("http://cook.example/").body == b"ok"
    assert site.connections == [(PUBLIC, 80)]


def test_an_answer_that_is_not_http_is_refused(site: Site) -> None:
    site.answers["/"] = lambda request: request.wfile.write(b"SSH-2.0-OpenSSH\r\n")
    assert refusal(site.fetcher(), "http://cook.example/") == page_fetch.UNREACHABLE


def test_whatever_else_goes_wrong_gives_the_same_message(site: Site) -> None:
    def broken(_host: str, _port: int) -> list[str]:
        raise ValueError("4300 digits")

    assert refusal(PageFetcher(broken, site.connect, 5), "http://cook.example/") == page_fetch.UNREACHABLE
