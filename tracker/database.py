"""SQLite connections, backward-compatible migrations and snapshots."""
import json
import fcntl
import os
import secrets
import sqlite3
from pathlib import Path
from contextlib import contextmanager

@contextmanager
def database(path):
    conn = sqlite3.connect(Path(path).resolve().as_uri() + "?mode=rw", uri=True, timeout=10)
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()



def initialize(path):
    # Gunicorn workers can initialize at the same time. Serialize the WAL
    # switch and schema migration across processes using a separate lock.
    path = Path(path).resolve()
    fd = os.open(path.parent / ("." + path.name + ".init.lock"),
                 os.O_RDWR | os.O_CREAT, 0o600)
    with os.fdopen(fd, "r+b") as lock:
        fcntl.flock(lock.fileno(), fcntl.LOCK_EX)
        _initialize_locked(path)


def _initialize_locked(path):
    # New databases are private even outside the container. Existing files are unchanged.
    try:
        fd = os.open(path, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    except FileExistsError:
        pass
    else:
        os.close(fd)
    with database(path) as conn:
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
            CREATE TABLE IF NOT EXISTS passkey (
              handle TEXT PRIMARY KEY, credential BLOB UNIQUE NOT NULL, public_key BLOB NOT NULL,
              counter INTEGER NOT NULL, label TEXT NOT NULL, scope TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS used_challenge (
              challenge TEXT PRIMARY KEY, expires INTEGER NOT NULL);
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

