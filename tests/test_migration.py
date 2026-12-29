"""Upgrade a pre-notes database twice, preserving its user data and sync state."""
import sqlite3
import tempfile
import unittest
from pathlib import Path

from tracker.database import database, initialize, snapshot


class MigrationTest(unittest.TestCase):
    def test_legacy_upgrade_is_lossless_and_repeatable(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory) / "legacy.sqlite3"
            db = sqlite3.connect(path)
            try:
                db.executescript("""
                    CREATE TABLE profile (id INTEGER PRIMARY KEY, instance TEXT,
                        revision INTEGER, height REAL, goal_weight REAL, goal_fat REAL, goal_waist REAL);
                    CREATE TABLE measurement (date TEXT PRIMARY KEY, weight REAL, fat REAL, waist REAL);
                    INSERT INTO profile VALUES (1,'legacy',17,175,72,19,85);
                    INSERT INTO measurement VALUES ('2024-02-29',78.5,NULL,89);
                    INSERT INTO measurement VALUES ('2024-03-01',78.2,21,NULL);
                """)
            finally:
                db.close()
            for attempt in range(2):
                initialize(path)
                with database(path) as db:
                    self.assertEqual(db.execute("PRAGMA integrity_check").fetchone()[0], "ok")
                    current = snapshot(db)
                    self.assertEqual(current["revision"], 17)
                    self.assertEqual(current["instance"], "legacy")
                    state = current["state"]
                    self.assertEqual(state["height"], 175)
                    self.assertEqual(state["goals"], dict(weight=72, fat=19, waist=85, targetDate=None))
                    self.assertEqual(state["goalHistory"], [])
                    self.assertEqual(state["entries"][0], dict(date="2024-02-29", weight=78.5, fat=None, waist=89))
                    second = dict(date="2024-03-01", weight=78.2, fat=21, waist=None)
                    if attempt:
                        second["note"] = "retained"
                    self.assertEqual(state["entries"][1:], [second])
                    db.execute("UPDATE measurement SET note='retained' WHERE date='2024-03-01'")
