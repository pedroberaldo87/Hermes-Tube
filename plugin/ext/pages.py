"""HTML pages the browser itself opens on the extension's server.

Only one today: the page the browser opens after the extension is removed
(``GET /ext/uninstalled``, registered with ``chrome.runtime.setUninstallURL``). It is built from the
handler's envelope (``{revoked, lang}``) by the mount when the request accepts ``text/html``.

Minimal on purpose: no script, no style sheet, no image, no link, nothing loaded from anywhere
(``Content-Security-Policy: default-src 'none'``, ``Referrer-Policy: no-referrer``: the address
carries the key). It names nothing about the browser, the device or the key. ``200`` when this
request disconnected the browser; ``404`` with the neutral page for anything else.
"""

from __future__ import annotations

import html
from collections.abc import Mapping
from typing import Any

from tube_pkg.ext._server import Response

NAME = "HermesTube"

_TEXTS: dict[str, dict[str, str]] = {
    "en": {
        "revoked": "HermesTube was removed from this browser and disconnected from Hermes.",
        "neutral": "HermesTube was removed from this browser.",
        "close": "You can close this tab.",
    },
    "pt-BR": {
        "revoked": "O HermesTube foi removido deste navegador e desconectado do Hermes.",
        "neutral": "O HermesTube foi removido deste navegador.",
        "close": "Você pode fechar esta aba.",
    },
}

_CSP = (
    "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none';"
    " base-uri 'none'; form-action 'none'"
)

_STYLE = (
    "body{margin:0;font:16px/1.5 system-ui,-apple-system,'Segoe UI',sans-serif;"
    "color:#1f2328;background:#fff;display:flex;min-height:100vh;align-items:center;"
    "justify-content:center}"
    "main{max-width:32rem;padding:2rem}h1{font-size:1.25rem;margin:0 0 .5rem}"
    "p{margin:.25rem 0}.muted{color:#59636e}"
    "@media (prefers-color-scheme:dark){body{color:#e6edf3;background:#0d1117}"
    ".muted{color:#9198a1}}"
)


def wants_html(accept: str | None) -> bool:
    """The request is a browser navigation (``Accept`` names ``text/html``)."""
    return "text/html" in (accept or "").lower()


def _page(lang: str, message: str, note: str) -> bytes:
    doc = (
        "<!doctype html>\n"
        f'<html lang="{html.escape(lang)}"><head><meta charset="utf-8">'
        '<meta name="viewport" content="width=device-width, initial-scale=1">'
        '<meta name="referrer" content="no-referrer">'
        f"<title>{NAME}</title><style>{_STYLE}</style></head>"
        f"<body><main><h1>{NAME}</h1><p>{html.escape(message)}</p>"
        f'<p class="muted">{html.escape(note)}</p></main></body></html>\n'
    )
    return doc.encode("utf-8")


def uninstalled_page(env: Mapping[str, Any]) -> Response:
    """The removal page from the ``uninstalled`` handler's envelope. Anything unexpected (an
    error envelope, a missing field) gets the neutral page: it never shows an error text."""
    data = env.get("data") if isinstance(env, Mapping) and env.get("ok") is True else None
    data = data if isinstance(data, Mapping) else {}
    asked = data.get("lang")
    lang = asked if isinstance(asked, str) and asked in _TEXTS else "en"
    revoked = data.get("revoked") is True
    texts = _TEXTS[lang]
    body = _page(lang, texts["revoked" if revoked else "neutral"], texts["close"])
    return Response(
        200 if revoked else 404,
        None,
        [
            ("Content-Security-Policy", _CSP),
            ("Referrer-Policy", "no-referrer"),
            ("X-Frame-Options", "DENY"),
        ],
        body=body,
        content_type="text/html; charset=utf-8",
    )


__all__ = ["NAME", "uninstalled_page", "wants_html"]
