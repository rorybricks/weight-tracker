"""Single-profile, same-origin Weight Tracker server."""
import datetime as dt
import hmac
import hashlib
import json
import re
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory, session


def setting(name):
    path = os.environ.get(name + "_FILE")
    return Path(path).read_text().rstrip("\r\n") if path else os.environ.get(name, "")


def number(value, lower, upper):
    return type(value) in (float, int) and lower <= value <= upper


def validate_state(data):
    if not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] != 1:
        raise ValueError("Invalid snapshot version")
    if "notesVersion" in data and (type(data["notesVersion"]) is not int or data["notesVersion"] != 1):
        raise ValueError("Invalid notes version")
    height, goals, entries = data.get("height"), data.get("goals"), data.get("entries")
    if not number(height, 50, 250) or not isinstance(goals, dict) or not isinstance(entries, list) or len(entries) > 20000:
        raise ValueError("Invalid profile or entries")
    bounds = {"weight": (1, 700), "fat": (.1, 99.9), "waist": (1, 500)}
    def clean_targets(raw):
        if not isinstance(raw, dict):
            raise ValueError("Invalid goal")
        result = {}
        for key, (lo, hi) in bounds.items():
            value = raw.get(key)
            if value is not None and not number(value, lo, hi):
                raise ValueError("Invalid goal")
            result[key] = value
        target = raw.get("targetDate")
        if target is not None and (not isinstance(target, str) or dt.date.fromisoformat(target).isoformat() != target):
            raise ValueError("Invalid target date")
        result["targetDate"] = target
        return result

    clean_goals = clean_targets(goals)
    history = data.get("goalHistory", [])
    active = data.get("goalPlanId")
    if not isinstance(history, list) or len(history) > 1000:
        raise ValueError("Invalid goal history")
    clean_history = []
    ids = set()
    for plan in history:
        if not isinstance(plan, dict):
            raise ValueError("Invalid goal plan")
        pid, start, baseline = plan.get("id"), plan.get("startDate"), plan.get("baseline")
        if not isinstance(pid, str) or not re.fullmatch(r"[a-f0-9]{32}", pid) or pid in ids:
            raise ValueError("Invalid goal ID")
        if not isinstance(start, str) or dt.date.fromisoformat(start).isoformat() != start or not isinstance(baseline, dict):
            raise ValueError("Invalid goal start")
        ids.add(pid)
        clean_baseline = {}
        for key, (lo, hi) in bounds.items():
            v = baseline.get(key)
            if v is not None and not number(v, lo, hi):
                raise ValueError("Invalid baseline")
            clean_baseline[key] = v
        clean_history.append(dict(id=pid, startDate=start, goals=clean_targets(plan.get("goals")), baseline=clean_baseline))
    if active is not None and not any(p["id"] == active and p["goals"] == clean_goals for p in clean_history):
        raise ValueError("Invalid active plan")
    dates = set()
    clean_entries = []
    for row in entries:
        if not isinstance(row, dict):
            raise ValueError("Invalid measurement")
        date = row.get("date")
        if not isinstance(date, str) or dt.date.fromisoformat(date).isoformat() != date or date in dates:
            raise ValueError("Invalid or duplicate date")
        dates.add(date)
        clean = {"date": date}
        for key, (lo, hi) in bounds.items():
            value = row.get(key)
            if (value is None and key != "weight") or number(value, lo, hi):
                clean[key] = value
            else:
                raise ValueError("Invalid measurement")
        note = row.get("note", "")
        if not isinstance(note, str) or len(note.encode("utf-16-le")) // 2 > 500:
            raise ValueError("Invalid measurement note")
        if note:
            clean["note"] = note
        clean_entries.append(clean)
    return dict(version=1, notesVersion=1, height=height, goals=clean_goals, goalPlanId=active, goalHistory=sorted(clean_history, key=lambda p:p["id"]),
                entries=sorted(clean_entries, key=lambda row: row["date"]))


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)
    password = setting("TRACKER_PASSWORD")
    secret = setting("TRACKER_SECRET")
    app.config.update(
        SECRET_KEY=secret, TRACKER_PASSWORD=password,
        DB_PATH=os.environ.get("TRACKER_DB", "/data/tracker.sqlite3"),
        SESSION_COOKIE_NAME="weight_tracker_session",
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
        SESSION_COOKIE_SECURE=os.environ.get("TRACKER_INSECURE_HTTP") != "1",
        PERMANENT_SESSION_LIFETIME=dt.timedelta(days=30),
        MAX_CONTENT_LENGTH=4 * 1024 * 1024,
    )
    if test_config:
        app.config.update(test_config)
    if len(app.config["SECRET_KEY"]) < 32 or len(app.config["TRACKER_PASSWORD"]) < 12:
        raise RuntimeError("Set TRACKER_SECRET (32+ characters) and TRACKER_PASSWORD (12+ characters), or their _FILE variants.")
    auth_tag = hmac.new(app.config["SECRET_KEY"].encode(), app.config["TRACKER_PASSWORD"].encode(), "sha256").hexdigest()
    static = Path(__file__).parent / "static"

    @contextmanager
    def database():
        conn = sqlite3.connect(app.config["DB_PATH"], timeout=10)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        except BaseException:
            conn.rollback()
            raise
        finally:
            conn.close()

    with database() as conn:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS profile (
              id INTEGER PRIMARY KEY CHECK(id=1), instance TEXT NOT NULL,
              revision INTEGER NOT NULL, height REAL NOT NULL,
              goal_weight REAL, goal_fat REAL, goal_waist REAL);
            CREATE TABLE IF NOT EXISTS measurement (
              date TEXT PRIMARY KEY, weight REAL NOT NULL, fat REAL, waist REAL);
            CREATE TABLE IF NOT EXISTS sync_receipt (
              request_id TEXT PRIMARY KEY, digest TEXT NOT NULL, revision INTEGER NOT NULL);
            CREATE TABLE IF NOT EXISTS login_limit (
              id INTEGER PRIMARY KEY CHECK(id=1), failures INTEGER NOT NULL, until REAL NOT NULL);
        """)
        conn.execute("BEGIN IMMEDIATE")
        if "goal_date" not in {row[1] for row in conn.execute("PRAGMA table_info(profile)")}:
            conn.execute("ALTER TABLE profile ADD COLUMN goal_date TEXT")
        if "goal_history" not in {row[1] for row in conn.execute("PRAGMA table_info(profile)")}:
            conn.execute("ALTER TABLE profile ADD COLUMN goal_history TEXT NOT NULL DEFAULT '[]'")
        if "goal_plan_id" not in {row[1] for row in conn.execute("PRAGMA table_info(profile)")}:
            conn.execute("ALTER TABLE profile ADD COLUMN goal_plan_id TEXT")
        if "note" not in {row[1] for row in conn.execute("PRAGMA table_info(measurement)")}:
            conn.execute("ALTER TABLE measurement ADD COLUMN note TEXT NOT NULL DEFAULT ''")
        conn.execute("INSERT OR IGNORE INTO profile(id,instance,revision,height,goal_weight,goal_fat,goal_waist) VALUES(1,?,0,180,NULL,NULL,NULL)", (secrets.token_hex(16),))
        conn.execute("INSERT OR IGNORE INTO login_limit VALUES(1,0,0)")

    def snapshot(conn):
        p = conn.execute("SELECT * FROM profile WHERE id=1").fetchone()
        rows = [dict(row) for row in conn.execute("SELECT date,weight,fat,waist,note FROM measurement ORDER BY date")]
        for row in rows:
            if not row["note"]:
                del row["note"]
        return dict(instance=p["instance"], revision=p["revision"],
                    state=dict(version=1, notesVersion=1, height=p["height"],
                               goals=dict(weight=p["goal_weight"], fat=p["goal_fat"], waist=p["goal_waist"], targetDate=p["goal_date"]), goalPlanId=p["goal_plan_id"], goalHistory=json.loads(p["goal_history"]), entries=rows))

    def error(message, code):
        return jsonify(error=message), code

    @app.before_request
    def api_guard():
        if not request.path.startswith("/api/"):
            return None
        if request.method not in ("GET", "HEAD"):
            # A non-simple custom header forces cross-origin requests to preflight.
            # No CORS access is granted, even to same-site subdomains.
            if request.headers.get("X-Tracker-Request") != "1" or request.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
                return error("Same-origin request required", 403)
        if request.path != "/api/login" and not hmac.compare_digest(str(session.get("auth", "")), auth_tag):
            return error("Sign in required", 401)

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        if request.path.startswith("/api/"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(413)
    def too_large(_):
        return error("Request too large", 413)

    @app.post("/api/login")
    def login():
        data = request.get_json(silent=True)
        supplied = data.get("password") if isinstance(data, dict) else None
        if not isinstance(supplied, str) or len(supplied) > 1024:
            return error("Invalid password", 400)
        now = time.time()
        with database() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT failures,until FROM login_limit WHERE id=1").fetchone()
            if row["failures"] >= 5 and now < row["until"]:
                return error("Too many attempts. Try again in one minute.", 429)
            if not hmac.compare_digest(supplied.encode(), app.config["TRACKER_PASSWORD"].encode()):
                count = row["failures"] + 1 if now < row["until"] else 1
                conn.execute("UPDATE login_limit SET failures=?,until=? WHERE id=1", (count, now+60))
                return error("Incorrect password", 401)
            conn.execute("UPDATE login_limit SET failures=0,until=0 WHERE id=1")
        session.clear()
        session.permanent = True
        session["auth"] = auth_tag
        return jsonify(ok=True)

    @app.post("/api/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    @app.get("/api/sync")
    def read_sync():
        with database() as conn:
            conn.execute("BEGIN")
            return jsonify(snapshot(conn))

    @app.put("/api/sync")
    def write_sync():
        payload = request.get_json(silent=True)
        if not isinstance(payload, dict) or type(payload.get("revision")) is not int or not isinstance(payload.get("instance"), str):
            return error("Invalid synchronization request", 400)
        request_id = payload.get("request_id")
        if not isinstance(request_id, str) or not re.fullmatch(r"[a-f0-9]{32}", request_id):
            return error("Invalid request ID", 400)
        try:
            incoming = validate_state(payload.get("state"))
        except (ValueError, TypeError, OverflowError):
            return error("Invalid measurement snapshot", 400)
        digest = hashlib.sha256(json.dumps([payload["instance"], payload["revision"], incoming], sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        with database() as conn:
            conn.execute("BEGIN IMMEDIATE")
            current = snapshot(conn)
            receipt = conn.execute("SELECT digest,revision FROM sync_receipt WHERE request_id=?", (request_id,)).fetchone()
            if payload["instance"] == current["instance"] and receipt:
                # Previously acknowledged writes may use the old snapshot digest.
                legacy_retry = False
                if "notesVersion" not in payload["state"] and not any(e.get("note") for e in incoming["entries"]):
                    legacy = {k:v for k,v in incoming.items() if k != "notesVersion"}
                    candidates = [legacy]
                    if "goalHistory" not in payload["state"]:
                        candidates.append({k:v for k,v in legacy.items() if k not in ("goalPlanId","goalHistory")})
                    legacy_retry = any(hmac.compare_digest(receipt["digest"], hashlib.sha256(json.dumps([payload["instance"], payload["revision"], candidate], sort_keys=True, separators=(",", ":")).encode()).hexdigest()) for candidate in candidates)
                if not hmac.compare_digest(receipt["digest"], digest) and not legacy_retry:
                    return error("Request ID reused with different data", 400)
                return jsonify(instance=current["instance"], revision=receipt["revision"], state=incoming)
            if payload["instance"] != current["instance"] or payload["revision"] != current["revision"]:
                return jsonify(current), 409
            if "goalHistory" not in payload["state"] and (current["state"]["goalHistory"] or current["state"]["goalPlanId"] is not None):
                return error("Refresh the application before synchronizing goal history", 426)
            if "notesVersion" not in payload["state"] and (any(e.get("note") for e in current["state"]["entries"]) or any(e.get("note") for e in incoming["entries"])):
                return error("Refresh the application before synchronizing measurement notes", 426)
            if incoming != current["state"]:
                goals = incoming["goals"]
                conn.execute("UPDATE profile SET revision=revision+1,height=?,goal_weight=?,goal_fat=?,goal_waist=?,goal_date=?,goal_plan_id=?,goal_history=? WHERE id=1",
                             (incoming["height"], goals["weight"], goals["fat"], goals["waist"], goals["targetDate"], incoming["goalPlanId"], json.dumps(incoming["goalHistory"], separators=(",", ":"))))
                conn.execute("DELETE FROM measurement")
                conn.executemany("INSERT INTO measurement(date,weight,fat,waist,note) VALUES(:date,:weight,:fat,:waist,:note)", [{**row, "note": row.get("note", "")} for row in incoming["entries"]])
            result = snapshot(conn)
            conn.execute("INSERT INTO sync_receipt VALUES(?,?,?)", (request_id, digest, result["revision"]))
            return jsonify(result)

    @app.get("/health")
    def health():
        with database() as conn:
            conn.execute("SELECT revision FROM profile WHERE id=1").fetchone()
        return jsonify(status="ok")

    @app.get("/")
    @app.get("/index.html")
    @app.get("/nl.html")
    def index():
        return send_from_directory(static, "index.html", max_age=0)

    @app.get("/manifest.webmanifest")
    def manifest():
        return send_from_directory(static, "manifest.webmanifest", mimetype="application/manifest+json", max_age=0)

    @app.get("/sw.js")
    @app.get("/sync.js")
    @app.get("/i18n.js")
    @app.get("/goals.js")
    @app.get("/insights.js")
    def scripts():
        return send_from_directory(static, request.path[1:], mimetype="application/javascript", max_age=0)

    @app.get("/icons/<path:name>")
    def icons(name):
        return send_from_directory(static / "icons", name)

    return app


if __name__ == "__main__":
    from maintenance import acquire_database_lock, database_path
    with acquire_database_lock(database_path()):
        create_app().run(host="0.0.0.0", port=8080)
