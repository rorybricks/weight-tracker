"""Same-origin authentication guard and response security policies."""
import hmac
from flask import jsonify, request, session

CSP = (
    "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
    "img-src 'self' data:; connect-src 'self'; manifest-src 'self'; "
    "worker-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; "
    "frame-ancestors 'none'; form-action 'self'"
)


def error(message, code):
    return jsonify(error=message), code


def json_body():
    try:
        return request.get_json(silent=True)
    except (ValueError, RecursionError, UnicodeError):
        return None


def register_security(app, auth_tag):
    @app.before_request
    def api_guard():
        if not request.path.startswith("/api/"):
            return None
        if request.method not in ("GET", "HEAD"):
            origin = request.headers.get("Origin")
            configured = app.config["TRACKER_ORIGIN"]
            if (request.headers.get("X-Tracker-Request") != "1" or
                request.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site") or
                origin == "null" or (configured and origin is not None and origin != configured)):
                return error("Same-origin request required", 403)
        if request.endpoint in {"login", "passkey_login_options", "passkey_login_finish"}:
            return None
        if not hmac.compare_digest(str(session.get("auth", "")), auth_tag):
            return error("Sign in required", 401)

    @app.after_request
    def headers(response):
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "no-referrer"
        response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
        response.headers["Content-Security-Policy"] = CSP
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if app.config["TRACKER_HSTS"]:
            response.headers["Strict-Transport-Security"] = "max-age=31536000"
        if request.path.startswith("/api/") or request.path in ("/health", "/ready", "/live"):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(413)
    def too_large(_):
        return error("Request too large", 413)
