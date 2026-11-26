"""Synchronous HTTP client of the plugin: implementation of the ``HttpClient`` protocol.

- **stdlib** (``urllib``), no ``httpx``: ``httpx`` is not a declared dependency of the plugin and
  the real gain (connection pooling) does not pay off — RSS runs in the background, 4 at a time.
- **Injectable transport**: ``Transport`` = ``Callable[[TransportRequest], HttpResponse]``, one
  request, **without** following redirects; status >= 400 is a response, not an exception; network
  failure → ``TransportError``/``OSError``; timeout → ``TransportTimeout``/``TimeoutError``. The
  default is ``UrllibTransport``. Tests pass a fake to ``Client(transport=...)``; ``build`` keeps
  the contract signature.
- **Redirects** are followed here (up to ``MAX_REDIRECTS``), one hop at a time: headers, cookie
  and semaphore are recomputed for each hop's host (``SOCS`` never leaves YouTube).
- **Retries**: ``ATTEMPTS`` in total for 429, 5xx and network error/timeout, with exponential
  backoff (``BACKOFF_BASE_S`` · 2ⁿ, +0–25 % jitter) or ``Retry-After`` (capped at
  ``MAX_BACKOFF_S``). The semaphore slot is released while waiting. Once exhausted: 429/5xx return
  the last response; network/timeout → ``HttpError``.
- **Concurrency**: at most ``MAX_PER_HOST`` requests in flight per host, in a ``HostLimiter``
  shared by the process (the only mutable global state of this module).
- **Headers**: desktop browser ``User-Agent``, English ``Accept-Language`` (the parsers read texts
  such as "3 days ago"), ``gzip``; cookie ``SOCS=CAI`` only on ``YOUTUBE_COOKIE_HOSTS``.
- Only ``http``/``https``. The client keeps no closed host list (the address filter below is the
  boundary); ``KNOWN_HOSTS`` documents the plugin's hosts for the catalog disclosure.
- **Public addresses only** (anti-SSRF): ``UrllibTransport`` refuses to connect to loopback,
  private, link-local (cloud metadata ``169.254.169.254``), carrier-grade NAT, multicast, reserved,
  site-local and unspecified addresses, including IPv4 hidden in IPv6 (mapped, translated,
  compatible, NAT64, 6to4, Teredo). The check runs on every hop (each redirect is a new
  request). On a direct connection it runs on the addresses actually dialled, so DNS rebinding
  between check and connect does not get through.
- Only direct requests are supported. Each hop checks the system policy before opening the URL.
- **Fake-IP ranges**: some systems answer public names from a reserved block (usually
  ``198.18.0.0/15``). Like Hermes core, that block is refused unless the operator declares it in
  ``security.fake_ip_ranges`` (or when the operator allows private URLs, review B-09: core then
  answers yes for any reserved address a declaration could excuse), or the caller passes
  ``fake_ip_ranges=``. Hermes core is asked through the published ``tools.url_safety.is_safe_url``
  on the literal address, so it follows the active profile and the plugin never parses the
  config. Core is asked only when an answer falls outside the classes a declaration can never
  excuse (loopback, RFC 1918, link-local, CGNAT, multicast, unspecified), which stay refused
  whatever core says; an entry overlapping one of them is dropped.
- **TLS trust**: ``ssl.create_default_context()``, never ``certifi``'s bundle (``_ssl_context``).
  Inside the Hermes process core has installed ``truststore``, so that is the system store. In
  the plugin host (``plugins.isolation: host``) core does not install it, so there it is
  OpenSSL's default paths (on macOS ``/etc/ssl/cert.pem``, not the keychain), as for core's own
  code in that process.
- **Body limits**: ``max_bytes`` caps both the bytes on the wire and the decompressed body (no
  gzip bomb); the total deadline is checked after every socket read, so a server that drips one
  byte at a time cannot hold a request open past ``timeout``.
"""

from __future__ import annotations

import contextlib
import email.utils
import functools
import http.client
import ipaddress
import logging
import random
import socket
import ssl
import threading
import time
import urllib.error
import urllib.request
import zlib
from collections.abc import Callable, Iterable, Iterator, Mapping
from dataclasses import dataclass
from urllib.parse import urlencode, urljoin, urlsplit, urlunsplit

from tube_pkg.core.types import Clock, HttpClient, HttpError, HttpResponse, Settings, SystemClock

USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)
DEFAULT_HEADERS: Mapping[str, str] = {
    "User-Agent": USER_AGENT,
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "en-US,en;q=0.9",
    "Accept-Encoding": "gzip, deflate",
}
YOUTUBE_COOKIE_HOSTS = frozenset({"youtube.com", "www.youtube.com", "m.youtube.com"})
"""The only hosts that receive the anonymous consent cookie."""
CONSENT_COOKIE = "SOCS=CAI"
KNOWN_HOSTS = (
    "www.youtube.com",
    "youtube.com",
    "m.youtube.com",
    "i.ytimg.com",
    "127.0.0.1",
    "localhost",
)

DEFAULT_TIMEOUT_S = 10.0
ATTEMPTS = 3
"""Attempts in total (1 + 2 retries)."""
BACKOFF_BASE_S = 0.5
MAX_BACKOFF_S = 10.0
MAX_PER_HOST = 4
MAX_REDIRECTS = 10
MAX_RESPONSE_BYTES = 32 * 1024 * 1024
"""Cap for ``get`` (YouTube pages are ~1–2 MB), on the wire and after decompression."""

RETRY_STATUSES = frozenset({429, 500, 502, 503, 504})
REDIRECT_STATUSES = frozenset({301, 302, 303, 307, 308})
_CHUNK = 64 * 1024
_SENSITIVE_ON_CROSS_HOST = frozenset({"cookie", "authorization"})

log = logging.getLogger(__name__)


# --------------------------------------------------------------------------------------------
# Transport
# --------------------------------------------------------------------------------------------


class TransportError(Exception):
    """Network failure (connection, DNS, TLS, truncated body). Retryable."""


class TransportTimeout(TransportError):
    """Request deadline exceeded. Retryable."""


class ResponseTooLarge(TransportError):
    """Body larger than ``max_bytes``. **Not** retried."""


class AddressBlocked(TransportError):
    """The host resolves to a non-public address (loopback, private network...). **Not** retried."""


class _NetworkPolicyBlocked(TransportError):
    """Direct access is unavailable. Not retried."""


UNREACHABLE_MESSAGE = (
    "YouTube could not be reached from this computer: HermesTube only connects to it directly, "
    "and this computer is set to send web requests another way."
)
"""Why no request goes out while ``direct_requests_available()`` is false (review B-10). It says
what happens and never names a kind of network program (rule R1)."""


def direct_requests_available() -> bool:
    """``False`` when the system names another route for web requests (any key of
    ``urllib.request.getproxies`` other than the exclusions list): HermesTube then makes no
    request. Only the keys are read; an unreadable policy counts as unavailable."""
    try:
        return all(key == "no" for key in urllib.request.getproxies())
    except Exception:  # noqa: BLE001 - an unreadable policy is not permission to connect
        return False


@dataclass(frozen=True, slots=True)
class TransportRequest:
    method: str
    url: str
    headers: Mapping[str, str]
    timeout: float
    max_bytes: int | None = None


Transport = Callable[[TransportRequest], HttpResponse]


# ------------------------------------------------------------------ address policy (anti-SSRF)

_IP = ipaddress.IPv4Address | ipaddress.IPv6Address
_Network = ipaddress.IPv4Network | ipaddress.IPv6Network
_NAT64 = ipaddress.ip_network("64:ff9b::/96")
_IPV4_TRANSLATED = ipaddress.ip_network("::ffff:0:0:0/96")  # RFC 2765 ``::ffff:0:a.b.c.d``
# deprecated ``::a.b.c.d`` (RFC 4291, "IPv4-Compatible IPv6 Address")
_IPV4_COMPATIBLE = ipaddress.ip_network("::/96")
_V6_NOT_COMPATIBLE = ipaddress.ip_network("::/127")  # ``::`` and ``::1`` stay IPv6
_UNDECLARABLE = tuple(
    ipaddress.ip_network(n)
    for n in (
        # core's list (tools/url_safety.py at v0.23.1): unspecified, loopback, RFC 1918,
        # link-local, CGNAT, and their IPv6 counterparts
        "0.0.0.0/32",
        "127.0.0.0/8",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "169.254.0.0/16",
        "100.64.0.0/10",
        "::/128",
        "::1/128",
        "fc00::/7",
        "fe80::/10",
        # plus site-local (deprecated, still routed inside some networks; ``ipaddress`` calls it
        # global) and multicast, which this client never dials
        "fec0::/10",
        "224.0.0.0/4",
        "ff00::/8",
    )
)
"""Address classes a fake-IP declaration can never excuse."""


def _address(ip: str) -> _IP | None:
    """The address *ip* stands for, with IPv4 carried inside IPv6 unwrapped; ``None`` if bad.

    Unwrapped forms (V01-F5): IPv4-mapped ``::ffff:0:0/96``, IPv4-translated
    ``::ffff:0:0:0/96``, IPv4-compatible ``::/96`` (but not ``::`` or ``::1``), NAT64
    ``64:ff9b::/96``, 6to4 ``2002::/16`` and Teredo ``2001::/32``. A Teredo address names two
    IPv4 hosts (the server and the client): it stands for the server when that one is not
    global, so it is public only when both are."""
    try:
        addr: _IP = ipaddress.ip_address(str(ip).split("%", 1)[0])
    except ValueError:
        return None
    if not isinstance(addr, ipaddress.IPv6Address):
        return addr
    if addr.ipv4_mapped is not None:
        return addr.ipv4_mapped
    if addr in _NAT64 or addr in _IPV4_TRANSLATED:
        return ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
    if addr in _IPV4_COMPATIBLE and addr not in _V6_NOT_COMPATIBLE:
        return ipaddress.IPv4Address(int(addr) & 0xFFFFFFFF)
    if addr.sixtofour is not None:
        return addr.sixtofour
    if addr.teredo is not None:
        server, client = addr.teredo
        return client if _global(server) else server
    return addr


def _global(addr: _IP) -> bool:
    if isinstance(addr, ipaddress.IPv6Address) and addr.is_site_local:
        return False
    return bool(addr.is_global) and not addr.is_multicast


def _undeclarable(addr: _IP) -> bool:
    return any(addr.version == net.version and addr in net for net in _UNDECLARABLE)


def is_public_address(ip: str, fake_ip_ranges: Iterable[_Network] = ()) -> bool:
    """``True`` only for a globally routable unicast address, or one inside a declared fake-IP
    block (*fake_ip_ranges*; empty by default, so ``198.18.0.0/15`` is not public).

    IPv4 carried inside IPv6 (mapped, translated, compatible, NAT64 ``64:ff9b::/96``, 6to4
    ``2002::/16``, Teredo; see ``_address``) is judged by the embedded IPv4. Anything that does
    not parse is not public. A block can never excuse loopback, private, link-local, site-local,
    CGNAT, multicast or unspecified addresses.
    """
    addr = _address(ip)
    if addr is None:
        return False
    if _global(addr):
        return True
    if _undeclarable(addr):
        return False
    return any(addr.version == net.version and addr in net for net in fake_ip_ranges)


def parse_fake_ip_ranges(entries: object) -> tuple[_Network, ...]:
    """The usable blocks of a ``security.fake_ip_ranges``-style value (one string or a list).

    Same rules as Hermes core: an entry that does not parse, or that overlaps a class no
    declaration can excuse (``0.0.0.0/0`` and ``::/0`` included), is dropped.
    """
    if isinstance(entries, str | ipaddress.IPv4Network | ipaddress.IPv6Network):
        entries = [entries]
    if isinstance(entries, Mapping | bytes) or not isinstance(entries, Iterable):
        return ()
    networks: list[_Network] = []
    for entry in entries:
        try:
            net = ipaddress.ip_network(str(entry).strip(), strict=False)
        except ValueError:
            log.debug("http: ignoring unparseable fake_ip_ranges entry %r", entry)
            continue
        if any(net.version == r.version and net.overlaps(r) for r in _UNDECLARABLE):
            log.debug("http: ignoring fake_ip_ranges entry %r: it covers internal addresses", entry)
            continue
        networks.append(net)
    return tuple(networks)


def core_declares_fake_ip(ip: str) -> bool:
    """``True`` when Hermes core would dial *ip*, asked through the published
    ``tools.url_safety.is_safe_url`` on the literal address (no DNS, no config parsing here).

    Core answers from the active profile's ``security.fake_ip_ranges``, or when the operator
    allows private URLs (``security.allow_private_urls``: then any reserved address outside the
    internal classes, ``240.0.0.0/4`` and the TEST-NETs included, is a yes). Only addresses that
    are neither global nor internal ever reach this question (see ``_AddressPolicy.allows``).
    ``False`` when Hermes is not importable: the secure default."""
    try:
        from tools.url_safety import is_safe_url
    except Exception:  # noqa: BLE001 - outside Hermes nothing is declared
        return False
    host = f"[{ip}]" if ":" in ip else ip
    try:
        return bool(is_safe_url(f"http://{host}/"))
    except Exception:  # noqa: BLE001 - fail closed
        return False


class _AddressPolicy:
    """Decides which resolved addresses one transport may dial.

    *fake_ip_ranges* ``None`` asks Hermes core (``core_declares_fake_ip``), and only for an
    address a declaration could excuse; anything else is fixed by the caller.
    """

    def __init__(self, fake_ip_ranges: Iterable[object] | None = None) -> None:
        self._fixed = None if fake_ip_ranges is None else parse_fake_ip_ranges(fake_ip_ranges)

    def allows(self, ip: str) -> bool:
        addr = _address(ip)
        if addr is None:
            return False
        if _global(addr):
            return True
        if _undeclarable(addr):
            return False
        if self._fixed is not None:
            return is_public_address(ip, self._fixed)
        return core_declares_fake_ip(ip)


def _blocked(host: str, ip: str) -> AddressBlocked:
    shown = host if host == ip else f"{host} ({ip})"
    return AddressBlocked(f"refusing to connect to non-public address {shown}")


def _resolve(host: str, port: int) -> list[tuple]:
    return socket.getaddrinfo(host, port, 0, socket.SOCK_STREAM)


def check_host(host: str, port: int, *, allows: Callable[[str], bool] = is_public_address) -> None:
    """Raises ``AddressBlocked`` if *host* is, or resolves to, any address *allows* refuses
    (by default: any non-public address, with no fake-IP block declared).

    A name that does not resolve is left alone (the request fails on its own later)."""
    try:
        infos = _resolve(host, port)
    except (OSError, UnicodeError):
        return
    for info in infos:
        ip = str(info[4][0])
        if not allows(ip):
            raise _blocked(host, ip)


_DEFAULT_TIMEOUT = getattr(socket, "_GLOBAL_DEFAULT_TIMEOUT", object())


def _connect_public(
    address,
    timeout=_DEFAULT_TIMEOUT,
    source_address=None,
    *,
    allows: Callable[[str], bool] = is_public_address,
):
    """``socket.create_connection`` that only dials public addresses.

    The resolved addresses are filtered **before** ``connect`` (no SYN to an internal host), and
    the connection is made to the vetted IP itself, so a second DNS answer cannot swap it.
    """
    host, port = address[0], address[1]
    infos = _resolve(host, port)
    allowed = [i for i in infos if allows(str(i[4][0]))]
    if not allowed:
        raise _blocked(str(host), str(infos[0][4][0]) if infos else "?")
    last: OSError | None = None
    for family, kind, proto, _canon, sockaddr in allowed:
        sock = socket.socket(family, kind, proto)
        try:
            if timeout is not _DEFAULT_TIMEOUT:
                sock.settimeout(timeout)
            if source_address:
                sock.bind(source_address)
            sock.connect(sockaddr)
            return sock
        except OSError as err:
            last = err
            sock.close()
    assert last is not None
    raise last


def _public_connection(base: type, allows: Callable[[str], bool]) -> type:
    class _Public(base):  # type: ignore[valid-type, misc]
        def __init__(self, *args, **kwargs) -> None:
            super().__init__(*args, **kwargs)
            self._create_connection = functools.partial(_connect_public, allows=allows)

    _Public.__name__ = f"Public{base.__name__}"
    return _Public


class _PublicHTTPHandler(urllib.request.HTTPHandler):
    def __init__(self, allows: Callable[[str], bool]) -> None:
        super().__init__()
        self._conn = _public_connection(http.client.HTTPConnection, allows)

    def http_open(self, req):
        return self.do_open(self._conn, req)


class _PublicHTTPSHandler(urllib.request.HTTPSHandler):
    def __init__(self, context: ssl.SSLContext, allows: Callable[[str], bool]) -> None:
        super().__init__(context=context)
        self._public_context = context
        self._conn = _public_connection(http.client.HTTPSConnection, allows)

    def https_open(self, req):
        return self.do_open(self._conn, req, context=self._public_context)


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None  # the Client follows (or not) on its own


def _ssl_context() -> ssl.SSLContext:
    """Verifying TLS context: Python's default one, as Hermes core's own code gets (plan B25).

    In the Hermes process core installs ``truststore`` into ``ssl.SSLContext`` at start
    (``agent/ssl_verify.py``), so there a default context uses the OS verifier (a corporate root
    installed by MDM works). The plugin host (``plugins.isolation: host``) never installs it at
    v0.23.1 (``plugin_host_child.main``), and neither does a process outside Hermes, so there it
    is OpenSSL's default paths. ``agent/ssl_verify`` is not in the published plugin API at
    v0.23.1, so it is not imported, and no ``cafile`` (``certifi``) replaces it."""
    return ssl.create_default_context()


class UrllibTransport:
    """Default transport over ``urllib``: one request, no redirect following, no stored cookies,
    a total deadline of ``timeout`` to connect and read the body, public addresses only (unless
    *allow_private_networks*).

    *fake_ip_ranges* (CIDR strings or networks) are the fake-IP blocks to accept; ``None`` follows
    the operator's ``security.fake_ip_ranges`` (see the module docstring).
    """

    def __init__(
        self,
        ssl_context: ssl.SSLContext | None = None,
        *,
        allow_private_networks: bool = False,
        fake_ip_ranges: Iterable[object] | None = None,
    ) -> None:
        context = ssl_context or _ssl_context()
        # Only the checked direct path is supported; do not let urllib select another handler.
        handlers: list[urllib.request.BaseHandler] = [urllib.request.ProxyHandler({})]
        if allow_private_networks:
            handlers.append(urllib.request.HTTPSHandler(context=context))
        else:
            allows = _AddressPolicy(fake_ip_ranges).allows
            handlers += [_PublicHTTPHandler(allows), _PublicHTTPSHandler(context, allows)]
        self._opener = urllib.request.build_opener(_NoRedirect(), *handlers)

    def _open(self, req: TransportRequest):
        # Inspect keys only. An exclusions list alone specifies no route. With any route
        # configured, stop rather than interpreting its value or making a host exception.
        if not direct_requests_available():
            raise _NetworkPolicyBlocked(UNREACHABLE_MESSAGE)
        request = urllib.request.Request(req.url, headers=dict(req.headers), method=req.method)
        return self._opener.open(request, timeout=req.timeout)

    def __call__(self, req: TransportRequest) -> HttpResponse:
        deadline = time.monotonic() + req.timeout
        try:
            try:
                resp = self._open(req)
            except urllib.error.HTTPError as err:  # 3xx/4xx/5xx: a response, not an exception
                resp = err
            with contextlib.closing(resp):
                status = int(resp.getcode() or 0)
                headers = _merge_headers(resp.headers.items() if resp.headers else ())
                body = _read_body(resp, deadline, req.max_bytes)
        except TransportError:
            raise
        except urllib.error.URLError as err:
            reason = err.reason
            if isinstance(reason, TransportError):
                raise reason from err
            if isinstance(reason, TimeoutError):
                raise TransportTimeout(f"timeout: {reason}") from err
            raise TransportError(str(reason)) from err
        except TimeoutError as err:
            raise TransportTimeout(f"timeout: {err}") from err
        except (OSError, http.client.HTTPException) as err:
            raise TransportError(f"{type(err).__name__}: {err}") from err
        body = _decode(body, _header(headers, "content-encoding") or "", req.max_bytes)
        return HttpResponse(status=status, url=req.url, headers=headers, content=body)


def _merge_headers(items) -> dict[str, str]:
    out: dict[str, str] = {}
    for key, value in items:
        k = key.lower()
        out[k] = f"{out[k]}, {value}" if k in out else value
    return out


def _too_large(max_bytes: int) -> ResponseTooLarge:
    return ResponseTooLarge(f"response larger than {max_bytes} bytes")


def _read_body(resp, deadline: float, max_bytes: int | None) -> bytes:
    # ``read1`` returns after a single socket read: the deadline is checked between reads, so a
    # body dripped byte by byte cannot outlive ``timeout`` (``read(n)`` would wait for n bytes)
    read = getattr(resp, "read1", None) or resp.read
    chunks: list[bytes] = []
    total = 0
    while True:
        if time.monotonic() > deadline:
            raise TransportTimeout("timeout reading the body")
        chunk = read(_CHUNK)
        if not chunk:
            break
        total += len(chunk)
        if max_bytes is not None and total > max_bytes:
            raise _too_large(max_bytes)
        chunks.append(chunk)
    if time.monotonic() > deadline:
        raise TransportTimeout("timeout reading the body")
    return b"".join(chunks)


def _inflate(body: bytes, wbits: int, max_bytes: int | None) -> bytes:
    """Decompresses every member of *body*, never producing more than *max_bytes*."""
    out = bytearray()
    data = body
    while data:
        d = zlib.decompressobj(wbits)
        room = 0 if max_bytes is None else max_bytes - len(out) + 1
        out += d.decompress(data, room) if max_bytes is not None else d.decompress(data)
        if max_bytes is not None and (len(out) > max_bytes or d.unconsumed_tail):
            raise _too_large(max_bytes)
        out += d.flush()
        if max_bytes is not None and len(out) > max_bytes:
            raise _too_large(max_bytes)
        if not d.eof:
            raise zlib.error("truncated stream")
        data = d.unused_data
        if wbits != 16 + zlib.MAX_WBITS or not data.strip(b"\0"):
            break  # only gzip has several members; zero padding after the last one is ignored
    return bytes(out)


def _decode(body: bytes, encoding: str, max_bytes: int | None = None) -> bytes:
    enc = encoding.strip().lower()
    if not body or enc in ("", "identity"):
        return body
    try:
        if enc in ("gzip", "x-gzip"):
            return _inflate(body, 16 + zlib.MAX_WBITS, max_bytes)
        if enc == "deflate":
            try:
                return _inflate(body, zlib.MAX_WBITS, max_bytes)
            except zlib.error:
                return _inflate(body, -zlib.MAX_WBITS, max_bytes)
    except (OSError, EOFError, zlib.error) as err:
        raise TransportError(f"unreadable {enc} body: {err}") from err
    return body


# --------------------------------------------------------------------------------------------
# Per-host limit
# --------------------------------------------------------------------------------------------


class HostLimiter:
    """One ``BoundedSemaphore(limit)`` per host, created on demand."""

    def __init__(self, limit: int = MAX_PER_HOST) -> None:
        if limit < 1:
            raise ValueError("limit >= 1")
        self.limit = limit
        self._lock = threading.Lock()
        self._sems: dict[str, threading.BoundedSemaphore] = {}

    def _semaphore(self, host: str) -> threading.BoundedSemaphore:
        with self._lock:
            sem = self._sems.get(host)
            if sem is None:
                sem = self._sems[host] = threading.BoundedSemaphore(self.limit)
            return sem

    @contextlib.contextmanager
    def slot(self, host: str) -> Iterator[None]:
        sem = self._semaphore(host)
        sem.acquire()
        try:
            yield
        finally:
            sem.release()


_SHARED_LIMITER = HostLimiter(MAX_PER_HOST)
"""Process semaphores: every ``Client`` without its own ``limiter`` shares the per-host limit."""


# --------------------------------------------------------------------------------------------
# Client
# --------------------------------------------------------------------------------------------


def _host(url: str) -> str:
    return (urlsplit(url).hostname or "").lower()


def is_youtube_cookie_host(url: str) -> bool:
    return _host(url) in YOUTUBE_COOKIE_HOSTS


def _check_url(url: str) -> None:
    try:
        parts = urlsplit(url)
        host = parts.hostname
    except ValueError as err:
        raise HttpError(f"invalid URL: {url!r} ({err})", url=url) from err
    if parts.scheme.lower() not in ("http", "https") or not host:
        raise HttpError(f"URL not allowed (only http/https with a host): {url!r}", url=url)


def _with_params(url: str, params: Mapping[str, str] | None) -> str:
    if not params:
        return url
    split = urlsplit(url)
    extra = urlencode([(str(k), str(v)) for k, v in params.items()])
    query = f"{split.query}&{extra}" if split.query else extra
    return urlunsplit((split.scheme, split.netloc, split.path, query, split.fragment))


def _header(headers: Mapping[str, str], name: str) -> str | None:
    """Case-insensitive header lookup (fake transports may not normalize)."""
    value = headers.get(name)
    if value is not None:
        return value
    lname = name.lower()
    for k, v in headers.items():
        if k.lower() == lname:
            return v
    return None


def _retry_after(resp: HttpResponse, now: float) -> float | None:
    raw = _header(resp.headers, "retry-after")
    if not raw:
        return None
    raw = raw.strip()
    if raw.isdigit():
        return float(raw)
    try:
        when = email.utils.parsedate_to_datetime(raw)
    except (TypeError, ValueError):
        return None
    if when is None:
        return None
    return max(0.0, when.timestamp() - now)


class Client:
    """The plugin's ``HttpClient`` (see the module docstring)."""

    def __init__(
        self,
        *,
        settings: Settings | None = None,
        clock: Clock | None = None,
        transport: Transport | None = None,
        sleep: Callable[[float], None] | None = None,
        limiter: HostLimiter | None = None,
        attempts: int = ATTEMPTS,
        max_bytes: int = MAX_RESPONSE_BYTES,
        rng: Callable[[], float] | None = None,
    ) -> None:
        self._settings = settings  # reserved (e.g. language); changes nothing today
        self._clock = clock if clock is not None else SystemClock()
        self._transport: Transport = transport if transport is not None else UrllibTransport()
        self._sleep = sleep if sleep is not None else time.sleep
        self._limiter = limiter if limiter is not None else _SHARED_LIMITER
        self._attempts = max(1, attempts)
        self._max_bytes = max_bytes
        self._rng = rng if rng is not None else random.random

    # ---------------------------------------------------------------- HttpClient protocol

    def get(
        self,
        url: str,
        *,
        params: Mapping[str, str] | None = None,
        headers: Mapping[str, str] | None = None,
        timeout: float = DEFAULT_TIMEOUT_S,
        follow_redirects: bool = True,
    ) -> HttpResponse:
        return self._fetch(
            _with_params(url, params),
            headers=headers,
            timeout=timeout,
            follow_redirects=follow_redirects,
            max_bytes=self._max_bytes,
        )

    # ---------------------------------------------------------------- internals

    def _headers_for(self, url: str, extra: Mapping[str, str] | None) -> dict[str, str]:
        merged: dict[str, tuple[str, str]] = {k.lower(): (k, v) for k, v in DEFAULT_HEADERS.items()}
        for k, v in (extra or {}).items():
            merged[k.lower()] = (k, v)
        if is_youtube_cookie_host(url):
            name, cookie = merged.get("cookie", ("Cookie", ""))
            if "SOCS=" not in cookie:
                cookie = f"{cookie}; {CONSENT_COOKIE}" if cookie.strip() else CONSENT_COOKIE
            merged["cookie"] = (name, cookie)
        return dict(merged.values())

    def _fetch(
        self,
        url: str,
        *,
        headers: Mapping[str, str] | None,
        timeout: float,
        follow_redirects: bool,
        max_bytes: int,
    ) -> HttpResponse:
        _check_url(url)
        current = url
        extra = dict(headers or {})
        for hop in range(MAX_REDIRECTS + 1):
            req = TransportRequest(
                method="GET",
                url=current,
                headers=self._headers_for(current, extra),
                timeout=timeout,
                max_bytes=max_bytes,
            )
            resp = self._send(req)
            location = _header(resp.headers, "location")
            if not (follow_redirects and resp.status in REDIRECT_STATUSES and location):
                return resp
            if hop == MAX_REDIRECTS:
                break
            nxt = urljoin(current, location)
            _check_url(nxt)
            if _host(nxt) != _host(current):
                extra = {
                    k: v for k, v in extra.items() if k.lower() not in _SENSITIVE_ON_CROSS_HOST
                }
            current = nxt
        raise HttpError(f"too many redirects (> {MAX_REDIRECTS}) from {url}", url=url)

    def _send(self, req: TransportRequest) -> HttpResponse:
        host = _host(req.url)
        last_error: BaseException | None = None
        resp: HttpResponse | None = None
        for attempt in range(self._attempts):
            resp, last_error = None, None
            with self._limiter.slot(host):
                try:
                    resp = self._transport(req)
                except _NetworkPolicyBlocked as err:
                    raise HttpError(str(err), url=req.url, reason="blocked") from err
                except (ResponseTooLarge, AddressBlocked) as err:
                    reason = "blocked" if isinstance(err, AddressBlocked) else "too_large"
                    raise HttpError(f"{req.url}: {err}", url=req.url, reason=reason) from err
                except (TransportError, OSError) as err:
                    last_error = err
                except Exception as err:  # noqa: BLE001 - never a bare exception for the caller
                    raise HttpError(f"{req.url}: {type(err).__name__}: {err}", url=req.url) from err
            if resp is not None and resp.status not in RETRY_STATUSES:
                return resp
            if attempt + 1 < self._attempts:
                self._sleep(self._backoff(attempt, resp))
        if resp is not None:
            return resp  # 429/5xx exhausted: the caller decides
        assert last_error is not None
        kind = (
            "timeout"
            if isinstance(last_error, TransportTimeout | TimeoutError)
            else "network failure"
        )
        raise HttpError(
            f"{kind} on {req.url} after {self._attempts} attempts: {last_error}",
            url=req.url,
            attempts=self._attempts,
            reason=kind,
        ) from last_error

    def _backoff(self, attempt: int, resp: HttpResponse | None) -> float:
        if resp is not None:
            hinted = _retry_after(resp, float(self._clock.now()))
            if hinted is not None:
                return min(hinted, MAX_BACKOFF_S)
        base = min(BACKOFF_BASE_S * (2**attempt), MAX_BACKOFF_S)
        return base * (1.0 + 0.25 * self._rng())


def build(*, settings: Settings, clock: Clock | None = None) -> HttpClient:
    """Client over the ``urllib`` transport. No network and no thread here."""
    return Client(settings=settings, clock=clock)


__all__ = [
    "ATTEMPTS",
    "BACKOFF_BASE_S",
    "CONSENT_COOKIE",
    "DEFAULT_HEADERS",
    "KNOWN_HOSTS",
    "MAX_BACKOFF_S",
    "MAX_PER_HOST",
    "MAX_REDIRECTS",
    "USER_AGENT",
    "YOUTUBE_COOKIE_HOSTS",
    "AddressBlocked",
    "Client",
    "HostLimiter",
    "ResponseTooLarge",
    "Transport",
    "TransportError",
    "TransportRequest",
    "TransportTimeout",
    "UrllibTransport",
    "build",
    "check_host",
    "core_declares_fake_ip",
    "is_public_address",
    "is_youtube_cookie_host",
    "parse_fake_ip_ranges",
]
