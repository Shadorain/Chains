"""Server API tests. Standard library only.

    python3 -m unittest discover -s tests -v

The API contract suite: plain HTTP against a running server, so it holds the Bun server to the API the page and
existing installs rely on. Python is only needed to run these tests, never to run Relyk Chains.

Each run starts the server (bun run server/main.ts, or PLANNER_SERVER_CMD) on a free port with a throwaway data folder, so it
never touches data/planner.db.
"""
import json
import os
import shlex
import shutil
import socket
import sqlite3
import subprocess
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def server_cmd():
    """The command that starts the server under test, run from the repo root: PLANNER_SERVER_CMD (for example a built
    binary such as dist/relyk-chains-linux-x64), or the server from source with bun ($BUN, else bun on PATH)."""
    cmd = os.environ.get("PLANNER_SERVER_CMD")
    return shlex.split(cmd) if cmd else [os.environ.get("BUN") or shutil.which("bun") or "bun", "run", "server/main.ts"]


def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def plan(name="Obj", status="todo"):
    return {
        "title": "Test plan",
        "releases": [],
        "items": [
            {"id": "o1", "type": "obj", "parent": None, "name": name, "deps": []},
            {"id": "f1", "type": "feat", "parent": "o1", "name": "Feature", "deps": []},
            {"id": "t1", "type": "task", "parent": "f1", "name": "Task", "status": status, "deps": []},
        ],
    }


def start_server(data, *args, env=None):
    """Start the server on a free port with its own data folder; return (process, port). env adds variables."""
    port = free_port()
    env = dict(os.environ, PLANNER_QUIET="1", **(env or {}))
    proc = subprocess.Popen(
        server_cmd() + ["--port", str(port), "--data", data] + list(args),
        env=env, cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    for _ in range(50):
        try:
            with urllib.request.urlopen("http://127.0.0.1:%d/api/health" % port, timeout=5):
                return proc, port
        except OSError:
            time.sleep(0.1)
    proc.kill()
    raise RuntimeError("server did not start: " + proc.stderr.read().decode())


def stop_server(proc):
    proc.terminate()
    proc.wait(5)
    proc.stderr.close()


def api(port, method, path, body=None):
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers={"Content-Type": "application/json", "X-User": "Tester"})
    with urllib.request.urlopen(req, timeout=5) as r:
        return json.loads(r.read())


def request(port, method, path, body=None, headers=None):
    """(status, JSON reply) with exactly the given headers besides Content-Type."""
    req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), method=method,
                                 data=json.dumps(body).encode() if body is not None else None,
                                 headers=dict({"Content-Type": "application/json"}, **(headers or {})))
    try:
        with urllib.request.urlopen(req, timeout=5) as r:
            return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e:
        with e:
            return e.code, json.loads(e.read())


class ServerTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="planner-test-")
        cls.proc, cls.port = start_server(cls.tmp)

    @classmethod
    def tearDownClass(cls):
        cls.proc.terminate()
        cls.proc.wait(5)
        cls.proc.stderr.close()
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def call(cls, method, path, body=None, user="Tester"):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (cls.port, path), data=data, method=method,
                                     headers={"Content-Type": "application/json", "X-User": user})
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                raw = r.read()
                return r.status, (json.loads(raw) if r.headers.get_content_type() == "application/json" else raw)
        except urllib.error.HTTPError as e:
            raw = e.read()
            try:
                return e.code, json.loads(raw)
            except ValueError:
                return e.code, raw

    def new_plan(self, name="Plan"):
        code, p = self.call("POST", "/api/plans", {"name": name, "data": plan()})
        self.assertEqual(code, 201)
        return p

    def test_health(self):
        code, h = self.call("GET", "/api/health")
        self.assertEqual(code, 200)
        self.assertTrue(h["ok"])
        self.assertNotIn("data", h, "health must not reveal the data folder")
        self.assertNotIn("signin", h, "without --trust-user-header the page keeps its typed name")

    def test_sign_in_header_is_ignored_by_default(self):
        code, p = request(self.port, "POST", "/api/plans", {"name": "Default", "data": plan()},
                          {"X-User": "Tester", "Remote-User": "alex@agency.mil"})
        self.assertEqual(code, 201)
        self.assertEqual(p["updated_by"], "Tester")
        code, _ = request(self.port, "GET", "/api/plans")
        self.assertEqual(code, 200, "a request without any name is still served")

    def test_page_is_served(self):
        code, body = self.call("GET", "/")
        self.assertEqual(code, 200)
        self.assertIn(b"<!DOCTYPE html>", body[:200])

    def test_assets_are_served_with_types(self):
        for path, ctype in (("/app.css", "text/css"), ("/app.js", "application/javascript")):
            with urllib.request.urlopen("http://127.0.0.1:%d%s" % (self.port, path), timeout=5) as r:
                self.assertEqual(r.status, 200, path)
                self.assertEqual(r.headers.get_content_type(), ctype, path)
        code, _ = self.call("GET", "/missing.js")
        self.assertEqual(code, 404)

    def test_no_path_traversal(self):
        code, _ = self.call("GET", "/../package.json")
        self.assertEqual(code, 404)
        code, _ = self.call("GET", "/%2e%2e/package.json")
        self.assertEqual(code, 404)

    def test_create_get_list(self):
        p = self.new_plan("Listed")
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(code, 200)
        self.assertEqual(got["data"]["items"][0]["name"], "Obj")
        code, lst = self.call("GET", "/api/plans")
        self.assertIn(p["id"], [x["id"] for x in lst])

    def test_save_bumps_rev_and_logs_change(self):
        p = self.new_plan()
        rev = p["rev"]
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(status="done"), "base_rev": rev})
        self.assertEqual(code, 200)
        self.assertEqual(r["rev"], rev + 1)
        self.assertGreaterEqual(r["changes"], 1)
        code, ch = self.call("GET", "/api/plans/%s/changes?item=t1" % p["id"])
        self.assertEqual(code, 200)
        self.assertTrue(ch, "expected a change row for t1")
        self.assertEqual(ch[0]["user"], "Tester")

    def test_line_nudge_is_kept_and_logged_as_line_position(self):
        def with_link(nudge=None):
            d = plan()
            d["items"].append({"id": "t2", "type": "task", "parent": "f1", "name": "Next", "deps": [
                dict({"id": "t1", "type": "FS", "lag": 0, "st": "auto", "note": ""}, **({"nudge": nudge} if nudge else {}))]})
            return d
        code, p = self.call("POST", "/api/plans", {"name": "Nudge", "data": with_link()})
        self.assertEqual(code, 201)
        code, _r = self.call("PUT", "/api/plans/" + p["id"], {"data": with_link({"x": 8}), "base_rev": p["rev"]})
        self.assertEqual(code, 200)
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(got["data"]["items"][3]["deps"][0]["nudge"], {"x": 8})
        code, ch = self.call("GET", "/api/plans/%s/changes?item=t2" % p["id"])
        self.assertEqual([(c["field"], c["old"], c["new"]) for c in ch], [("Line position", "Task FS, automatic", "Task FS, adjusted")])

    def test_map_layout_settings_are_kept_and_logged(self):
        p = self.new_plan("Layout")
        d = dict(plan(), title="Layout", stepW={"3": 420, "12": 200}, taskW=140, taskLabel="key")
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": p["rev"]})
        self.assertEqual(code, 200)
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual((got["data"]["stepW"], got["data"]["taskW"], got["data"]["taskLabel"]), ({"3": 420, "12": 200}, 140, "key"))
        code, ch = self.call("GET", "/api/plans/%s/changes?item=plan" % p["id"])
        self.assertEqual(sorted((c["field"], c["old"], c["new"]) for c in ch if c["rev"] == r["rev"]), [
            ("Step 12 width", "default", "200px"), ("Step 3 width", "default", "420px"),
            ("Task box shows", "ID and name", "Ticket key only"), ("Task box width", "Fill the step", "140px")])

    def test_priority_order_is_kept_and_logged_once_per_save(self):
        p = self.new_plan("Prio")
        d = plan()
        d["items"] += [{"id": "t2", "type": "task", "parent": "f1", "name": "Two", "key": "UDM-2", "deps": []},
                       {"id": "t3", "type": "task", "parent": "f1", "name": "Three", "deps": []}]
        rev = p["rev"]

        def save(prio, items=None):
            nonlocal rev
            code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": dict(d, prio=prio, items=items or d["items"]), "base_rev": rev})
            self.assertEqual(code, 200)
            rev = r["rev"]
            code, ch = self.call("GET", "/api/plans/%s/changes" % p["id"])
            return [(c["item_id"], c["field"], c["old"], c["new"]) for c in ch if c["rev"] == rev and "Prio" in c["field"]]

        self.assertEqual(save(["t1", "t2", "t3"]), [("plan", "Priority order", "None", "1 Task, 2 UDM-2, 3 Three")])
        # One task moved: the line is on that task. Two neighbours swapping log the one that went up.
        self.assertEqual(save(["t1", "t3", "t2"]), [("t3", "Priority", "3", "2")])
        self.assertEqual(save(["t1", "t3"]), [("t2", "Priority", "3", "Not prioritized")])
        _code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(got["data"]["prio"], ["t1", "t3"])
        # Deleting a ranked task logs the deletion only.
        self.assertEqual(save(["t3"], [i for i in d["items"] if i["id"] != "t1"]), [])

    def test_conflict_on_stale_rev(self):
        p = self.new_plan()
        self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="A"), "base_rev": p["rev"]})
        code, _r = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="B"), "base_rev": p["rev"]})
        self.assertEqual(code, 409)
        code, _r = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="B"), "base_rev": p["rev"], "force": True})
        self.assertEqual(code, 200)

    def test_named_version_and_restore(self):
        p = self.new_plan()
        code, _ = self.call("POST", "/api/plans/%s/versions" % p["id"], {"note": "Baseline"})
        self.assertEqual(code, 200)
        code, vs = self.call("GET", "/api/plans/%s/versions" % p["id"])
        base = next(v for v in vs if v["note"] == "Baseline")
        code, cur = self.call("GET", "/api/plans/" + p["id"])
        self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Changed"), "base_rev": cur["rev"]})
        code, _r = self.call("POST", "/api/plans/%s/restore" % p["id"], {"version_id": base["id"]})
        self.assertEqual(code, 200)
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(got["data"]["items"][0]["name"], "Obj")
        for bad in (None, "1", [base["id"]], {"id": 1}, True, 1.5):
            code, _ = self.call("POST", "/api/plans/%s/restore" % p["id"], {"version_id": bad})
            self.assertEqual(code, 400, bad)
        code, _ = self.call("POST", "/api/plans/%s/restore" % p["id"], {"version_id": 10 ** 9})
        self.assertEqual(code, 404)

    def test_archive_then_delete(self):
        p = self.new_plan()
        code, _ = self.call("DELETE", "/api/plans/" + p["id"])
        self.assertEqual(code, 400, "unarchived plans must not be deletable")
        self.call("PATCH", "/api/plans/" + p["id"], {"archived": True})
        code, arch = self.call("GET", "/api/plans?archived=1")
        self.assertIn(p["id"], [x["id"] for x in arch])
        code, _ = self.call("DELETE", "/api/plans/" + p["id"])
        self.assertEqual(code, 200)
        code, _ = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(code, 404)

    def test_archived_must_be_a_bool(self):
        p = self.new_plan()
        for bad in ("false", 0, 1, None):
            code, _ = self.call("PATCH", "/api/plans/" + p["id"], {"archived": bad})
            self.assertEqual(code, 400, bad)
        code, live = self.call("GET", "/api/plans")
        self.assertIn(p["id"], [x["id"] for x in live])

    def test_copy_and_export(self):
        p = self.new_plan("Source")
        code, c = self.call("POST", "/api/plans", {"copy_from": p["id"]})
        self.assertEqual(code, 201)
        self.assertEqual(c["name"], "Copy of Source")
        code, ex = self.call("GET", "/api/export")
        self.assertIn(c["id"], [x["id"] for x in ex["plans"]])

    def test_bad_json_is_400(self):
        req = urllib.request.Request("http://127.0.0.1:%d/api/plans" % self.port, data=b"{nope", method="POST",
                                     headers={"Content-Type": "application/json"})
        with self.assertRaises(urllib.error.HTTPError) as cm:
            urllib.request.urlopen(req, timeout=5)
        self.assertEqual(cm.exception.code, 400)

    def raw(self, method, path, body=b"{}", headers=None):
        """Send a request with exactly these headers; return (status, body bytes, headers)."""
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (self.port, path), data=body, method=method,
                                     headers=headers or {})
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status, r.read(), r.headers
        except urllib.error.HTTPError as e:
            return e.code, e.read(), e.headers

    def test_writes_need_json_content_type(self):
        code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', {"Content-Type": "text/plain"})
        self.assertEqual(code, 415)
        code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', {"Content-Type": "application/json"})
        self.assertEqual(code, 201)

    def test_cross_site_origin_is_refused(self):
        js = {"Content-Type": "application/json"}
        for origin in ("http://evil.example", "null"):
            code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', dict(js, Origin=origin))
            self.assertEqual(code, 403, origin)
        code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', dict(js, Origin="http://127.0.0.1:%d" % self.port))
        self.assertEqual(code, 201)
        # Any IP passes the Host check (it can't be rebound), but a page on another address is another site.
        for origin in ("http://100.64.0.5:%d" % self.port, "http://10.0.0.9"):
            code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', dict(js, Origin=origin))
            self.assertEqual(code, 403, origin)
        for origin, host in (("http://localhost:%d" % self.port, None), ("http://[::1]:9", None),
                             ("http://100.64.0.5:%d" % self.port, "100.64.0.5:%d" % self.port)):
            h = dict(js, Origin=origin, **({"Host": host} if host else {}))
            code, _, _ = self.raw("POST", "/api/plans", b'{"name":"x"}', h)
            self.assertEqual(code, 201, origin)

    def test_rebinding_host_is_refused(self):
        code, _, _ = self.raw("GET", "/api/export", None, {"Host": "evil.example:%d" % self.port})
        self.assertEqual(code, 403)
        # IP literals (loopback, a tailnet address) can't be rebound, so they are always fine.
        for host in ("localhost:%d" % self.port, "[::1]:%d" % self.port, "100.64.0.5:%d" % self.port):
            code, _, _ = self.raw("GET", "/api/health", None, {"Host": host})
            self.assertEqual(code, 200, host)

    def test_bad_base_rev_is_400(self):
        p = self.new_plan()
        for bad in (None, "1", 1.5, True):
            code, _ = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="X"), "base_rev": bad})
            self.assertEqual(code, 400, bad)
            code, _ = self.call("POST", "/api/plans/%s/versions" % p["id"], {"note": "v", "base_rev": bad})
            self.assertEqual(code, 400, bad)

    def test_negative_content_length_is_400(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
            s.sendall(b"POST /api/plans HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n"
                      b"Content-Length: -1\r\n\r\n")
            self.assertIn(b" 400 ", s.recv(4096).split(b"\r\n")[0] + b" ")

    def test_security_headers(self):
        code, _body, h = self.raw("GET", "/", None)
        self.assertEqual(code, 200)
        self.assertEqual(h["X-Content-Type-Options"], "nosniff")
        self.assertEqual(h["X-Frame-Options"], "DENY")
        self.assertEqual(h["Referrer-Policy"], "no-referrer")
        csp = h["Content-Security-Policy"]
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertIn("'sha256-", csp, "the inline theme script must stay allowed")

    def test_negative_limit_is_clamped(self):
        p = self.new_plan()
        for _ in range(3):
            self.call("POST", "/api/plans/%s/versions" % p["id"], {"note": "v"})
        code, vs = self.call("GET", "/api/plans/%s/versions?limit=-1" % p["id"])
        self.assertEqual((code, len(vs)), (200, 1))
        code, ch = self.call("GET", "/api/plans/%s/changes?limit=-1" % p["id"])
        self.assertEqual((code, len(ch)), (200, 1))

    def test_duplicate_with_null_name_gets_copy_of(self):
        p = self.new_plan("Original")
        code, c = self.call("POST", "/api/plans", {"copy_from": p["id"], "name": None})
        self.assertEqual((code, c["name"]), (201, "Copy of Original"))

    def test_put_to_missing_plan_is_404(self):
        code, _ = self.call("PUT", "/api/plans/nope", {"data": plan(), "base_rev": 1})
        self.assertEqual(code, 404)

    def test_view_only_put_by_stale_client(self):
        p = self.new_plan()
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Theirs"), "base_rev": p["rev"]}, user="Other")
        cur = r["rev"]
        code, vs = self.call("GET", "/api/plans/%s/versions" % p["id"])
        d = dict(plan(name="Theirs"), view="grid")
        d["items"][0]["collapsed"] = True
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": p["rev"]})
        self.assertEqual((code, r["rev"], r["unchanged"]), (200, p["rev"], True), "stale client gets its own rev back")
        self.assertIn("updated", r)
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual((got["rev"], got["data"]["view"], got["data"]["items"][0]["name"], got["data"]["items"][0]["collapsed"]),
                         (cur, "grid", "Theirs", True))
        code, vs2 = self.call("GET", "/api/plans/%s/versions" % p["id"])
        self.assertEqual(len(vs2), len(vs))
        # Its next real save still conflicts.
        code, _ = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Mine"), "base_rev": r["rev"]})
        self.assertEqual(code, 409)

    def test_view_only_put_by_fresh_client_keeps_rev(self):
        p = self.new_plan("Test plan")
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": dict(plan(), tl={"open": True}), "base_rev": p["rev"]})
        self.assertEqual((code, r["rev"], r["unchanged"]), (200, p["rev"], True))
        self.assertIn("updated", r)

    def test_reorder_is_a_real_change(self):
        p = self.new_plan()
        self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Theirs"), "base_rev": p["rev"]}, user="Other")
        d = plan(name="Theirs")
        d["items"].reverse()
        code, _ = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": p["rev"]})
        self.assertEqual(code, 409, "a reorder by a stale client is not view-only")
        code, cur = self.call("GET", "/api/plans/" + p["id"])
        code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": cur["rev"]})
        self.assertEqual((code, r["rev"]), (200, cur["rev"] + 1))
        self.assertNotIn("unchanged", r)
        code, got = self.call("GET", "/api/plans/" + p["id"])
        self.assertEqual(got["data"]["items"][0]["id"], "t1")

    def test_stale_base_rev_on_save_version_conflicts(self):
        p = self.new_plan()
        self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Theirs"), "base_rev": p["rev"]})
        code, r = self.call("POST", "/api/plans/%s/versions" % p["id"], {"note": "Mine", "base_rev": p["rev"]})
        self.assertEqual((code, r.get("error"), r.get("rev"), r.get("updated_by")), (409, "conflict", p["rev"] + 1, "Tester"))
        self.assertIn("updated", r)
        code, r = self.call("POST", "/api/plans/%s/versions" % p["id"], {"note": "Mine", "base_rev": p["rev"] + 1})
        self.assertEqual((code, r["rev"]), (200, p["rev"] + 2))

    def test_bad_plan_shape_is_400(self):
        bad = [{"items": None}, {"items": "x"}, {"items": [{"id": ["a"]}]}, {"title": 5, "items": []},
               {"items": [{"id": "a", "deps": [{"id": "b", "lag": "2"}]}]}, {"releases": [{"id": {}}]}]
        for d in bad:
            code, _ = self.call("POST", "/api/plans", {"name": "Bad", "data": d})
            self.assertEqual(code, 400, d)
        p = self.new_plan()
        for d in bad:
            code, _ = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": p["rev"]})
            self.assertEqual(code, 400, d)
        code, _ = self.call("PUT", "/api/plans/" + p["id"], {"data": plan(name="Still saves"), "base_rev": p["rev"]})
        self.assertEqual(code, 200)

    def test_plan_settings_are_logged(self):
        p = self.new_plan("Test plan")
        d = dict(plan(), ticketUrl="https://jira.example/browse/", itemIds="key", cal={"asof": "2026-01-05"})
        _code, r = self.call("PUT", "/api/plans/" + p["id"], {"data": d, "base_rev": p["rev"]})
        _code, ch = self.call("GET", "/api/plans/%s/changes?item=plan" % p["id"])
        self.assertEqual(sorted(c["field"] for c in ch if c["rev"] == r["rev"]),
                         ["As-of date", "Item IDs", "Ticket link address"])


class SeparateServerTest(unittest.TestCase):
    """Cases that need their own server flags."""

    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="planner-test-")
        self.addCleanup(shutil.rmtree, self.tmp, True)

    def test_daily_backup_is_made_and_old_ones_pruned(self):
        folder = os.path.join(self.tmp, "backups")
        os.makedirs(folder)
        for day in ("2020-01-01", "2020-01-02", "2020-01-03"):
            open(os.path.join(folder, "planner-%s.db" % day), "wb").close()
        proc, _ = start_server(self.tmp, "--backups", "2")
        stop_server(proc)
        today = "planner-%s.db" % time.strftime("%Y-%m-%d")
        self.assertEqual(sorted(os.listdir(folder)), ["planner-2020-01-03.db", today])
        con = sqlite3.connect(os.path.join(folder, today))
        try:
            self.assertEqual(con.execute("SELECT count(*) FROM plans").fetchone()[0], 0)
        finally:
            con.close()

    def test_backups_off(self):
        proc, _ = start_server(self.tmp, "--backups", "0")
        stop_server(proc)
        self.assertFalse(os.path.exists(os.path.join(self.tmp, "backups")))

    def test_autosaves_merge_only_within_window_from_creation(self):
        proc, port = start_server(self.tmp, "--coalesce", "1")
        self.addCleanup(stop_server, proc)
        p = api(port, "POST", "/api/plans", {"name": "C", "data": plan()})
        rev = p["rev"]
        for i in range(4):
            rev = api(port, "PUT", "/api/plans/" + p["id"], {"data": plan(name="n%d" % i), "base_rev": rev})["rev"]
            time.sleep(0.4)
        vs = api(port, "GET", "/api/plans/%s/versions" % p["id"])
        # Created + at least two autosave versions: a sliding window would merge all four into one.
        self.assertGreaterEqual(len(vs), 3)

    def test_concurrent_saves_from_two_servers_on_one_folder_conflict(self):
        # LOCK only covers one process; two servers on the same data folder share SQLite's lock. Every save of a
        # round sends the same base_rev, so exactly one may win and the rest must get the conflict.
        a, port_a = start_server(self.tmp)
        self.addCleanup(stop_server, a)
        b, port_b = start_server(self.tmp)
        self.addCleanup(stop_server, b)
        big = plan()
        big["items"] += [{"id": "x%d" % i, "type": "task", "parent": "f1", "name": "Task %d" % i, "deps": []}
                         for i in range(400)]
        p = api(port_a, "POST", "/api/plans", {"name": "Race", "data": big})
        rev, ports = p["rev"], [port_a, port_b] * 2
        for rnd in range(15):
            gate, got = threading.Barrier(len(ports)), [None] * len(ports)

            def put(i, rnd=rnd, gate=gate, got=got, rev=rev):
                body = dict(big, title="Round %d by %d" % (rnd, i))
                gate.wait()
                got[i] = request(ports[i], "PUT", "/api/plans/" + p["id"], {"data": body, "base_rev": rev},
                                 {"X-User": "Tester"})
            threads = [threading.Thread(target=put, args=(i,)) for i in range(len(ports))]
            for t in threads:
                t.start()
            for t in threads:
                t.join()
            codes = sorted(c for c, _ in got)
            self.assertEqual(codes, [200] + [409] * (len(ports) - 1), "round %d" % rnd)
            won = next(r for c, r in got if c == 200)
            self.assertEqual(won["rev"], rev + 1)
            rev = won["rev"]
        stored = api(port_b, "GET", "/api/plans/" + p["id"])
        self.assertEqual(stored["rev"], rev)
        revs = [c["rev"] for c in api(port_b, "GET", "/api/plans/%s/changes?limit=5000" % p["id"])]
        self.assertEqual(sorted(set(revs)), list(range(1, rev + 1)), "every saved rev logged once")
        self.assertEqual(len([r for r in revs if r > 1]), rev - 1, "one title change per saved rev")

    @staticmethod
    def status(port, method, path, headers):
        req = urllib.request.Request("http://127.0.0.1:%d%s" % (port, path), method=method, headers=headers,
                                     data=b'{"name":"x"}' if method == "POST" else None)
        try:
            with urllib.request.urlopen(req, timeout=5) as r:
                return r.status
        except urllib.error.HTTPError as e:
            e.close()
            return e.code

    def test_allowed_hosts_for_a_reverse_proxy(self):
        proc, port = start_server(self.tmp, "--allowed-hosts", "Planner.corp, other.corp")
        self.addCleanup(stop_server, proc)
        js = {"Content-Type": "application/json"}
        self.assertEqual(self.status(port, "GET", "/api/health", {"Host": "planner.corp"}), 200)
        self.assertEqual(self.status(port, "GET", "/api/health", {"Host": "evil.example"}), 403)
        # The proxy forwards Host 127.0.0.1:port but the browser's Origin is the public name.
        self.assertEqual(self.status(port, "POST", "/api/plans", dict(js, Origin="https://planner.corp")), 201)
        self.assertEqual(self.status(port, "POST", "/api/plans", dict(js, Origin="https://evil.example")), 403)

    def test_allowed_hosts_star_turns_host_check_off(self):
        proc, port = start_server(self.tmp, "--allowed-hosts", "*")
        self.addCleanup(stop_server, proc)
        self.assertEqual(self.status(port, "GET", "/api/health", {"Host": "anything.example"}), 200)
        self.assertEqual(self.status(port, "POST", "/api/plans",
                                     {"Content-Type": "application/json", "Origin": "null"}), 403)

    def test_old_database_is_upgraded_and_made_private(self):
        db_path = os.path.join(self.tmp, "planner.db")
        con = sqlite3.connect(db_path)
        con.executescript("""
            CREATE TABLE plans(id TEXT PRIMARY KEY, name TEXT NOT NULL, created REAL, updated REAL, updated_by TEXT,
              rev INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0, data TEXT NOT NULL);
            CREATE TABLE versions(id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL, rev INTEGER, ts REAL,
              user TEXT, note TEXT, nchanges INTEGER DEFAULT 0, data TEXT NOT NULL);
            CREATE TABLE changes(id INTEGER PRIMARY KEY AUTOINCREMENT, plan_id TEXT NOT NULL, rev INTEGER, ts REAL,
              user TEXT, item_id TEXT, item_type TEXT, item_name TEXT, field TEXT, old TEXT, new TEXT);
            CREATE TABLE integrations(id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, can_write INTEGER NOT NULL DEFAULT 0,
              can_create INTEGER NOT NULL DEFAULT 0, interval INTEGER NOT NULL DEFAULT 0, cfg TEXT NOT NULL DEFAULT '{}',
              token TEXT NOT NULL DEFAULT '', updated REAL, updated_by TEXT, tested TEXT);""")
        now, blob = time.time(), json.dumps(plan())
        con.execute("INSERT INTO plans VALUES('p1','Old',?,?,'Tester',1,0,?)", (now, now, blob))
        con.execute("INSERT INTO versions(plan_id,rev,ts,user,note,nchanges,data) VALUES('p1',1,?,'Tester',NULL,0,?)", (now, blob))
        con.execute("INSERT INTO integrations(id,cfg,token) VALUES('jira','{}','old-jira-token')")
        con.commit()
        con.close()
        os.chmod(db_path, 0o644)
        proc, port = start_server(self.tmp)
        self.addCleanup(stop_server, proc)
        # The created column is added, and a version from before it merges by its ts.
        api(port, "PUT", "/api/plans/p1", {"data": plan(name="Edited"), "base_rev": 1})
        con = sqlite3.connect(db_path)
        try:
            self.assertEqual(con.execute("SELECT count(*), max(created) IS NOT NULL FROM versions").fetchone(), (1, 1))
            # The token left the database for the owner-only secrets file.
            self.assertEqual(con.execute("SELECT token FROM integrations").fetchone()[0], "")
        finally:
            con.close()
        with open(os.path.join(self.tmp, "secrets.json"), encoding="utf-8") as fh:
            self.assertEqual(json.load(fh)["tokens"], {"jira": "old-jira-token"})
        with open(db_path, "rb") as fh:
            self.assertNotIn(b"old-jira-token", fh.read())
        if os.name == "posix":
            backup = os.path.join(self.tmp, "backups", "planner-%s.db" % time.strftime("%Y-%m-%d"))
            for f in (db_path, db_path + "-wal", os.path.join(self.tmp, "secrets.json"), backup):
                self.assertEqual(os.stat(f).st_mode & 0o777, 0o600, f)

    def test_bad_sign_in_settings_refuse_to_start(self):
        users = os.path.join(self.tmp, "users.json")
        with open(users, "w", encoding="utf-8") as fh:
            json.dump(["not", "a", "map"], fh)
        for args in (["--trust-user-header", "X-User"], ["--trust-user-header", "Remote User"],
                     ["--users", users], ["--trust-user-header", "Remote-User", "--users", users]):
            r = subprocess.run(server_cmd() + ["--port", str(free_port()),
                                "--data", self.tmp] + args, capture_output=True, timeout=10, cwd=ROOT, check=False)
            self.assertNotEqual(r.returncode, 0, args)


class SignInHeaderTest(unittest.TestCase):
    """--trust-user-header: names come from the sign-in proxy's header, never from X-User."""

    @classmethod
    def setUpClass(cls):
        cls.tmp = tempfile.mkdtemp(prefix="planner-test-")
        users = os.path.join(cls.tmp, "users.json")
        with open(users, "w", encoding="utf-8") as fh:
            json.dump({"Alex@Agency.mil": "Alex Kim"}, fh)
        cls.proc, cls.port = start_server(cls.tmp, "--trust-user-header", "Remote-User", "--users", users)

    @classmethod
    def tearDownClass(cls):
        stop_server(cls.proc)
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def as_(self, who, method, path, body=None):
        # Every request also claims another name through X-User, which must never be used.
        code, r = request(self.port, method, path, body, {"Remote-User": who, "X-User": "Mallory"})
        self.assertLess(code, 300, r)
        return r

    def test_health_says_who_is_signed_in(self):
        code, h = request(self.port, "GET", "/api/health", headers={"Remote-User": "alex@agency.mil"})
        self.assertEqual((code, h["ok"], h["signin"], h["user"]), (200, True, True, "Alex Kim"))
        code, h = request(self.port, "GET", "/api/health")
        self.assertEqual((code, h["signin"], h["user"]), (200, True, None), "health stays open for container checks")
        self.assertEqual(request(self.port, "GET", "/api/health", headers={"Remote-User": "bo@agency.mil"})[1]["user"],
                         "bo@agency.mil", "a name not in --users is shown as the proxy sent it")

    def test_requests_without_the_header_are_refused(self):
        p = self.as_("bo@agency.mil", "POST", "/api/plans", {"name": "P", "data": plan()})
        for headers in ({}, {"X-User": "Mallory"}, {"Remote-User": "  "}):
            for method, path, body in (("GET", "/api/plans", None), ("GET", "/api/plans/" + p["id"], None),
                                       ("POST", "/api/plans", {"name": "x"}), ("GET", "/api/integrations", None),
                                       ("PUT", "/api/plans/" + p["id"], {"data": plan(name="Sneaky")})):
                code, r = request(self.port, method, path, body, headers)
                self.assertEqual(code, 401, (method, path, headers))
                self.assertIn("Remote-User", r["error"])
        self.assertEqual(self.as_("bo@agency.mil", "GET", "/api/plans/" + p["id"])["data"]["items"][0]["name"], "Obj")

    def test_a_header_the_proxy_did_not_replace_is_refused(self):
        # http.client can't repeat a header through urllib, so send the raw request.
        with socket.create_connection(("127.0.0.1", self.port), timeout=5) as s:
            s.sendall(b"GET /api/plans HTTP/1.1\r\nHost: 127.0.0.1\r\nRemote-User: mallory\r\n"
                      b"Remote-User: alex@agency.mil\r\nConnection: close\r\n\r\n")
            self.assertTrue(s.recv(64).startswith(b"HTTP/1.1 401"))

    def test_every_kind_of_change_is_attributed_to_the_signed_in_name(self):
        p = self.as_("ALEX@agency.mil", "POST", "/api/plans", {"name": "Audit", "data": plan()})
        self.assertEqual(p["updated_by"], "Alex Kim")
        pid = "/api/plans/" + p["id"]
        rev = self.as_("bo@agency.mil", "PUT", pid, {"data": plan(name="Moved"), "base_rev": p["rev"]})["rev"]
        self.as_("cy@agency.mil", "POST", pid + "/versions", {"note": "Baseline", "base_rev": rev})
        first = self.as_("dee@agency.mil", "GET", pid + "/versions")[-1]["id"]
        self.as_("dee@agency.mil", "POST", pid + "/restore", {"version_id": first})
        self.as_("eve@agency.mil", "PATCH", pid, {"name": "Renamed"})
        self.as_("fay@agency.mil", "PATCH", pid, {"archived": True})
        changes = [(c["user"], c["field"]) for c in self.as_("bo@agency.mil", "GET", pid + "/changes")]
        for who, field in (("Alex Kim", "Plan created"), ("bo@agency.mil", "Name"), ("eve@agency.mil", "Plan name"),
                           ("fay@agency.mil", "Archived")):
            self.assertIn((who, field), changes)
        versions = [(v["user"], v["note"]) for v in self.as_("bo@agency.mil", "GET", pid + "/versions")]
        self.assertIn(("cy@agency.mil", "Baseline"), versions)
        self.assertTrue(any(u == "dee@agency.mil" and (n or "").startswith("Restored") for u, n in versions), versions)
        self.assertEqual(self.as_("bo@agency.mil", "GET", pid)["updated_by"], "eve@agency.mil")
        self.assertNotIn("Mallory", json.dumps([changes, versions]))


if __name__ == "__main__":
    unittest.main()
