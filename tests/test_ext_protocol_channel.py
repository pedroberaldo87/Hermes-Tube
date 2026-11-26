"""The contract says what the code does about the bind and the sealed channel v2 (A-12, F-03).

``contract/ext-protocol.md`` and ``contract/api.yaml`` are the source of truth a reviewer or
another client reads. These guards tie them to the constants of the code: every header the
channel reads, the HKDF labels, the window, the session limits and the refusal text must appear in
the "Sealed channel v2" section; while the server has a wide bind (``LISTEN_ANY``) nothing may say
it never listens on ``0.0.0.0``; every authenticated route of the route table names the channel;
and the general description and the ``servers`` of the extension routes in ``api.yaml`` do not
promise loopback only or Bearer everywhere.
"""

from __future__ import annotations

import re
from pathlib import Path
from typing import Any

import yaml

from tube_pkg.core import secure_channel as sc
from tube_pkg.ext import _server
from tube_pkg.ext import channel as ch

ROOT = Path(__file__).resolve().parents[1]
PROTOCOL = ROOT / "contract" / "ext-protocol.md"
API = ROOT / "contract" / "api.yaml"


def _text() -> str:
    return PROTOCOL.read_text(encoding="utf-8")


def _flat(text: str) -> str:
    return " ".join(text.split())


def _section(title: str) -> str:
    text = _text()
    found = re.search(rf"^## [0-9.]* ?{re.escape(title)}\n(.*?)(?=^## )", text, re.M | re.S)
    assert found, f"ext-protocol.md has no section {title!r}"
    return _flat(found.group(1))


def _api() -> dict[str, Any]:
    return yaml.safe_load(API.read_text(encoding="utf-8"))


def test_every_channel_header_is_in_the_contract() -> None:
    names = {k: v for k, v in vars(ch).items() if k.endswith("_HEADER") and isinstance(v, str)}
    assert len(names) >= 5, names
    section = _section("Sealed channel v2")
    for constant, header in sorted(names.items()):
        assert f"`{header}`" in section, (constant, header)


def test_the_contract_never_denies_the_wide_bind() -> None:
    assert _server.LISTEN_ANY == "0.0.0.0"
    for path in (PROTOCOL, API):
        flat = _flat(path.read_text(encoding="utf-8")).replace("*", "")
        assert not re.search(r"never\s*`?0\.0\.0\.0", flat, re.I), path.name
    first = _section("Address and discovery")
    for needle in ("`ext_bind`", "`127.0.0.1`", "`0.0.0.0`", "`cryptography`", "point to point"):
        assert needle in first, needle


def test_the_channel_section_matches_the_code() -> None:
    section = _section("Sealed channel v2")
    needles = [
        sc.INFO_AUTH.decode(),
        sc.INFO_C2S.decode(),
        sc.INFO_S2C.decode(),
        sc.INFO_TOKEN.decode(),
        sc.SESSION_LABEL.decode(),
        sc.PROOF_LABEL,
        sc.RESPONSE_KIND,
        ch.REFUSED,
        f"`{ch.SEALED_HEADER}: {ch.SEALED_VALUE}`",
        f"MAX_SKIP = {sc.MAX_SKIP}",
        f"WINDOW = {sc.WINDOW}",
        f"{ch.SESSION_TTL_S} s",
        f"{ch.MAX_SESSIONS_PER_DEVICE} live sessions per device",
        f"{ch.MAX_SESSIONS} in total",
        "2^53 − 1",
        "`sealed_token`",
        "`channel: 2`",
        "loopback",
        "`application/octet-stream`",
    ]
    for needle in needles:
        assert needle in section, needle


def test_the_route_table_says_every_authenticated_route_is_sealed() -> None:
    table = re.search(r"^## 5\. Routes\n(.*?)(?=^## )", _text(), re.M | re.S)
    assert table
    rows = [ln for ln in table.group(1).splitlines() if ln.startswith("| `")]
    assert len(rows) > 20
    cells = [re.split(r"(?<!\\)\|", r) for r in rows]
    authed = [c for c in cells if " /ext/" in c[1] and "/ext/uninstalled" not in c[1]]
    assert len(authed) > 20
    for row in authed:
        auth = row[2].strip()
        assert auth == "Sealed (Bearer on loopback)", row
    assert "Bearer\n" not in table.group(1) and "| Bearer |" not in table.group(1)


def test_no_v1_proof_is_left_in_the_contract() -> None:
    for path in (PROTOCOL, API):
        assert "hermestube-server-v1" not in path.read_text(encoding="utf-8"), path.name


def test_api_yaml_describes_the_channel_and_the_servers() -> None:
    api = _api()
    description = _flat(api["info"]["description"])
    assert "everywhere except" not in description
    for needle in ("X-HTBox-Auth", "sealed channel v2", "loopback", "`0.0.0.0`"):
        assert needle in description, needle
    scheme = _flat(api["components"]["securitySchemes"]["deviceToken"]["description"])
    assert "loopback" in scheme and "sealed" in scheme
    urls = set()
    for path, item in api["paths"].items():
        if item.get("x-transport") != "ext":
            continue
        for server in item["servers"]:
            urls.add(server["url"])
            assert server["variables"]["host"]["default"] == "127.0.0.1", path
    assert urls == {"http://{host}:{port}"}, urls
    host_forbidden = _flat(api["x-error-codes"]["host_forbidden"]["description"])
    assert "served" in host_forbidden, host_forbidden
