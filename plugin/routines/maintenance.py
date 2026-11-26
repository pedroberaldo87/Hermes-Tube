"""Maintenance script (daily, 04:00, no AI).

Installed by ``RoutinesInstaller`` as a shim in ``<profile>/scripts/`` (fixed name in
``MAINTENANCE_SCRIPTS``) and run by the ``no_agent`` cron with a sanitized environment: only the
standard library on the path up to ``_header.bootstrap``. It runs ``core/maintenance.py`` on the
shim profile's database (``runner.run_maintenance``): ex-subscriptions past
``ex_retention_days`` become ignored; old finished jobs, expired searches, old history and stale
topic previews are deleted. Empty stdout = silence; exit ≠ 0 = alert.
"""

from __future__ import annotations

import runpy
import sys
from pathlib import Path


def main(argv: list[str] | None = None) -> int:
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 1:
        sys.stderr.write(f"usage: python {Path(__file__).name} <shim path>\n")
        return 2
    header = runpy.run_path(str(Path(__file__).resolve().with_name("_header.py")))
    resolved = header["bootstrap"](args[0])
    from tube_pkg.routines import runner

    return runner.run_maintenance(resolved, warn=header["check_env"](resolved))


if __name__ == "__main__":
    sys.exit(main())
