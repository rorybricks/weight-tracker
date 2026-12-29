"""Allowlisted public PWA assets. Private measurements exist only in the API."""
from pathlib import Path
from flask import request, send_from_directory

STATIC = Path(__file__).resolve().parent.parent / "static"
SCRIPTS = ("sw.js", "sync.js", "i18n.js", "goals.js", "insights.js", "preferences.js", "tracker-state.js", "tracker-views.js", "tracker-chart.js", "tracker.js", "pwa.js", "diagnostics.js", "advanced.js", "advanced-ui.js", "report-pdf.js")


def register_web(app):
    @app.get("/")
    @app.get("/index.html")
    @app.get("/nl.html")
    def index():
        return send_from_directory(STATIC, "index.html", max_age=0)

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
