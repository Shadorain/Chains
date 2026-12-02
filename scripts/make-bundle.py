#!/usr/bin/env python3
"""Write relyk-chains-<version>.zip: everything needed to run Relyk Chains
offline and nothing else (no tests, docs or dev files).

    python3 scripts/make-bundle.py            # zip lands in the repo folder
    python3 scripts/make-bundle.py -o /media/usb
"""
import argparse
import os
import re
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ["server.py", "start.sh", "start.bat"]
DIRS = ["static", "deploy"]
EXEC = {"start.sh", "server.py"}

README = """Relyk Chains {version}: offline dependency planner
=================================================

Needs only Python 3.8 or newer. No internet, no installs.

Start it
  Windows:      double-click start.bat
  macOS/Linux:  ./start.sh    (or: python3 server.py --open)

Your browser opens http://localhost:8080. Plans are saved in data/planner.db
next to server.py; copy that file to back them up. Options:
  --port 9000   --data FOLDER   --host 0.0.0.0 (let other machines in)

No Python at all? Open static/index.html in a browser. That works for one
person, but plans stay in that browser and there is no version history.

Run it in the background (starts by itself)
  Linux:    deploy/relyk-chains.service   (systemd; instructions inside)
  Windows:  deploy/install-windows-task.bat  (Task Scheduler, no admin)
  macOS:    deploy/com.relyk.chains.plist (launchd; instructions inside)
"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("-o", "--out", default=ROOT, help="Folder to write the zip to")
    a = ap.parse_args()
    with open(os.path.join(ROOT, "server.py"), encoding="utf-8") as f:
        version = re.search(r'^VERSION = "([^"]+)"', f.read(), re.M).group(1)
    name = "relyk-chains-" + version
    out = os.path.join(a.out, name + ".zip")
    paths = list(FILES)
    for d in DIRS:
        for base, _, files in os.walk(os.path.join(ROOT, d)):
            paths += sorted(os.path.relpath(os.path.join(base, f), ROOT) for f in files)
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        for p in paths:
            info = zipfile.ZipInfo.from_file(os.path.join(ROOT, p), name + "/" + p.replace(os.sep, "/"))
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = (0o755 if p in EXEC else 0o644) << 16
            with open(os.path.join(ROOT, p), "rb") as f:
                z.writestr(info, f.read())
        info = zipfile.ZipInfo(name + "/README.txt", info.date_time)
        info.compress_type = zipfile.ZIP_DEFLATED
        info.external_attr = 0o644 << 16
        z.writestr(info, README.format(version=version))
    print("Wrote %s (%d files)" % (out, len(paths) + 1))


if __name__ == "__main__":
    main()
