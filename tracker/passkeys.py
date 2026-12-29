"""Single-profile, discoverable WebAuthn credentials for server synchronization."""
import hashlib
import hmac
import json
import secrets
import time
from urllib.parse import urlsplit

from flask import jsonify, request, session
from webauthn import (generate_authentication_options, generate_registration_options,
                      verify_authentication_response, verify_registration_response,
                      options_to_json, base64url_to_bytes)
from webauthn.helpers import bytes_to_base64url, parse_authentication_credential_json
from webauthn.helpers.structs import (AuthenticatorSelectionCriteria, PublicKeyCredentialDescriptor,
                                      ResidentKeyRequirement, UserVerificationRequirement)

from .auth import start_session
from .security import error, json_body

TTL = 120
LIMIT = 16


def register_passkeys(app, database, auth_tag, check_password):
    origin = app.config["TRACKER_ORIGIN"]
    url = urlsplit(origin)
    rp = url.hostname
    enabled = bool(rp and (url.scheme == "https" or
                           (rp == "localhost" and not app.config["SESSION_COOKIE_SECURE"])))
    app.config["PASSKEYS_ENABLED"] = enabled
    # Invalidate credentials on password, signing-secret or site changes.
    scope = hmac.new(auth_tag.encode(), ("passkeys:" + origin).encode(), hashlib.sha256).hexdigest()

    @app.before_request
    def guard_passkeys():
        if not request.path.startswith("/api/"):
            return
        if "passkey" in session and request.endpoint != "login":
            with database() as db:
                active = db.execute("SELECT 1 FROM passkey WHERE handle=? AND scope=?",
                                    (session["passkey"], scope)).fetchone()
            if not active:
                session.clear()
                return error("Sign in required", 401)
        if request.path.startswith("/api/passkeys/"):
            if not enabled:
                return error("Passkeys unavailable", 403)
            if request.method == "POST" and request.headers.get("Origin") != origin:
                return error("Same-origin request required", 403)
            if request.content_length and request.content_length > 65536:
                return error("Request too large", 413)
            if app.config["MAINTENANCE_MODE"]:
                return error("Maintenance mode", 503)

    def options(kind, value, label=None):
        # The signed session binds the ceremony to this browser. Only successful
        # ceremonies write to SQLite, so public option requests cannot fill it.
        session["ceremony"] = dict(kind=kind, challenge=bytes_to_base64url(value.challenge),
                                   expires=int(time.time()) + TTL, scope=scope, label=label)
        if kind == "register":
            session["ceremony"]["instance"] = value.user.id.decode()
        return jsonify(json.loads(options_to_json(value)))

    def finish(kind):
        pending = session.pop("ceremony", None)
        if (not pending or pending["kind"] != kind or pending["scope"] != scope
                or pending["expires"] <= time.time()):
            return None, None
        return pending, dict(expected_challenge=base64url_to_bytes(pending["challenge"]),
                             expected_rp_id=rp, expected_origin=origin, require_user_verification=True)

    def consume(db, pending):
        # A signed cookie can be replayed. Claim the nonce in the same transaction
        # as the credential write, including for authenticators with zero counters.
        now = int(time.time())
        db.execute("DELETE FROM used_challenge WHERE expires<=?", (now,))
        return pending["expires"] > now and db.execute(
            "INSERT OR IGNORE INTO used_challenge VALUES (?,?)",
            (pending["challenge"], pending["expires"])).rowcount == 1

    def user_id(db):
        return db.execute("SELECT instance FROM profile WHERE id=1").fetchone()[0].encode()

    @app.get("/api/passkeys/list")
    def passkey_list():
        with database() as db:
            rows = db.execute("SELECT handle,label FROM passkey WHERE scope=? ORDER BY rowid", (scope,))
            return jsonify(keys=[dict(row) for row in rows])

    @app.post("/api/passkeys/register/options")
    def passkey_register_options():
        data = json_body()
        failure = check_password(data)
        if failure:
            return failure
        label = data.get("label")
        if not isinstance(label, str) or not label.strip() or len(label) > 48 or not label.isprintable():
            return error("Invalid passkey name", 400)
        with database() as db:
            existing = [PublicKeyCredentialDescriptor(id=row[0]) for row in
                        db.execute("SELECT credential FROM passkey WHERE scope=?", (scope,))]
            if len(existing) >= LIMIT:
                return error("Passkey limit reached", 409)
            value = generate_registration_options(
                rp_id=rp, rp_name="Weight Tracker", user_name="Weight Tracker",
                user_id=user_id(db), exclude_credentials=existing, timeout=TTL*1000,
                authenticator_selection=AuthenticatorSelectionCriteria(
                    resident_key=ResidentKeyRequirement.REQUIRED, require_resident_key=True,
                    user_verification=UserVerificationRequirement.REQUIRED))
        return options("register", value, label.strip())

    @app.post("/api/passkeys/register/finish")
    def passkey_register_finish():
        pending, expected = finish("register")
        if not expected:
            return error("Passkey request expired", 400)
        try:
            result = verify_registration_response(credential=json_body(), **expected)
        except Exception:
            # Untrusted attestation decoders may raise multiple exception types.
            return error("Passkey registration failed", 400)
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            if pending["instance"] != user_id(db).decode() or not consume(db, pending):
                return error("Passkey request expired", 400)
            db.execute("DELETE FROM passkey WHERE scope!=?", (scope,))
            if db.execute("SELECT count(*) FROM passkey").fetchone()[0] >= LIMIT:
                return error("Passkey limit reached", 409)
            added = db.execute("INSERT OR IGNORE INTO passkey VALUES (?,?,?,?,?,?)",
                               (secrets.token_hex(16), result.credential_id, result.credential_public_key,
                                result.sign_count, pending["label"], scope))
            if not added.rowcount:
                return error("Passkey already registered", 409)
        return jsonify(ok=True)

    @app.post("/api/passkeys/login/options")
    def passkey_login_options():
        return options("login", generate_authentication_options(
            rp_id=rp, timeout=TTL*1000, user_verification=UserVerificationRequirement.REQUIRED))

    @app.post("/api/passkeys/login/finish")
    def passkey_login_finish():
        pending, expected = finish("login")
        if not expected:
            return error("Passkey request expired", 400)
        try:
            credential = parse_authentication_credential_json(json_body())
        except Exception:
            return error("Passkey sign-in failed", 401)
        with database() as db:
            row = db.execute("SELECT * FROM passkey WHERE credential=? AND scope=?",
                             (credential.raw_id, scope)).fetchone()
            if not row or credential.response.user_handle != user_id(db):
                return error("Passkey sign-in failed", 401)
        try:
            result = verify_authentication_response(
                credential=credential, credential_public_key=row["public_key"],
                credential_current_sign_count=row["counter"], **expected)
        except Exception:
            return error("Passkey sign-in failed", 401)
        with database() as db:
            db.execute("BEGIN IMMEDIATE")
            if not consume(db, pending) or not db.execute(
                    "UPDATE passkey SET counter=? WHERE handle=? AND counter=?",
                    (result.new_sign_count, row["handle"], row["counter"])).rowcount:
                return error("Passkey sign-in failed", 401)
        start_session(auth_tag, row["handle"])
        return jsonify(ok=True)

    @app.post("/api/passkeys/remove")
    def passkey_remove():
        data = json_body()
        failure = check_password(data)
        if failure:
            return failure
        handle = data.get("handle")
        if not isinstance(handle, str) or len(handle) != 32 or not handle.isascii():
            return error("Invalid passkey", 400)
        with database() as db:
            db.execute("DELETE FROM passkey WHERE handle=? AND scope=?", (handle, scope))
        start_session(auth_tag)
        return jsonify(ok=True)
