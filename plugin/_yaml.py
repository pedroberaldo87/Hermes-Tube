"""Read configuration using the safe YAML 1.1 parser shipped with Hermes."""

from __future__ import annotations

from typing import Any


def safe_load(text: str) -> Any:
    """Read one document. Reject duplicate keys; return None for an empty document."""
    from ruamel.yaml import YAML

    # Each call owns its parser. The pure implementation also runs without a C extension.
    parser = YAML(typ="safe", pure=True)
    parser.version = (1, 1)
    parser.allow_duplicate_keys = False
    return parser.load(text)


__all__ = ["safe_load"]
