"""Privacy-conscious access logs, liveness, readiness and authenticated diagnostics."""
import datetime as dt
import json
import logging
import os
import secrets
import sqlite3
import time
from pathlib import Path
from flask import g, jsonify, request
from backup import daily_files
from . import VERSION

LOG = logging.getLogger("tracker.requests")


def configure_logger():
    if not LOG.handlers:
        handler = logging.StreamHandler()
        handler.setFormatter(logging.Formatter("%(message)s"))
        LOG.addHandler(handler)
    LOG.setLevel(logging.INFO)
    LOG.propagate = False


def event(name, **fields):
    # Only explicitly selected operational fields are emitted. Never log bodies,
    # URL query strings, raw request paths, cookies, headers or patient data.
    LOG.info(json.dumps({"timestamp": dt.datetime.now(dt.timezone.utc).isoformat(),
                         "event": name, **fields}, separators=(",", ":")))


def backup_status(app):
    if not app.config["BACKUP_ENABLED"]:
        return {"enabled": False, "state": "disabled", "last_daily_date": None}
    try:
        files = daily_files(Path(app.config["BACKUP_DIR"]))
    except FileNotFoundError:
        return {"enabled": True, "state": "not_created", "last_daily_date": None}
    except OSError:
        return {"enabled": True, "state": "unavailable", "last_daily_date": None}
    return {"enabled": True, "state": "available" if files else "not_created",
            "last_daily_date": files[0][0].isoformat() if files else None}


def register_observability(app, database):
    configure_logger()
    if app.config["TRACKER_REQUEST_LOG"]:
        event("startup", version=VERSION, maintenance=app.config["MAINTENANCE_MODE"], backup_enabled=app.config["BACKUP_ENABLED"])

    @app.before_request
    def begin_request():
        # Always server-generated; never reflect an untrusted request ID in logs.
        g.request_id = secrets.token_hex(16)
        g.request_started = time.monotonic()

    @app.after_request
    def record_request(response):
        rid = getattr(g, "request_id", None)
        if rid:
            response.headers["X-Request-ID"] = rid
            if app.config["TRACKER_REQUEST_LOG"]:
                event("http_request", request_id=rid,
                      method=request.method if request.method in ("GET","HEAD","POST","PUT","OPTIONS","DELETE","PATCH") else "OTHER",
                      route=request.url_rule.rule if request.url_rule else "unmatched",
                      status=response.status_code,
                      duration_ms=round((time.monotonic()-g.request_started)*1000, 2))
        return response

    def database_ready():
        try:
            with database() as conn:
                return conn.execute("SELECT revision FROM profile WHERE id=1").fetchone() is not None
        except sqlite3.Error:
            return False

    @app.get("/live")
    def live():
        return jsonify(status="ok")

    @app.get("/ready")
    @app.get("/health")
    def ready():
        if not database_ready():
            return jsonify(status="unavailable"), 503
        return jsonify(status="ok")

    @app.get("/api/status")
    def status():
        ready = database_ready()
        return jsonify(version=VERSION, commit=os.getenv("TRACKER_COMMIT"),
                       built=os.getenv("TRACKER_BUILD_DATE"), database="ready" if ready else "unavailable",
                       maintenance=app.config["MAINTENANCE_MODE"],
                       backup=backup_status(app)), 200 if ready else 503

    # A DB operation failure should not send SQLite exception details back to a
    # client. Existing offline retry logic handles the generic failure.
    @app.errorhandler(sqlite3.Error)
    def database_failure(_):
        event("database_error", request_id=getattr(g, "request_id", None),
              route=request.url_rule.rule if request.url_rule else "unmatched")
        return jsonify(error="Database unavailable"), 503
