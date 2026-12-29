"""Regression tests for security policy, safe logs and operational diagnostics."""
import datetime as dt
import json
import logging
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path

from app import create_app
from tracker import VERSION
from tracker.observability import LOG

PASSWORD = "production-test-password"
HEADERS = {"X-Tracker-Request": "1"}
SECRET = "test-key-not-for-production-1234567890"


class ProductionTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.db = self.root / "tracker.sqlite3"
        self.backups = self.root / "backups"
        self.app = create_app(dict(TESTING=True, SECRET_KEY=SECRET,
            TRACKER_PASSWORD=PASSWORD, DB_PATH=str(self.db),
            SESSION_COOKIE_SECURE=False, TRACKER_ORIGIN="https://tracker.example",
            TRACKER_REQUEST_LOG=False, BACKUP_ENABLED=True, BACKUP_DIR=str(self.backups)))
        self.client = self.app.test_client()

    def login(self):
        return self.client.post("/api/login", json={"password": PASSWORD}, headers=HEADERS)

    def test_release_version(self):
        self.assertRegex(VERSION, r"^(?:0|[1-9][0-9]*)(?:[.](?:0|[1-9][0-9]*)){2}$")
        for path in ("/", "/nl.html", "/index.html", "/sw.js"):
            response = self.client.get(path)
            self.assertIn(f"v{VERSION}", response.get_data(as_text=True))
            self.assertNotIn(b"__TRACKER_VERSION__", response.data)
            self.assertTrue(response.cache_control.no_cache)
            cached = self.client.get(path, headers={"If-None-Match": response.headers["ETag"]})
            self.assertEqual(cached.status_code, 304)

    def test_external_scripts_and_security_headers(self):
        resp = self.client.get("/")
        self.assertEqual(resp.status_code, 200)
        csp = resp.headers["Content-Security-Policy"]
        self.assertIn("script-src 'self';", csp)
        self.assertNotIn("'unsafe-inline'", csp.split("script-src ")[1].split(";")[0])
        self.assertIn("object-src 'none'", csp)
        self.assertIn("frame-ancestors 'none'", csp)
        self.assertEqual(resp.headers["X-Content-Type-Options"], "nosniff")
        self.assertIn("camera=()", resp.headers["Permissions-Policy"])
        self.assertNotIn("Strict-Transport-Security", resp.headers)
        text = resp.get_data(as_text=True)
        self.assertIn(f"v{VERSION} · © 2026 Rory Schellekens", text)
        for tag in re.findall(r"<script[^>]*>", text):
            self.assertIn("src=", tag)
        self.assertNotIn("<style>", text)
        self.assertNotRegex(text, r"\son[a-z]+\s*=")
        for asset in ["tracker.js","tracker-state.js","tracker-views.js","tracker-chart.js","pwa.js","styles.css","diagnostics.js","advanced.js","advanced-ui.js","report-pdf.js"]:
            with self.client.get("/"+asset) as r:
                self.assertEqual(r.status_code,200)
        resp.close()
        self.assertEqual(self.client.get("/app.py").status_code,404)
        self.assertEqual(self.client.get("/tracker.sqlite3").status_code,404)

    def test_origin_guard_and_cookie(self):
        for origin in ["null","https://evil.example","https://tracker.example.evil.example"]:
            r=self.client.post("/api/login",json={"password":PASSWORD},headers={**HEADERS,"Origin":origin})
            self.assertEqual(r.status_code,403)
        self.assertEqual(self.client.post("/api/login",json={"password":PASSWORD},headers={**HEADERS,"Origin":"https://tracker.example","Sec-Fetch-Site":"cross-site"}).status_code,403)
        r=self.client.post("/api/login",json={"password":PASSWORD},headers={**HEADERS,"Origin":"https://tracker.example"})
        self.assertEqual(r.status_code,200)
        self.assertIn("HttpOnly", r.headers["Set-Cookie"])
        self.assertIn("SameSite=Strict", r.headers["Set-Cookie"])
        self.assertEqual(self.client.get("/api/sync").headers["Cache-Control"],"no-store")

    def test_host_allowlist_and_optional_hsts(self):
        self.app.config["TRUSTED_HOSTS"]=["tracker.example"]
        self.app.config["SESSION_COOKIE_SECURE"]=True
        self.app.config["TRACKER_HSTS"]=True
        self.assertEqual(self.client.get("/live",base_url="https://evil.example").status_code,400)
        r=self.client.get("/live",base_url="https://tracker.example")
        self.assertEqual(r.status_code,200)
        self.assertEqual(r.headers["Strict-Transport-Security"],"max-age=31536000")

    def test_status_and_readiness(self):
        self.assertEqual(self.client.get("/api/status").status_code,401)
        self.assertEqual(self.client.get("/live").json,{"status":"ok"})
        self.assertEqual(self.client.get("/ready").json,{"status":"ok"})
        self.assertEqual(self.client.get("/health").json,{"status":"ok"})
        self.assertEqual(self.login().status_code,200)
        status=self.client.get("/api/status").json
        self.assertEqual(status["version"],VERSION)
        self.assertEqual(status["database"],"ready")
        self.assertEqual(status["backup"]["state"],"not_created")
        self.backups.mkdir()
        (self.backups / "tracker-2026-12-29.sqlite3").touch()
        (self.backups / "tracker-2026-12-28.sqlite3").touch()
        status=self.client.get("/api/status")
        self.assertEqual(status.headers["Cache-Control"],"no-store")
        self.assertEqual(status.json["backup"]["last_daily_date"],"2026-12-29")
        self.assertNotIn(str(self.root),status.get_data(as_text=True))
        self.app.config["BACKUP_ENABLED"]=False
        self.assertEqual(self.client.get("/api/status").json["backup"]["state"],"disabled")
        self.app.config["MAINTENANCE_MODE"]=True
        self.assertTrue(self.client.get("/api/status").json["maintenance"])
        self.db.unlink()
        self.assertEqual(self.client.get("/ready").status_code,503)
        self.assertEqual(self.client.get("/health").status_code,503)
        self.assertEqual(self.client.get("/live").status_code,200)
        self.assertEqual(self.client.get("/api/status").status_code,503)
        self.assertFalse(self.db.exists())

    def test_request_log_is_correlated_and_redacted(self):
        self.app.config["TRACKER_REQUEST_LOG"]=True
        with self.assertLogs(LOG, level=logging.INFO) as logs:
            response=self.client.post("/api/login?private=query-value",json={"password":PASSWORD},headers={**HEADERS,"X-Request-ID":"user-provided-secret"})
        self.assertEqual(response.status_code,200)
        record=json.loads(logs.records[0].getMessage())
        self.assertEqual(record["event"],"http_request")
        self.assertEqual(record["route"],"/api/login")
        self.assertEqual(record["status"],200)
        rid=response.headers["X-Request-ID"]
        self.assertRegex(rid,r"^[a-f0-9]{32}$")
        self.assertEqual(record["request_id"],rid)
        self.assertGreaterEqual(record["duration_ms"],0)
        for value in [PASSWORD,"query-value","user-provided-secret","private"]:
            self.assertNotIn(value,logs.records[0].getMessage())

    def test_malformed_input_and_throttling(self):
        response=self.client.post("/api/login",data='{"password":"\\ud800"}',content_type="application/json",headers=HEADERS)
        self.assertEqual(response.status_code,400)
        deep = "["*3000 + "0" + "]"*3000
        self.assertEqual(self.client.post("/api/login",data=deep,content_type="application/json",headers=HEADERS).status_code,400)
        for _ in range(5):
            self.assertEqual(self.client.post("/api/login",json={"password":"wrong"},headers=HEADERS).status_code,401)
        self.assertEqual(self.login().status_code,429)
        with sqlite3.connect(self.db) as conn:
            conn.execute("UPDATE login_limit SET until=0")
        self.assertEqual(self.login().status_code,200)

    def test_concurrent_initialization(self):
        from concurrent.futures import ThreadPoolExecutor
        from tracker.database import initialize
        db = self.root / "shared.sqlite3"
        with ThreadPoolExecutor(max_workers=4) as pool:
            list(pool.map(lambda _: initialize(db), range(8)))
        with sqlite3.connect(db) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM profile").fetchone()[0],1)
            self.assertEqual(conn.execute("PRAGMA journal_mode").fetchone()[0],"wal")
            self.assertEqual(conn.execute("PRAGMA integrity_check").fetchone()[0],"ok")

    def test_new_database_private_and_safe_config(self):
        self.assertEqual(self.db.stat().st_mode & 0o777, 0o600)
        conf=dict(self.app.config)
        conf["TRACKER_ORIGIN"]="https://tracker.example/path"
        with self.assertRaises(RuntimeError):
            create_app(conf)
        conf["TRACKER_ORIGIN"]="https://tracker.example"
        conf["TRACKER_HSTS"]=True
        with self.assertRaises(RuntimeError):
            create_app(conf)


if __name__ == "__main__":
    unittest.main()
