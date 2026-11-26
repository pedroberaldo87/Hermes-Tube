"""The extension's build stamp: one value that says which built files a browser runs.

``npm run build:ext`` builds the bundles, then ``extension/build-stamp.mjs`` hashes the built
folder (every file, sorted by path, ``<path>\\0<sha256 of the file>\\n``, with the stamp's place in
``background.js`` holding the placeholder ``tube-ext-build:`` + 64 zeros) and writes
``tube-ext-build:<sha256>`` over that placeholder. Only the service worker carries it: the pages,
which the browser loads fresh from the folder, never do.

The plugin reads the stamp of the copy it ships from ``plugin/extension/background.js``
(``extension_setup.bundled_build``), the way ``adapters/desktop_build.py`` reads the Desktop's.
"""

from __future__ import annotations

import hashlib
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

from tube_pkg.core import extension_setup

ROOT = Path(__file__).resolve().parents[1]
PREFIX = b"tube-ext-build:"
PLACEHOLDER = PREFIX + b"0" * 64
MARK = re.compile(rb"tube-ext-build:([0-9a-f]{64})")


def _node() -> str | None:
    node = shutil.which("node") or (
        "/opt/homebrew/bin/node" if Path("/opt/homebrew/bin/node").exists() else None
    )
    if node is None or not (ROOT / "node_modules" / "vite").exists():
        return None
    return node


def _build(out: Path) -> Path:
    """``npm run -s build:ext`` into *out* (the release build: no debug hooks)."""
    npm = shutil.which("npm") or "/opt/homebrew/bin/npm"
    env = {k: v for k, v in os.environ.items() if k != "TUBE_EXT_DEBUG"}
    env["EXT_DIST_DIR"] = str(out)
    env["PATH"] = f"{Path(npm).parent}{os.pathsep}{env.get('PATH', '')}"
    subprocess.run(
        [npm, "run", "-s", "build:ext"],
        cwd=str(ROOT),
        env=env,
        check=True,
        capture_output=True,
        timeout=300,
    )
    return out


def _files(folder: Path) -> list[str]:
    """Every regular file under *folder*, sorted.

    Finder litter (``.DS_Store``, AppleDouble ``._*``) is skipped, exactly as
    ``extension/build-stamp.mjs`` skips it: it is not part of the build."""
    return sorted(
        p.relative_to(folder).as_posix()
        for p in folder.rglob("*")
        if p.is_file() and p.name != ".DS_Store" and not p.name.startswith("._")
    )


def _stamp_of(folder: Path) -> str:
    """The stamp recomputed here, independently of the build script."""
    digest = hashlib.sha256()
    for rel in _files(folder):
        data = (folder / rel).read_bytes()
        if rel == "background.js":
            data = MARK.sub(PLACEHOLDER, data)
        digest.update(f"{rel}\0{hashlib.sha256(data).hexdigest()}\n".encode())
    return digest.hexdigest()


def _restamp(node: str, folder: Path) -> None:
    subprocess.run(
        [node, str(ROOT / "extension" / "build-stamp.mjs"), "--dir", str(folder)],
        cwd=str(ROOT),
        check=True,
        capture_output=True,
        timeout=60,
    )


def _marks(path: Path) -> set[str]:
    return {m.decode("ascii") for m in MARK.findall(path.read_bytes())}


@pytest.fixture(scope="module")
def builds(tmp_path_factory: pytest.TempPathFactory) -> tuple[Path, Path]:
    if _node() is None:
        pytest.skip("no node/vite to build the extension")
    first = _build(tmp_path_factory.mktemp("ext-build-a"))
    second = _build(tmp_path_factory.mktemp("ext-build-b"))
    return first, second


def test_two_builds_of_the_same_sources_carry_the_same_stamp(builds: tuple[Path, Path]) -> None:
    first, second = builds
    a = _marks(first / "background.js")
    b = _marks(second / "background.js")
    assert len(a) == 1 and a == b, (a, b)
    (stamp,) = a
    assert stamp.strip("0"), "the build left the placeholder"
    assert _files(first) == _files(second)


def test_the_stamp_is_the_hash_of_the_built_folder(builds: tuple[Path, Path]) -> None:
    first, _ = builds
    (stamp,) = _marks(first / "background.js")
    assert _stamp_of(first) == stamp


def test_only_the_service_worker_carries_the_stamp(builds: tuple[Path, Path]) -> None:
    first, _ = builds
    for rel in _files(first):
        if rel == "background.js":
            continue
        data = (first / rel).read_bytes()
        assert PREFIX not in data, f"{rel} carries a build stamp of its own"


def test_one_changed_byte_in_any_shipped_file_changes_the_stamp(
    builds: tuple[Path, Path], tmp_path: Path
) -> None:
    first, _ = builds
    (stamp,) = _marks(first / "background.js")
    for rel in _files(first):
        copy = tmp_path / rel.replace("/", "_")
        shutil.copytree(first, copy)
        target = copy / rel
        data = bytearray(target.read_bytes())
        # a byte outside the stamp itself (the stamp's place is the placeholder in the hash)
        at = len(data) - 1
        data[at] = data[at] ^ 0x01
        target.write_bytes(bytes(data))
        assert _stamp_of(copy) != stamp, f"changing {rel} kept the stamp"
        shutil.rmtree(copy)


def test_the_build_script_stamps_a_changed_folder_again(
    builds: tuple[Path, Path], tmp_path: Path
) -> None:
    first, _ = builds
    node = _node()
    assert node is not None
    (stamp,) = _marks(first / "background.js")
    copy = tmp_path / "changed"
    shutil.copytree(first, copy)
    html = copy / "popup" / "index.html"
    html.write_bytes(html.read_bytes() + b"\n")
    _restamp(node, copy)
    (again,) = _marks(copy / "background.js")
    assert again != stamp
    assert again == _stamp_of(copy)
    # the same folder stamped twice keeps its stamp
    _restamp(node, copy)
    assert _marks(copy / "background.js") == {again}


def test_finder_litter_never_enters_the_stamp(builds: tuple[Path, Path], tmp_path: Path) -> None:
    """Opening the folder in the Finder drops ``.DS_Store``/``._*`` in it.

    They are not part of the build: the script and this test skip them. Otherwise a folder that
    only gained litter would report a different stamp, and the shipped-copy test would fail for a
    file nobody built."""
    first, _ = builds
    node = _node()
    assert node is not None
    (stamp,) = _marks(first / "background.js")
    copy = tmp_path / "litter"
    shutil.copytree(first, copy)
    (copy / ".DS_Store").write_bytes(b"\x00\x00\x00\x01Bud1")
    (copy / "popup" / "._index.html").write_bytes(b"\x00\x05\x16\x07\x00\x02\x00\x00Mac OS X")
    _restamp(node, copy)
    assert _marks(copy / "background.js") == {stamp}
    assert _stamp_of(copy) == stamp


def test_the_plugin_reads_the_stamp_of_the_folder_it_ships(
    builds: tuple[Path, Path], tmp_path: Path
) -> None:
    first, _ = builds
    (stamp,) = _marks(first / "background.js")
    assert extension_setup.bundled_build(root=first) == stamp
    bundle = extension_setup.load_bundle(first)
    assert bundle is not None
    status = extension_setup.inspect(home=tmp_path / "home", bundle=bundle, platform="macos")
    assert status["bundled_version"] == bundle.version
    assert status["bundled_build"] == stamp


def test_the_copy_the_plugin_ships_is_stamped_with_the_hash_of_its_own_files() -> None:
    """``plugin/extension`` as committed: one mark, in the service worker only, never the
    placeholder, equal to the hash of the folder and to what the plugin answers. Without it the
    Desktop would quietly compare numbers only."""
    shipped = ROOT / "plugin" / "extension"
    marks = _marks(shipped / "background.js")
    assert len(marks) == 1, marks
    (stamp,) = marks
    assert stamp.strip("0"), "the shipped service worker still carries the placeholder"
    assert stamp == _stamp_of(shipped), "the shipped stamp is not the hash of the shipped files"
    assert extension_setup.bundled_build(root=shipped) == stamp
    for rel in _files(shipped):
        if rel != "background.js":
            assert PREFIX not in (shipped / rel).read_bytes(), rel


def test_no_stamp_is_read_from_an_unstamped_or_missing_build(tmp_path: Path) -> None:
    folder = tmp_path / "ext"
    folder.mkdir()
    (folder / "background.js").write_bytes(b"const b = '" + PLACEHOLDER + b"'\n")
    assert extension_setup.bundled_build(root=folder) is None
    (folder / "background.js").write_bytes(b"const b = 'nothing here'\n")
    st = (folder / "background.js").stat()
    os.utime(folder / "background.js", ns=(st.st_atime_ns, st.st_mtime_ns + 10**10))
    assert extension_setup.bundled_build(root=folder) is None
    assert extension_setup.bundled_build(root=tmp_path / "nowhere") is None
    (folder / "background.js").write_bytes(b"x('tube-ext-build:" + b"c" * 64 + b"')\n")
    os.utime(folder / "background.js", ns=(st.st_atime_ns, st.st_mtime_ns + 2 * 10**10))
    assert extension_setup.bundled_build(root=folder) == "c" * 64
