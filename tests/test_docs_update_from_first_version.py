"""The guides never send a person on the first public version to an Update it does not have.

That version's extension reports no version and shows no Update; its way is the button of the
Hermes notice, then Reload.
"""

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
GUIDES = ["docs/user/install.md", "README.md", "README.pt-BR.md", "plugin/README.md"]


@pytest.mark.parametrize("path", GUIDES)
def test_guide_names_the_way_from_the_first_version(path):
    text = (ROOT / path).read_text(encoding="utf-8")
    assert "**Update the extension**" in text, (
        f"{path}: the notice's button for an extension without Update is missing"
    )
    assert "0.1" in text


def test_install_guide_does_not_promise_update_in_every_extension():
    text = (ROOT / "docs/user/install.md").read_text(encoding="utf-8")
    assert "has no Update of its own" in text
    start = text.index("## Updating")
    updating = text[start : text.index("## Troubleshooting", start)]
    first_way = updating.index("**Coming from 0.1**")
    popup = updating.index("popup and its bar on YouTube show **Update**")
    assert first_way < popup, (
        "the way that works for every extension comes before the one only newer extensions have"
    )
