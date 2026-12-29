import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch

from app import create_app
from backup import copy_database
from maintenance import acquire_database_lock
from restore import inspect_and_reset, restore, sidecars


class RestoreTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.target = root / "data" / "tracker.sqlite3"
        self.target.parent.mkdir()
        self.backups = root / "backups"
        self.backups.mkdir()
        self.source = self.backups / "tracker-2026-12-27.sqlite3"
        self.config = dict(TESTING=True, SECRET_KEY="test-secret-for-restore-not-production-12345",
                           TRACKER_PASSWORD="test-long-password", DB_PATH=str(self.target),
                           SESSION_COOKIE_SECURE=False)
        self.app = create_app(self.config)
        with closing(sqlite3.connect(self.target)) as conn:
            conn.execute("INSERT INTO measurement(date,weight,fat,waist) VALUES('2026-12-27',81,24,99)")
            conn.execute("UPDATE profile SET revision=7,goal_weight=75")
            conn.execute("INSERT INTO passkey VALUES ('handle',X'01',X'02',0,'device','scope')")
            conn.execute("INSERT INTO sync_receipt VALUES('request','digest',7)")
            conn.commit()
        copy_database(self.target, self.source)
        with closing(sqlite3.connect(self.target)) as conn:
            conn.execute("INSERT INTO measurement(date,weight,fat,waist) VALUES('2026-12-28',80,23,98)")
            conn.execute("UPDATE profile SET revision=8")
            conn.commit()

    def snapshot(self, path):
        with closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)) as conn:
            return (conn.execute("SELECT instance,revision,goal_weight FROM profile").fetchone(),
                    conn.execute("SELECT date,weight FROM measurement ORDER BY date").fetchall(),
                    conn.execute("SELECT COUNT(*) FROM sync_receipt").fetchone()[0])

    def test_correct_restore_and_rescue(self):
        before = self.snapshot(self.target)
        original = self.source.read_bytes()
        count, rescue = restore(self.source, self.target, self.backups)
        self.assertEqual(count,1)
        self.assertEqual(self.source.read_bytes(),original)
        self.assertEqual(self.snapshot(rescue),before)
        profile, entries, receipts = self.snapshot(self.target)
        self.assertNotEqual(profile[0],before[0][0])
        self.assertEqual(profile[1:],(0,75))
        self.assertEqual(entries,[("2026-12-27",81)])
        self.assertEqual(receipts,0)
        self.assertEqual(inspect_and_reset(self.target),1)
        self.assertEqual(self.target.stat().st_mode & 0o777,0o600)
        # New Flask app accepts restored database and still uses configured auth.
        client = create_app(self.config).test_client()
        with closing(sqlite3.connect(self.target)) as conn:
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM passkey").fetchone()[0], 0)
        self.assertEqual(client.post("/api/login",json={"password":"test-long-password"},headers={"X-Tracker-Request":"1"}).status_code,200)
        remote = client.get("/api/sync").json
        self.assertEqual(remote["revision"],0)
        self.assertEqual(len(remote["state"]["entries"]),1)

    def test_rescue_includes_wal_after_unclean_shutdown(self):
        subprocess.run([sys.executable, "-c",
                        "import sqlite3,os,sys; c=sqlite3.connect(sys.argv[1]); "
                        "c.execute('PRAGMA journal_mode=WAL'); "
                        "c.execute('PRAGMA wal_autocheckpoint=0'); "
                        "c.execute(\"INSERT INTO measurement(date,weight,fat,waist) VALUES('2026-12-29',79,23,97)\"); "
                        "c.commit(); os._exit(0)", str(self.target)], check=True)
        self.assertTrue(Path(str(self.target)+"-wal").exists())
        count,rescue=restore(self.source,self.target,self.backups)
        self.assertEqual(count,1)
        self.assertEqual(len(self.snapshot(rescue)[1]),3)
        self.assertFalse(any(p.exists() for p in sidecars(self.target)))

    def test_invalid_backup_and_active_lock(self):
        before = self.snapshot(self.target)
        bad = self.backups/"invalid.sqlite3"
        bad.write_bytes(b"not a database")
        with self.assertRaises(sqlite3.DatabaseError):
            restore(bad,self.target,self.backups)
        with self.assertRaises(RuntimeError):
            with acquire_database_lock(self.target):
                restore(self.source,self.target,self.backups)
        self.assertEqual(self.snapshot(self.target),before)
        self.assertEqual(list(self.backups.glob("tracker-rescue-*")),[])

    def test_failed_publication_preserves_rescue(self):
        before = self.snapshot(self.target)
        replace = os.replace
        def fail_target(src,dst):
            if Path(dst)==self.target:
                raise OSError("test failure")
            return replace(src,dst)
        with patch("restore.os.replace",side_effect=fail_target):
            with self.assertRaises(OSError):
                restore(self.source,self.target,self.backups)
        self.assertEqual(self.snapshot(self.target),before)
        self.assertEqual(len(list(self.backups.glob("tracker-rescue-*.sqlite3"))),1)

    def test_corrupt_database_requires_explicit_quarantine(self):
        self.target.write_bytes(b"corrupt live database")
        with self.assertRaises(RuntimeError):
            restore(self.source,self.target,self.backups)
        self.assertEqual(self.target.read_bytes(),b"corrupt live database")
        fake_wal = Path(str(self.target)+"-wal")
        fake_wal.write_bytes(b"unreadable WAL")
        count,rescue=restore(self.source,self.target,self.backups,quarantine_current=True)
        self.assertEqual(count,1)
        self.assertEqual((rescue/self.target.name).read_bytes(),b"corrupt live database")
        self.assertEqual((rescue/fake_wal.name).read_bytes(),b"unreadable WAL")
        self.assertFalse(any(p.exists() for p in sidecars(self.target)))

    def test_missing_database_and_invalid_state(self):
        self.target.unlink()
        count,rescue=restore(self.source,self.target,self.backups)
        self.assertEqual(count,1)
        self.assertIsNone(rescue)
        invalid=self.backups/"invalid-values.sqlite3"
        copy_database(self.source,invalid)
        with closing(sqlite3.connect(invalid)) as conn:
            conn.execute("UPDATE measurement SET weight=-1")
            conn.commit()
        with self.assertRaises(ValueError):
            restore(invalid,self.target,self.backups)
        self.assertEqual(inspect_and_reset(self.target),1)


if __name__ == "__main__":
    unittest.main()
