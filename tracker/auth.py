"""Authentication and database-backed login throttling."""
import hmac
import time
from flask import jsonify, session
from .security import error, json_body

def start_session(auth_tag, handle=None):
    session.clear()
    session.permanent = True
    session["auth"] = auth_tag
    if handle:
        session["passkey"] = handle


def register_auth(app, database, auth_tag):
    def check_password(data):
        supplied = data.get("password") if isinstance(data, dict) else None
        if not isinstance(supplied, str) or len(supplied) > 1024:
            return error("Invalid password", 400)
        try:
            password_bytes = supplied.encode("utf-8")
        except UnicodeError:
            return error("Invalid password", 400)
        now = time.time()
        with database() as conn:
            conn.execute("BEGIN IMMEDIATE")
            row = conn.execute("SELECT failures,until FROM login_limit WHERE id=1").fetchone()
            if row["failures"] >= 5 and now < row["until"]:
                return error("Too many attempts. Try again in one minute.", 429)
            if not hmac.compare_digest(password_bytes, app.config["TRACKER_PASSWORD"].encode()):
                count = row["failures"] + 1 if now < row["until"] else 1
                conn.execute("UPDATE login_limit SET failures=?,until=? WHERE id=1", (count, now+60))
                return error("Incorrect password", 401)
            conn.execute("UPDATE login_limit SET failures=0,until=0 WHERE id=1")

    @app.post("/api/login")
    def login():
        failure = check_password(json_body())
        if failure:
            return failure
        start_session(auth_tag)
        return jsonify(ok=True)

    @app.post("/api/logout")
    def logout():
        session.clear()
        return jsonify(ok=True)

    return check_password
