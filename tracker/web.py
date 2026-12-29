"""Allowlisted public PWA assets. Private measurements exist only in the API."""
from pathlib import Path
from flask import Response, request, send_from_directory
from tracker import VERSION

STATIC = Path(__file__).resolve().parent.parent / "static"
SCRIPTS = ("sync.js", "passkeys.js", "i18n.js", "goals.js", "insights.js", "preferences.js", "tracker-state.js", "tracker-views.js", "tracker-chart.js", "tracker.js", "indicators.js", "dashboard.js", "pwa.js", "diagnostics.js", "advanced.js", "advanced-ui.js", "pdf-chinese.js", "report-pdf.js")


def register_web(app):
    # Include the release in the cached shell even before login or while offline.
    def versioned(name, mimetype):
        body = (STATIC / name).read_bytes().replace(b"__TRACKER_VERSION__", VERSION.encode())
        body = body.replace(b"__PASSKEYS__", b"on" if app.config["PASSKEYS_ENABLED"] else b"off")
        response = Response(body, mimetype=mimetype)
        response.cache_control.no_cache = True
        response.add_etag()
        return response.make_conditional(request)

    @app.get("/sw.js")
    def worker():
        return versioned("sw.js", "application/javascript")

    @app.get("/")
    @app.get("/index.html")
    @app.get("/nl.html")
    def index():
        return versioned("index.html", "text/html")

    @app.get("/manifest.webmanifest")
    def manifest():
        return send_from_directory(STATIC, "manifest.webmanifest", mimetype="application/manifest+json", max_age=0)

    def scripts():
        return send_from_directory(STATIC, request.path[1:], mimetype="application/javascript", max_age=0)

    for name in SCRIPTS:
        app.add_url_rule("/" + name, endpoint="asset_" + name, view_func=scripts, methods=["GET"])

    @app.get("/styles.css")
    def stylesheet():
        return send_from_directory(STATIC, "styles.css", mimetype="text/css", max_age=0)

    @app.get("/icons/<path:name>")
    def icons(name):
        return send_from_directory(STATIC / "icons", name)
