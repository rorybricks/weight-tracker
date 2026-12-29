"""Application configuration. Never include secret values in logs/errors."""
import datetime as dt
import os
from pathlib import Path
from urllib.parse import urlsplit


def setting(name):
    path = os.environ.get(name + "_FILE")
    return Path(path).read_text().rstrip("\r\n") if path else os.environ.get(name, "")


def configure(app, test_config=None):
    app.config.update(
        SECRET_KEY=setting("TRACKER_SECRET"), TRACKER_PASSWORD=setting("TRACKER_PASSWORD"),
        DB_PATH=os.environ.get("TRACKER_DB", "/data/tracker.sqlite3"),
        SESSION_COOKIE_NAME="weight_tracker_session",
        SESSION_COOKIE_HTTPONLY=True, SESSION_COOKIE_SAMESITE="Strict",
        SESSION_COOKIE_SECURE=os.environ.get("TRACKER_INSECURE_HTTP") != "1",
        PERMANENT_SESSION_LIFETIME=dt.timedelta(days=30),
        MAX_CONTENT_LENGTH=4 * 1024 * 1024,
        MAINTENANCE_MODE=os.environ.get("TRACKER_MAINTENANCE") == "1",
        TRACKER_ORIGIN=os.environ.get("TRACKER_ORIGIN", "").rstrip("/"),
        TRUSTED_HOSTS=[h.strip() for h in os.environ.get("TRACKER_TRUSTED_HOSTS", "").split(",") if h.strip()] or None,
        TRACKER_HSTS=os.environ.get("TRACKER_HSTS") == "1",
        TRACKER_REQUEST_LOG=os.environ.get("TRACKER_REQUEST_LOG", "1") != "0",
        BACKUP_ENABLED=os.environ.get("TRACKER_BACKUP_ENABLED", "1") == "1",
        BACKUP_DIR=os.environ.get("TRACKER_BACKUP_DIR", "/backups"),
    )
    if test_config:
        app.config.update(test_config)
    if len(app.config["SECRET_KEY"]) < 32 or len(app.config["TRACKER_PASSWORD"]) < 12:
        raise RuntimeError("Set TRACKER_SECRET (32+ characters) and TRACKER_PASSWORD (12+ characters), or their _FILE variants.")
    origin = app.config["TRACKER_ORIGIN"]
    if origin:
        try:
            url = urlsplit(origin)
            valid = url.scheme in ("https", "http") and url.hostname and url.port != 0 and not (url.username or url.password or url.path or url.query or url.fragment) and origin == f"{url.scheme}://{url.netloc}"
        except ValueError:
            valid = False
        if not valid:
            raise RuntimeError("TRACKER_ORIGIN must be an HTTP(S) origin without a path, query, credentials or fragment.")
    if app.config["TRACKER_HSTS"] and not app.config["SESSION_COOKIE_SECURE"]:
        raise RuntimeError("TRACKER_HSTS requires secure cookies (do not use TRACKER_INSECURE_HTTP).")
