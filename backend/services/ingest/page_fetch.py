"""Reads one web page whose address a person typed.

The server sits inside the home network, so the address must never make it talk to that network.
Every hop is checked (`_target`, `_public_addresses`) and the connection goes to the address that
was checked, never to the name again. The rules and their reasons are in
`plans/recipe-url-import/recipe-url-import.md`, *Reading an address someone typed*.
"""

import http.client
import io
import ipaddress
import logging
import re
import socket
import ssl
import time
import zlib
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from typing import NamedTuple
from urllib.parse import quote, urljoin, urlsplit

from services.ingest.base import UnreadableSource

logger = logging.getLogger("uvicorn")

TOTAL_SECONDS = 10.0
MAX_PAGE_BYTES = 5 * 1024 * 1024
MAX_REDIRECTS = 5
MAX_URL_LENGTH = 2048
# Addresses of one name to try before giving up.
MAX_ADDRESSES = 3
USER_AGENT = "Mozilla/5.0 (compatible; Meals4IRL)"

_PORTS = {"http": 80, "https": 443}
_CHUNK_BYTES = 64 * 1024
_REDIRECTS = frozenset({301, 302, 303, 307, 308})

_PASTE_INSTEAD = "Copy the recipe's text from the page and paste it here instead."
# The one message for an address that is refused, unknown, closed or too slow: telling these apart
# would let the import map the home network.
UNREACHABLE = (
    "This page could not be opened. Check the address, or copy the recipe's text from the page and paste it here instead."
)
NOT_AN_ADDRESS = "This is not a web address the app can read. It starts with http:// or https://."
HAS_LOGIN = "This address holds a user name or password. Take that part out and try again."
OTHER_PORT = "This address names a port the app does not use. Only ordinary web pages can be read."
REFUSED_BY_SITE = f"The site did not give this page to the app. {_PASTE_INSTEAD}"
NO_SUCH_PAGE = "The site says there is no page at this address. Check the address."
NOT_A_PAGE = f"This address is not a web page. {_PASTE_INSTEAD}"
TOO_LARGE = f"This page is too large to read. {_PASTE_INSTEAD}"

# Written out, because `is_global` differs between Python versions.
_REFUSED_IPV4 = tuple(
    ipaddress.IPv4Network(network)
    for network in (
        "0.0.0.0/8",
        "10.0.0.0/8",
        "100.64.0.0/10",  # carrier-grade NAT, which Tailscale uses
        "127.0.0.0/8",
        "168.63.129.16/32",  # Azure's metadata service
        "169.254.0.0/16",  # link-local, and the other clouds' metadata
        "172.16.0.0/12",
        "192.0.0.0/24",
        "192.0.2.0/24",
        "192.88.99.0/24",
        "192.168.0.0/16",
        "198.18.0.0/15",
        "198.51.100.0/24",
        "203.0.113.0/24",
        "224.0.0.0/4",
        "240.0.0.0/4",
    )
)
# Everything public is in here. Mapped, NAT64, private, link-local and multicast addresses are not.
_PUBLIC_IPV6 = ipaddress.IPv6Network("2000::/3")
_REFUSED_IPV6 = tuple(
    ipaddress.IPv6Network(network)
    for network in (
        "2001::/23",  # Teredo and other special uses
        "2001:db8::/32",
        "2002::/16",  # 6to4, which carries an IPv4 address
        "3fff::/20",
    )
)

_HOST_RE = re.compile(r"(?:[a-z0-9_](?:[a-z0-9_-]{0,61}[a-z0-9_])?\.)+[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?")
_FORBIDDEN_CHARS_RE = re.compile(r"[\x00-\x1f\x7f\\]")

# Name lookups have no time limit of their own, so they run here and the caller stops waiting.
_lookups = ThreadPoolExecutor(max_workers=4, thread_name_prefix="recipe-page-lookup")


class _Refused(Exception):
    """An address or answer the app will not go on with. The text is for the log only."""


class Page(NamedTuple):
    # The address the page was read from, after redirects.
    url: str
    body: bytes
    # The charset the server named, if any.
    charset: str | None


class _Target(NamedTuple):
    url: str
    scheme: str
    host: str
    port: int
    path: str


class Deadline:
    def __init__(self, seconds: float) -> None:
        self._end = time.monotonic() + seconds

    def remaining(self) -> float:
        left = self._end - time.monotonic()
        if left <= 0:
            raise TimeoutError("out of time")
        return left


class _DeadlineReader(io.RawIOBase):
    def __init__(self, sock: socket.socket, deadline: Deadline) -> None:
        self._sock = sock
        self._deadline = deadline

    def readable(self) -> bool:
        return True

    def readinto(self, buffer) -> int:
        self._sock.settimeout(self._deadline.remaining())
        return self._sock.recv_into(buffer)


class _DeadlineSocket:
    """What `http.client` needs of a socket, with one deadline over all reads. A plain socket
    timeout starts again at every read, so a server sending a byte at a time would never end."""

    def __init__(self, sock: socket.socket, deadline: Deadline) -> None:
        self._sock = sock
        self._deadline = deadline

    def sendall(self, data: bytes) -> None:
        self._sock.settimeout(self._deadline.remaining())
        self._sock.sendall(data)

    def makefile(self, _mode: str) -> io.BufferedReader:
        return io.BufferedReader(_DeadlineReader(self._sock, self._deadline))

    def close(self) -> None:
        """Nothing: `http.client` closes its socket while the page is still being read from it.
        `PageFetcher._read` closes the real one."""


def is_public_address(address: str) -> bool:
    try:
        ip = ipaddress.ip_address(address)
    except ValueError:
        return False
    if not ip.is_global or ip.is_multicast:
        return False
    if isinstance(ip, ipaddress.IPv4Address):
        return not any(ip in network for network in _REFUSED_IPV4)
    return ip in _PUBLIC_IPV6 and not any(ip in network for network in _REFUSED_IPV6)


def _target(url: str) -> _Target:
    """The checked parts of an address. Raises `UnreadableSource` when its form is not allowed."""
    if len(url) > MAX_URL_LENGTH or _FORBIDDEN_CHARS_RE.search(url):
        raise UnreadableSource(NOT_AN_ADDRESS)
    try:
        url.encode()  # half of a surrogate pair cannot be sent
        parts = urlsplit(url)
        port = parts.port
        # Also turns look-alike letters and digits into plain ones, so it comes before the checks.
        host = (parts.hostname or "").encode("idna").decode("ascii").lower().removesuffix(".")
    except ValueError:
        raise UnreadableSource(NOT_AN_ADDRESS) from None
    if parts.scheme not in _PORTS or not host:
        raise UnreadableSource(NOT_AN_ADDRESS)
    if "@" in parts.netloc:
        raise UnreadableSource(HAS_LOGIN)
    if port is None:
        port = _PORTS[parts.scheme]
    if port not in _PORTS.values():
        raise UnreadableSource(OTHER_PORT)
    if len(host) > 253 or not _HOST_RE.fullmatch(host):
        raise UnreadableSource(UNREACHABLE)
    last = host.rpartition(".")[2]
    if last.isdigit() or last.startswith("0x"):
        # An address, and only in its usual spelling: `127.1` or `0177.0.0.1` is a disguise.
        try:
            ipaddress.IPv4Address(host)
        except ValueError:
            raise UnreadableSource(UNREACHABLE) from None
    path = quote(parts.path or "/", safe="/%:@!$&'()*+,;=~")
    if parts.query:
        path += "?" + quote(parts.query, safe="/%:@!$&'()*+,;=~?")
    netloc = host if port == _PORTS[parts.scheme] else f"{host}:{port}"
    return _Target(f"{parts.scheme}://{netloc}{path}", parts.scheme, host, port, path)


def _resolve(host: str, port: int) -> list[str]:
    return [str(info[4][0]) for info in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)]


def _connect(address: str, port: int, timeout: float) -> socket.socket:
    # `address` is numeric, so nothing is looked up here.
    return socket.create_connection((address, port), timeout=timeout)


def _charset(content_type: str) -> str | None:
    match = re.search(r"charset\s*=\s*[\"']?([\w.:-]+)", content_type, re.IGNORECASE)
    return match.group(1) if match else None


def _read_body(response: http.client.HTTPResponse) -> bytes:
    """The page, unpacked. The limit holds for what is received and for what it unpacks to."""
    encoding = (response.getheader("Content-Encoding") or "identity").strip().lower()
    if encoding in ("gzip", "x-gzip"):
        unpack = zlib.decompressobj(zlib.MAX_WBITS | 16)
    elif encoding == "identity":
        unpack = None
    else:
        raise _Refused("unrequested content encoding")
    received = 0
    body = bytearray()
    while chunk := response.read(_CHUNK_BYTES):
        received += len(chunk)
        if unpack is not None:
            # One byte over the limit is enough to know.
            chunk = unpack.decompress(chunk, MAX_PAGE_BYTES + 1 - len(body))
        body += chunk
        if received > MAX_PAGE_BYTES or len(body) > MAX_PAGE_BYTES:
            raise UnreadableSource(TOO_LARGE)
        if unpack is not None and unpack.eof:
            break
    return bytes(body)


class PageFetcher:
    """`resolve(host, port)` gives a name's addresses and `connect(address, port, timeout)` opens a
    socket; tests replace them to reach a server of their own."""

    def __init__(
        self,
        resolve: Callable[[str, int], list[str]] = _resolve,
        connect: Callable[[str, int, float], socket.socket] = _connect,
        total_seconds: float = TOTAL_SECONDS,
    ) -> None:
        self._resolve = resolve
        self._connect = connect
        self._total_seconds = total_seconds
        self._tls = ssl.create_default_context()

    def fetch(self, url: str, deadline: Deadline | None = None) -> Page:
        """The page at `url`. Raises `UnreadableSource`, with a message for the user, when there is none."""
        deadline = deadline or Deadline(self._total_seconds)
        target = _target(url)
        try:
            for _ in range(MAX_REDIRECTS + 1):
                result = self._read(target, deadline)
                if isinstance(result, Page):
                    return result
                try:
                    target = _target(result)
                except UnreadableSource:
                    raise _Refused("redirect to an address that is not allowed") from None
            raise _Refused("too many redirects")
        except UnreadableSource:
            raise
        except Exception as error:
            # Failed lookups, refused connections, TLS errors, timeouts, and whatever a server can send
            # that nobody thought of.
            logger.info("Recipe page not read: %s: %r", type(error).__name__, str(error)[:200])
            raise UnreadableSource(UNREACHABLE) from None

    def _public_addresses(self, target: _Target, deadline: Deadline) -> list[str]:
        """The name's IPv4 addresses, once all of its addresses are known to be public."""
        lookup = _lookups.submit(self._resolve, target.host, target.port)
        try:
            addresses = lookup.result(timeout=deadline.remaining())
        finally:
            lookup.cancel()
        if not all(is_public_address(address) for address in addresses):
            raise _Refused("not a public address")
        # A device at home can have an IPv6 address that looks as public as any other.
        ipv4 = [address for address in dict.fromkeys(addresses) if ":" not in address]
        if not ipv4:
            raise _Refused("no IPv4 address")
        return ipv4[:MAX_ADDRESSES]

    def _open(self, target: _Target, deadline: Deadline) -> socket.socket:
        addresses = self._public_addresses(target, deadline)
        for tries_left in range(len(addresses), 0, -1):
            address = addresses[-tries_left]
            try:
                sock = self._connect(address, target.port, deadline.remaining() / tries_left)
                break
            except OSError:
                if tries_left == 1:
                    raise
        if target.scheme == "http":
            return sock
        try:
            sock.settimeout(deadline.remaining())
            return self._tls.wrap_socket(sock, server_hostname=target.host)
        except BaseException:
            sock.close()
            raise

    def _read(self, target: _Target, deadline: Deadline) -> Page | str:
        """The page, or the address it redirects to."""
        sock = self._open(target, deadline)
        connection = http.client.HTTPConnection(target.host, target.port)
        connection.sock = _DeadlineSocket(sock, deadline)
        try:
            connection.putrequest("GET", target.path, skip_host=True, skip_accept_encoding=True)
            connection.putheader("Host", urlsplit(target.url).netloc)
            connection.putheader("User-Agent", USER_AGENT)
            connection.putheader("Accept", "text/html,application/xhtml+xml")
            connection.putheader("Accept-Encoding", "gzip")
            connection.putheader("Connection", "close")
            connection.endheaders()
            response = connection.getresponse()
            location = response.getheader("Location")
            if response.status in _REDIRECTS and location:
                # Header bytes arrive as Latin-1; an address outside ASCII is UTF-8.
                location = location.encode("latin-1").decode("utf-8", errors="replace")
                try:
                    return urljoin(target.url, location.strip())
                except ValueError:
                    raise _Refused("unreadable redirect") from None
            if response.status in (404, 410):
                raise UnreadableSource(NO_SUCH_PAGE)
            if response.status != 200:
                raise UnreadableSource(REFUSED_BY_SITE)
            content_type = response.getheader("Content-Type") or "text/html"
            if content_type.partition(";")[0].strip().lower() not in ("text/html", "application/xhtml+xml"):
                raise UnreadableSource(NOT_A_PAGE)
            return Page(target.url, _read_body(response), _charset(content_type))
        finally:
            connection.close()
            sock.close()
