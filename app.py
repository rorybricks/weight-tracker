"""Weight Tracker app factory and backward-compatible imports for restore tools."""
import hmac
from functools import partial
from flask import Flask
from tracker.config import configure, setting
from tracker.validation import number, validate_state
from tracker.database import database, initialize
from tracker.security import register_security
from tracker.auth import register_auth
from tracker.passkeys import register_passkeys
from tracker.sync import register_sync
from tracker.observability import register_observability
from tracker.web import register_web


def create_app(test_config=None):
    app = Flask(__name__, static_folder=None)
    configure(app, test_config)
    auth_tag = hmac.new(app.config["SECRET_KEY"].encode(), app.config["TRACKER_PASSWORD"].encode(), "sha256").hexdigest()
    initialize(app.config["DB_PATH"])
    db = partial(database, app.config["DB_PATH"])
    register_observability(app, db)
    register_security(app, auth_tag)
    check_password = register_auth(app, db, auth_tag)
    register_passkeys(app, db, auth_tag, check_password)
    register_sync(app, db)
    register_web(app)
    return app


if __name__ == "__main__":
    from maintenance import acquire_database_lock, database_path
    with acquire_database_lock(database_path()):
        create_app().run(host="0.0.0.0", port=8080)
