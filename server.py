#!/usr/bin/env python3
"""Relyk Chains: an offline dependency planner.

Runs with the Python 3 standard library only (3.8 or newer). No packages to
install and no internet needed. Data lives in one SQLite file.

    python3 server.py                 # http://127.0.0.1:8080
    python3 server.py --port 9000 --data /srv/planner-data
    python3 server.py --host 0.0.0.0  # let other machines on the network in
    python3 server.py --open          # also open it in the default browser

Environment variables PLANNER_HOST, PLANNER_PORT, PLANNER_DATA,
PLANNER_COALESCE_SECONDS and PLANNER_BACKUPS do the same (the Docker image
uses them). They and the planner.db file name keep the app's old name on
purpose, so existing installs and scripts carry on working.
"""
import argparse
import base64
import hashlib
import ipaddress
import json
import mimetypes
import os
import re
import socket
import sqlite3
import sys
import threading
import time
import uuid
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

VERSION = "1.0.0"
ROOT = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(ROOT, "static")
MAX_BODY = 25 * 1024 * 1024
LOCK = threading.Lock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS plans(
  id TEXT PRIMARY KEY, name TEXT NOT NULL, created REAL, updated REAL,
  updated_by TEXT, rev INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS versions(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  rev INTEGER, ts REAL, user TEXT, note TEXT, nchanges INTEGER DEFAULT 0,
  data TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS ix_versions_plan ON versions(plan_id, id);
CREATE TABLE IF NOT EXISTS changes(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  plan_id TEXT NOT NULL REFERENCES plans(id) ON DELETE CASCADE,
  rev INTEGER, ts REAL, user TEXT, item_id TEXT, item_type TEXT,
  item_name TEXT, field TEXT, old TEXT, new TEXT);
CREATE INDEX IF NOT EXISTS ix_changes_plan ON changes(plan_id, id);
CREATE INDEX IF NOT EXISTS ix_changes_item ON changes(plan_id, item_id, id);
"""

CFG = {"data": None, "coalesce": 120, "allowed": set(), "any_host": False, "backups": 14, "csp": None}
WRITE_METHODS = ("POST", "PUT", "PATCH", "DELETE")
# Plan keys that are only how one viewer looks at the plan; changing them alone is not an edit.
VIEW_KEYS = ("view", "relOpen", "msCollapsed", "extCollapsed", "relCollapsed", "tl", "sample")
BACKUP_RE = re.compile(r"^planner-\d{4}-\d{2}-\d{2}\.db$")


def db():
    con = sqlite3.connect(os.path.join(CFG["data"], "planner.db"), timeout=30)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys=ON")
    return con


def init_db():
    os.makedirs(CFG["data"], exist_ok=True)
    with db() as con:
        con.execute("PRAGMA journal_mode=WAL")
        con.executescript(SCHEMA)
        # When a version row was first made, so autosave merging can't slide forever.
        if "created" not in [c[1] for c in con.execute("PRAGMA table_info(versions)")]:
            con.execute("ALTER TABLE versions ADD COLUMN created REAL")


# ------------------------------------------------------------------- backups

def backup_now(today=None):
    """Copy planner.db to backups/planner-YYYY-MM-DD.db unless today's exists, then keep the newest N."""
    keep = CFG["backups"]
    if keep <= 0:
        return None
    folder = os.path.join(CFG["data"], "backups")
    os.makedirs(folder, exist_ok=True)
    path = os.path.join(folder, "planner-%s.db" % (today or time.strftime("%Y-%m-%d")))
    if not os.path.exists(path):
        tmp = path + ".part"
        src, dst = db(), sqlite3.connect(tmp)
        try:
            src.backup(dst)
        finally:
            dst.close()
            src.close()
        os.replace(tmp, path)
    # The date in the name sorts lexically, so the newest come first.
    names = sorted((n for n in os.listdir(folder) if BACKUP_RE.match(n)), reverse=True)
    for n in names[keep:]:
        os.remove(os.path.join(folder, n))
    return path


def backup_safely():
    try:
        backup_now()
    except Exception as e:  # a failed backup must never stop the server
        sys.stderr.write("backup failed: %r\n" % e)


def backup_loop():
    while True:
        time.sleep(3600)
        backup_safely()


# ---------------------------------------------------------------- validation

def _scalar(v):
    return v is None or (isinstance(v, (str, int, float)) and not isinstance(v, bool))


def check_plan(d):
    """Raise ValueError unless d has the shape diff() and storage rely on."""
    if not isinstance(d, dict):
        raise ValueError("Plan data must be an object")
    if not isinstance(d.get("title", ""), (str, type(None))):
        raise ValueError("Plan title must be text")
    for key in ("items", "releases"):
        if key in d and not isinstance(d[key], list):
            raise ValueError("Plan %s must be a list" % key)
    for i in d.get("items", []):
        if not isinstance(i, dict):
            raise ValueError("Each item must be an object")
        for f in ("id", "type", "parent", "rel", "status"):
            if not _scalar(i.get(f)):
                raise ValueError("Item %s must be text" % f)
        deps = i.get("deps", [])
        if not isinstance(deps, list):
            raise ValueError("Item links must be a list")
        for dep in deps:
            if not isinstance(dep, dict) or not _scalar(dep.get("id")):
                raise ValueError("Each link must be an object with an id")
            lag = dep.get("lag")
            if lag is not None and (isinstance(lag, bool) or not isinstance(lag, (int, float))):
                raise ValueError("Link lag must be a number")
    for r in d.get("releases", []):
        if not isinstance(r, dict) or not _scalar(r.get("id")):
            raise ValueError("Each release must be an object with an id")
    return d


def _text(v, what):
    if v is not None and not isinstance(v, str):
        raise ValueError("%s must be text" % what)
    return v


# ---------------------------------------------------------------- change log

ITEM_FIELDS = [
    ("name", "Name"), ("key", "Ticket key"), ("url", "Link override"), ("parent", "Parent"),
    ("owner", "Owner"), ("team", "Team"), ("status", "Status"),
    ("startBy", "Start by"), ("due", "Due"), ("startedOn", "Started"),
    ("doneOn", "Done"), ("blocker", "External blocker"), ("rel", "Release"),
    ("earliest", "Pinned step"), ("gate", "Pinned gate"), ("target", "Target"), ("ref", "Their ticket"),
    ("color", "Color"), ("notes", "Notes"),
]
REL_FIELDS = [("name", "Name"), ("target", "Target"), ("status", "Status"),
              ("due", "Due"), ("gate", "Pinned gate"), ("notes", "Notes")]
STATUS = {"todo": "Not started", "doing": "In progress", "done": "Done", "blocked": "Blocked",
          "pending": "Not delivered", "committed": "Committed", "atrisk": "At risk", "delivered": "Delivered",
          "planned": "Planned", "active": "In progress", "released": "Released"}
KIND = {"obj": "objective", "feat": "feature", "task": "task",
        "ms": "milestone", "ext": "external"}


def _s(v):
    if v is None:
        return ""
    if isinstance(v, (dict, list)):
        return json.dumps(v, sort_keys=True)
    return str(v)


def _clip(v, n=600):
    v = _s(v)
    return v if len(v) <= n else v[: n - 1] + "…"


def diff(old, new):
    """Return a list of (item_id, item_type, item_name, field, old, new)."""
    old = old or {}
    out = []
    oi = {i["id"]: i for i in old.get("items", []) if isinstance(i, dict) and "id" in i}
    ni = {i["id"]: i for i in new.get("items", []) if isinstance(i, dict) and "id" in i}
    names = {k: v.get("name", "") for k, v in oi.items()}
    names.update({k: v.get("name", "") for k, v in ni.items()})
    rels = {r.get("id"): r.get("name", "") for r in old.get("releases", []) + new.get("releases", []) if isinstance(r, dict)}

    def show(field, v):
        if field == "status":
            return STATUS.get(v, _s(v))
        if field == "parent":
            return names.get(v, "") if v else ""
        if field == "rel":
            return "None" if v == "-" else rels.get(v, "") if v else ""
        return _s(v)

    def dep_txt(d):
        lag = d.get("lag") or 0
        lag_s = (("+" if lag > 0 else "-") + str(abs(lag))) if lag else ""
        return "%s %s%s%s" % (names.get(d.get("id"), "?"), d.get("type", "FS"), lag_s,
                             " blocked" if d.get("st") == "blocked" else "")

    if _s(old.get("title")) != _s(new.get("title")) and old:
        out.append(("plan", "plan", new.get("title", ""), "Plan name", old.get("title", ""), new.get("title", "")))
    # Map layout settings (planner issue #53): each step's own width, the task box width and what task boxes show.
    ttl = new.get("title", "")
    ow, nw = old.get("stepW"), new.get("stepW")
    ow, nw = (ow if isinstance(ow, dict) else {}), (nw if isinstance(nw, dict) else {})
    px = lambda v: "%spx" % v if v else "default"
    for k in sorted(set(ow) | set(nw), key=lambda k: (len(str(k)), str(k))):
        if _s(ow.get(k)) != _s(nw.get(k)):
            out.append(("plan", "plan", ttl, "Step %s width" % k, px(ow.get(k)), px(nw.get(k))))
    if _s(old.get("taskW")) != _s(new.get("taskW")):
        tw = lambda v: "%spx" % v if v else "Fill the step"
        out.append(("plan", "plan", ttl, "Task box width", tw(old.get("taskW")), tw(new.get("taskW"))))
    if (old.get("taskLabel") == "key") != (new.get("taskLabel") == "key"):
        tl = lambda v: "Ticket key only" if v == "key" else "ID and name"
        out.append(("plan", "plan", ttl, "Task box shows", tl(old.get("taskLabel")), tl(new.get("taskLabel"))))
    # Plan settings that change what every reader sees: where ticket links point, how ids show, the as-of date.
    if _s(old.get("ticketUrl")) != _s(new.get("ticketUrl")):
        out.append(("plan", "plan", ttl, "Ticket link address", _s(old.get("ticketUrl")), _s(new.get("ticketUrl"))))
    if (old.get("itemIds") == "key") != (new.get("itemIds") == "key"):
        ids = lambda v: "Ticket keys" if v == "key" else "Outline numbers"
        out.append(("plan", "plan", ttl, "Item IDs", ids(old.get("itemIds")), ids(new.get("itemIds"))))
    oc, nc = old.get("cal"), new.get("cal")
    oa = _s((oc if isinstance(oc, dict) else {}).get("asof"))
    na = _s((nc if isinstance(nc, dict) else {}).get("asof"))
    if oa != na:
        out.append(("plan", "plan", ttl, "As-of date", oa, na))
    # Priority order (planner issue #73): at most one line per save. One task moved, ranked or taken off the list
    # shows on that task ("Priority 3 → 2"); anything more is one plan line with the old and new order.
    pc = _prio_change(_prio(old, oi, ni), _prio(new, ni, ni), ni, ttl)
    if pc:
        out.append(pc)

    for iid, it in ni.items():
        kind = KIND.get(it.get("type"), it.get("type", ""))
        if iid not in oi:
            out.append((iid, kind, it.get("name", ""), "Created", "", it.get("name", "")))
            continue
        was = oi[iid]
        for f, label in ITEM_FIELDS:
            a, b = was.get(f), it.get(f)
            if _s(a) != _s(b) and not (a in (None, "") and b in (None, "")):
                out.append((iid, kind, it.get("name", ""), label, show(f, a), show(f, b)))
        od = {d.get("id"): d for d in was.get("deps", []) if isinstance(d, dict)}
        nd = {d.get("id"): d for d in it.get("deps", []) if isinstance(d, dict)}
        for did, d in nd.items():
            if did not in od:
                out.append((iid, kind, it.get("name", ""), "Link added", "", dep_txt(d)))
            elif json.dumps(od[did], sort_keys=True) != json.dumps(d, sort_keys=True):
                # Only the line's hand nudge on the map changed (planner issue #36): say so, not "Link changed".
                if _no_nudge(od[did]) == _no_nudge(d):
                    out.append((iid, kind, it.get("name", ""), "Line position", dep_txt(d) + _pos(od[did]), dep_txt(d) + _pos(d)))
                else:
                    out.append((iid, kind, it.get("name", ""), "Link changed", dep_txt(od[did]) + _note(od[did]), dep_txt(d) + _note(d)))
        for did, d in od.items():
            if did not in nd:
                out.append((iid, kind, it.get("name", ""), "Link removed", dep_txt(d), ""))
    for iid, it in oi.items():
        if iid not in ni:
            out.append((iid, KIND.get(it.get("type"), ""), it.get("name", ""), "Deleted", it.get("name", ""), ""))

    orl = {r.get("id"): r for r in old.get("releases", []) if isinstance(r, dict)}
    nrl = {r.get("id"): r for r in new.get("releases", []) if isinstance(r, dict)}
    for rid, r in nrl.items():
        if rid not in orl:
            out.append((rid, "release", r.get("name", ""), "Created", "", r.get("name", "")))
            continue
        for f, label in REL_FIELDS:
            if _s(orl[rid].get(f)) != _s(r.get(f)):
                out.append((rid, "release", r.get("name", ""), label, _s(orl[rid].get(f)), _s(r.get(f))))
    for rid, r in orl.items():
        if rid not in nrl:
            out.append((rid, "release", r.get("name", ""), "Deleted", r.get("name", ""), ""))
    return out


def _prio(d, items, keep):
    """A plan's priority list: task ids in rank order, each once, leaving out tasks not in `keep` (deleted ones)."""
    v = d.get("prio")
    out, seen = [], set()
    for i in v if isinstance(v, list) else []:
        if isinstance(i, str) and i not in seen and i in keep and items.get(i, {}).get("type") == "task":
            seen.add(i)
            out.append(i)
    return out


def _prio_change(a, b, items, ttl):
    """The change-log row for priority list a becoming b, or None when it's the same."""
    if a == b:
        return None
    n = min(len(a), len(b))
    lo = 0
    while lo < n and a[lo] == b[lo]:
        lo += 1
    hi = 0
    while hi < n - lo and a[-1 - hi] == b[-1 - hi]:
        hi += 1
    # A task whose move alone explains the change (two neighbours swapping give two: the larger move, then the one
    # that went up, wins). Ranks are 1-based; a task off the list counts as after the end.
    cands = [t for t in dict.fromkeys(a[lo:len(a) - hi] + b[lo:len(b) - hi])
             if [x for x in a if x != t] == [x for x in b if x != t]]
    pos = lambda l, t: l.index(t) if t in l else len(l)
    if cands:
        t = max(cands, key=lambda t: (abs(pos(a, t) - pos(b, t)), pos(a, t) > pos(b, t)))
        rank = lambda l: str(l.index(t) + 1) if t in l else "Not prioritized"
        return (t, KIND["task"], items[t].get("name", ""), "Priority", rank(a), rank(b))
    lbl = lambda t: str(items[t].get("key") or "").strip() or items[t].get("name", "")
    top = lambda l: ", ".join("%d %s" % (i + 1, lbl(t)) for i, t in enumerate(l)) or "None"
    return ("plan", "plan", ttl, "Priority order", top(a), top(b))


def _note(d):
    return " (%s)" % d["note"] if d.get("note") else ""


def _no_nudge(d):
    return {k: v for k, v in d.items() if k != "nudge"}


def _pos(d):
    return ", adjusted" if d.get("nudge") else ", automatic"


# ------------------------------------------------------------------- storage

def plan_row(r, with_data=False):
    p = {"id": r["id"], "name": r["name"], "created": r["created"], "updated": r["updated"],
         "updated_by": r["updated_by"], "rev": r["rev"], "archived": bool(r["archived"])}
    if with_data:
        p["data"] = json.loads(r["data"])
    return p


def create_plan(con, name, data, user):
    pid = uuid.uuid4().hex[:12]
    now = time.time()
    data = data if isinstance(data, dict) else {}
    data["title"] = (name or data.get("title") or "Untitled plan")[:200]
    blob = json.dumps(data, separators=(",", ":"))
    con.execute("INSERT INTO plans(id,name,created,updated,updated_by,rev,archived,data) VALUES(?,?,?,?,?,1,0,?)",
                (pid, data["title"], now, now, user, blob))
    con.execute("INSERT INTO versions(plan_id,rev,ts,user,note,nchanges,data,created) VALUES(?,?,?,?,?,?,?,?)",
                (pid, 1, now, user, "Created", 0, blob, now))
    con.execute("INSERT INTO changes(plan_id,rev,ts,user,item_id,item_type,item_name,field,old,new) VALUES(?,?,?,?,?,?,?,?,?,?)",
                (pid, 1, now, user, "plan", "plan", data["title"], "Plan created", "", data["title"]))
    return pid


def save_plan(con, pid, data, user, note=None, force_version=False):
    r = con.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone()
    old = json.loads(r["data"])
    rev = r["rev"] + 1
    now = time.time()
    changes = diff(old, data)
    blob = json.dumps(data, separators=(",", ":"))
    name = (data.get("title") or r["name"] or "Untitled plan")[:200]
    con.execute("UPDATE plans SET name=?,updated=?,updated_by=?,rev=?,data=? WHERE id=?",
                (name, now, user, rev, blob, pid))
    con.executemany(
        "INSERT INTO changes(plan_id,rev,ts,user,item_id,item_type,item_name,field,old,new) VALUES(?,?,?,?,?,?,?,?,?,?)",
        [(pid, rev, now, user, c[0], c[1], _clip(c[2], 200), c[3], _clip(c[4]), _clip(c[5])) for c in changes])
    last = con.execute("SELECT * FROM versions WHERE plan_id=? ORDER BY id DESC LIMIT 1", (pid,)).fetchone()
    # The window runs from when the merged version was created (rows from before the column fall back to ts),
    # so a long session still leaves a restore point every `coalesce` seconds.
    if (not force_version and not note and last is not None and not last["note"]
            and last["user"] == user and now - (last["created"] or last["ts"]) < CFG["coalesce"]):
        con.execute("UPDATE versions SET rev=?,ts=?,nchanges=nchanges+?,data=?,created=COALESCE(created,ts) WHERE id=?",
                    (rev, now, len(changes), blob, last["id"]))
    else:
        con.execute("INSERT INTO versions(plan_id,rev,ts,user,note,nchanges,data,created) VALUES(?,?,?,?,?,?,?,?)",
                    (pid, rev, now, user, note, len(changes), blob, now))
    return rev, now, len(changes)


# -------------------------------------------------------------------- server

def inline_script_csp():
    """CSP for the page; hashes index.html's inline scripts (the theme-before-paint one) so they still run."""
    try:
        with open(os.path.join(STATIC, "index.html"), encoding="utf-8", newline="") as fh:
            html = fh.read()
    except OSError:
        html = ""
    hashes = ["'sha256-%s'" % base64.b64encode(hashlib.sha256(m.encode("utf-8")).digest()).decode("ascii")
              for m in re.findall(r"<script(?![^>]*\bsrc=)[^>]*>(.*?)</script>", html, re.S | re.I)]
    # Inline style attributes are used throughout the page, so styles stay 'unsafe-inline'.
    return ("default-src 'self'; script-src 'self' %s; style-src 'self' 'unsafe-inline'; "
            "img-src 'self' data: blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; "
            "form-action 'none'; frame-ancestors 'none'" % " ".join(hashes)).replace("  ", " ")


def _ip_literal(name):
    try:
        ipaddress.ip_address(name)
        return True
    except ValueError:
        return False


def _name_ok(name):
    """A host name this server answers to. DNS rebinding needs a DNS name, so IP literals are always fine."""
    return bool(name) and (name == "localhost" or _ip_literal(name) or name in CFG["allowed"])


def _view_strip(d):
    out = {k: v for k, v in d.items() if k not in VIEW_KEYS}
    if isinstance(out.get("items"), list):
        out["items"] = [{k: v for k, v in i.items() if k != "collapsed"} if isinstance(i, dict) else i for i in out["items"]]
    return out


def _view_merge(stored, new):
    """The stored plan with only the view state taken from new."""
    for k in VIEW_KEYS:
        if k in new:
            stored[k] = new[k]
        else:
            stored.pop(k, None)
    col = {i.get("id"): i["collapsed"] for i in new.get("items", []) if "collapsed" in i}
    for i in stored.get("items", []):
        if isinstance(i, dict):
            if i.get("id") in col:
                i["collapsed"] = col[i.get("id")]
            else:
                i.pop("collapsed", None)
    return stored


def _rev(v):
    if isinstance(v, bool) or not isinstance(v, int):
        raise ValueError("base_rev must be a whole number")
    return v


class Api(BaseHTTPRequestHandler):
    server_version = "Relyk-Chains/" + VERSION
    protocol_version = "HTTP/1.1"
    # A stalled client must not hold a worker thread (or, before this, the lock) forever.
    timeout = 30

    def log_message(self, fmt, *args):
        if os.environ.get("PLANNER_QUIET"):
            return
        sys.stderr.write("%s %s\n" % (time.strftime("%H:%M:%S"), fmt % args))

    # helpers
    def user(self):
        u = unquote(self.headers.get("X-User", "") or "").strip()
        return (u or "unknown")[:80]

    def send_bytes(self, code, data, ctype, cache="no-store"):
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Cache-Control", cache)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("Content-Security-Policy", CFG["csp"] or inline_script_csp())
        if self.close_connection:
            self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def send_json(self, obj, code=200):
        self.send_bytes(code, json.dumps(obj).encode("utf-8"), "application/json; charset=utf-8")

    def fail(self, code, msg, close=False, **extra):
        # close: the request body (if any) was not read, so the connection can't be reused.
        if close:
            self.close_connection = True
        self.send_json(dict(error=msg, **extra), code)

    def read_body(self):
        try:
            n = int(self.headers.get("Content-Length") or 0)
        except ValueError:
            raise ValueError("Bad Content-Length")
        if n < 0:
            raise ValueError("Bad Content-Length")
        if n > MAX_BODY:
            raise ValueError("Request is too large")
        raw = self.rfile.read(n) if n else b""
        b = json.loads(raw.decode("utf-8") or "{}")
        if not isinstance(b, dict):
            raise ValueError("Body must be a JSON object")
        return b

    def serve_static(self, path):
        rel = path.lstrip("/") or "index.html"
        full = os.path.realpath(os.path.join(STATIC, rel))
        if not full.startswith(os.path.realpath(STATIC) + os.sep) or not os.path.isfile(full):
            full = os.path.join(STATIC, "index.html") if "." not in os.path.basename(rel) else None
        if not full or not os.path.isfile(full):
            return self.fail(404, "Not found")
        with open(full, "rb") as fh:
            data = fh.read()
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        if ctype.startswith("text/") or ctype in ("application/javascript", "application/json"):
            ctype += "; charset=utf-8"
        self.send_bytes(200, data, ctype, "no-cache")

    def blocked(self, method):
        """Return (code, message) when the request must be refused before anything is read."""
        host = self.headers.get("Host")
        # A Host we don't answer to is a DNS-rebinding page reaching us under its own name.
        try:
            if host is not None and not CFG["any_host"] and not _name_ok(urlparse("//" + host.strip()).hostname):
                return 403, "Host not allowed"
            if method in WRITE_METHODS:
                origin = self.headers.get("Origin")
                if origin is not None:
                    o = urlparse(origin.strip())
                    same = host is not None and o.netloc.lower() == host.strip().lower()
                    if origin.strip() == "null" or not (same or _name_ok(o.hostname)):
                        return 403, "Cross-site request refused"
        except ValueError:  # urlparse refuses malformed bracketed hosts
            return 403, "Host not allowed"
        if method in WRITE_METHODS:
            if self.headers.get_content_type() != "application/json":
                return 415, "Send Content-Type: application/json"
        return None

    # routing
    def handle_any(self, method):
        url = urlparse(self.path)
        q = {k: v[-1] for k, v in parse_qs(url.query).items()}
        parts = [p for p in url.path.split("/") if p]
        stop = self.blocked(method)
        if stop:
            return self.fail(*stop, close=True)
        if not parts or parts[0] != "api":
            if method != "GET":
                return self.fail(405, "Method not allowed", close=True)
            return self.serve_static(url.path)
        # Read the body before taking the lock, and answer after releasing it, so one slow
        # client can't stall everyone.
        try:
            b = self.read_body() if method in WRITE_METHODS else {}
        except json.JSONDecodeError:
            return self.fail(400, "Body is not valid JSON", close=True)
        except RecursionError:
            return self.fail(400, "Body is nested too deeply", close=True)
        except (ValueError, UnicodeDecodeError) as e:
            return self.fail(400, str(e), close=True)
        try:
            with LOCK:
                con = db()
                try:
                    with con:
                        res = self.route(method, parts[1:], q, b, con)
                finally:
                    con.close()
        except ValueError as e:
            res = {"error": str(e)}, 400
        except Exception as e:  # keep the server up; details go to the log, not the client
            self.log_message("error: %r", e)
            res = {"error": "Server error"}, 500
        self.send_json(res[0], res[1])

    def route(self, method, p, q, b, con):
        """Return (body, status). Runs inside the transaction; the caller sends after commit."""
        user = self.user()
        err = lambda code, msg, **extra: (dict(error=msg, **extra), code)
        if p == ["health"]:
            return {"ok": True, "version": VERSION}, 200
        if p == ["plans"] and method == "GET":
            arch = q.get("archived") == "1"
            rows = con.execute("SELECT * FROM plans WHERE archived=? ORDER BY updated DESC", (1 if arch else 0,)).fetchall()
            return [plan_row(r) for r in rows], 200
        if p == ["plans"] and method == "POST":
            data = b.get("data")
            if data is not None:
                check_plan(data)
            name = _text(b.get("name"), "Plan name")
            if b.get("copy_from"):
                src = con.execute("SELECT data,name FROM plans WHERE id=?", (_text(b["copy_from"], "copy_from"),)).fetchone()
                if not src:
                    return err(404, "Plan to copy not found")
                data = json.loads(src["data"])
                data.pop("sample", None)
                if not name:
                    name = "Copy of " + src["name"]
            pid = create_plan(con, name, data, user)
            return plan_row(con.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone(), True), 201
        if p == ["export"]:
            rows = con.execute("SELECT * FROM plans ORDER BY name").fetchall()
            return {"exported": time.time(), "version": VERSION, "plans": [plan_row(r, True) for r in rows]}, 200
        if len(p) >= 2 and p[0] == "plans":
            pid = p[1]
            r = con.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone()
            if not r:
                return err(404, "Plan not found")
            rest = p[2:]
            if not rest:
                if method == "GET":
                    return plan_row(r, True), 200
                if method == "PUT":
                    if not isinstance(b.get("data"), dict):
                        return err(400, "Missing plan data")
                    data = check_plan(b["data"])
                    note = _text(b.get("note"), "Note")
                    # Only view state (tab, collapsed rows, timeline) changed: keep it, but it is not an edit, so
                    # no new rev, no version and no conflict for whoever is really editing.
                    base = _rev(b["base_rev"]) if "base_rev" in b else r["rev"]
                    stored = json.loads(r["data"])
                    if not note and _view_strip(stored) == _view_strip(data):
                        blob = json.dumps(_view_merge(stored, data), separators=(",", ":"))
                        con.execute("UPDATE plans SET data=? WHERE id=?", (blob, pid))
                        # A stale client gets its own base_rev back, so its next real save still conflicts.
                        return {"rev": base, "updated": r["updated"], "unchanged": True}, 200
                    if base != r["rev"] and not b.get("force"):
                        return err(409, "conflict", rev=r["rev"], updated=r["updated"], updated_by=r["updated_by"])
                    rev, ts, n = save_plan(con, pid, data, user, note)
                    return {"rev": rev, "updated": ts, "changes": n}, 200
                if method == "PATCH":
                    if "archived" in b:
                        con.execute("UPDATE plans SET archived=? WHERE id=?", (1 if b["archived"] else 0, pid))
                        con.execute("INSERT INTO changes(plan_id,rev,ts,user,item_id,item_type,item_name,field,old,new) VALUES(?,?,?,?,?,?,?,?,?,?)",
                                    (pid, r["rev"], time.time(), user, "plan", "plan", r["name"], "Archived" if b["archived"] else "Restored from archive", "", ""))
                    if b.get("name"):
                        data = json.loads(r["data"])
                        data["title"] = str(b["name"])[:200]
                        save_plan(con, pid, data, user)
                    return plan_row(con.execute("SELECT * FROM plans WHERE id=?", (pid,)).fetchone()), 200
                if method == "DELETE":
                    if not r["archived"]:
                        return err(400, "Archive a plan before deleting it")
                    con.execute("DELETE FROM plans WHERE id=?", (pid,))
                    return {"deleted": pid}, 200
            if rest == ["versions"] and method == "GET":
                lim = max(1, min(int(q.get("limit", 200)), 2000))
                rows = con.execute("SELECT id,rev,ts,user,note,nchanges FROM versions WHERE plan_id=? ORDER BY id DESC LIMIT ?", (pid, lim)).fetchall()
                return [dict(x) for x in rows], 200
            if rest == ["versions"] and method == "POST":
                # Snapshotting the stored copy is only right if the client is looking at it.
                if "base_rev" in b and _rev(b["base_rev"]) != r["rev"]:
                    return err(409, "conflict", rev=r["rev"], updated=r["updated"], updated_by=r["updated_by"])
                note = (_text(b.get("note"), "Note") or "Saved version").strip()[:200] or "Saved version"
                rev, ts, n = save_plan(con, pid, json.loads(r["data"]), user, note=note, force_version=True)
                return {"rev": rev, "updated": ts}, 200
            if len(rest) == 2 and rest[0] == "versions" and method == "GET":
                v = con.execute("SELECT * FROM versions WHERE plan_id=? AND id=?", (pid, rest[1])).fetchone()
                if not v:
                    return err(404, "Version not found")
                d = dict(v)
                d.pop("created", None)
                d["data"] = json.loads(v["data"])
                return d, 200
            if rest == ["restore"] and method == "POST":
                v = con.execute("SELECT * FROM versions WHERE plan_id=? AND id=?", (pid, b.get("version_id"))).fetchone()
                if not v:
                    return err(404, "Version not found")
                note = "Restored version from %s" % time.strftime("%b %d %H:%M", time.localtime(v["ts"]))
                rev, ts, n = save_plan(con, pid, json.loads(v["data"]), user, note=note, force_version=True)
                return {"rev": rev, "updated": ts, "changes": n, "data": json.loads(v["data"])}, 200
            if rest == ["changes"] and method == "GET":
                lim = max(1, min(int(q.get("limit", 300)), 5000))
                sql = "SELECT * FROM changes WHERE plan_id=?"
                args = [pid]
                if q.get("item"):
                    sql += " AND item_id=?"
                    args.append(q["item"])
                if q.get("before"):
                    sql += " AND id<?"
                    args.append(int(q["before"]))
                sql += " ORDER BY id DESC LIMIT ?"
                args.append(lim)
                return [dict(x) for x in con.execute(sql, args).fetchall()], 200
        return err(404, "Unknown endpoint")

    def do_GET(self):
        self.handle_any("GET")

    def do_POST(self):
        self.handle_any("POST")

    def do_PUT(self):
        self.handle_any("PUT")

    def do_PATCH(self):
        self.handle_any("PATCH")

    def do_DELETE(self):
        self.handle_any("DELETE")


def main():
    ap = argparse.ArgumentParser(description="Relyk Chains: offline dependency planner")
    ap.add_argument("--host", default=os.environ.get("PLANNER_HOST", "127.0.0.1"),
                    help="Address to listen on. 127.0.0.1 keeps it to this machine; 0.0.0.0 opens it to the network.")
    ap.add_argument("--port", type=int, default=int(os.environ.get("PLANNER_PORT", "8080")))
    ap.add_argument("--data", default=os.environ.get("PLANNER_DATA", os.path.join(ROOT, "data")),
                    help="Folder for planner.db")
    ap.add_argument("--coalesce", type=int, default=int(os.environ.get("PLANNER_COALESCE_SECONDS", "120")),
                    help="Seconds within which one person's autosaves merge into one version")
    ap.add_argument("--backups", type=int, default=int(os.environ.get("PLANNER_BACKUPS", "14")),
                    help="Daily copies of planner.db to keep in <data>/backups (0 turns backups off)")
    ap.add_argument("--allowed-hosts", default=os.environ.get("PLANNER_ALLOWED_HOSTS", ""),
                    help="Comma list of extra host names the server answers to (e.g. behind a proxy); * allows any")
    ap.add_argument("--open", action="store_true", help="Open the app in the default browser once it is running")
    a = ap.parse_args()
    CFG["data"] = os.path.abspath(a.data)
    CFG["coalesce"] = a.coalesce
    extra = {h.strip().lower() for h in a.allowed_hosts.split(",") if h.strip()}
    CFG["any_host"] = "*" in extra
    CFG["allowed"] = (extra - {"*"}) | {socket.gethostname().lower(), socket.getfqdn().lower()}
    CFG["backups"] = a.backups
    CFG["csp"] = inline_script_csp()
    init_db()
    if a.backups > 0:
        backup_safely()
        threading.Thread(target=backup_loop, name="backups", daemon=True).start()
    # Pin these: on Windows the registry can map them to text/plain, and
    # browsers refuse a stylesheet served as text/plain.
    mimetypes.add_type("application/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    srv = ThreadingHTTPServer((a.host, a.port), Api)
    shown = "localhost" if a.host in ("127.0.0.1", "0.0.0.0") else a.host
    print("Relyk Chains %s running at http://%s:%d  (data: %s)" % (VERSION, shown, a.port, CFG["data"]), flush=True)
    print("Press Ctrl+C to stop.", flush=True)
    if a.open:
        import webbrowser
        webbrowser.open("http://%s:%d/" % (shown, a.port))
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        srv.server_close()


if __name__ == "__main__":
    main()
