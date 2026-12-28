import datetime as dt
import fcntl
import os
import sqlite3
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch
from zoneinfo import ZoneInfo

from backup import BackupSettings, backup_once, daily_files


class BackupTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.source = root / "data" / "tracker.sqlite3"
        self.source.parent.mkdir()
        self.directory = root / "backups"
        self.settings = BackupSettings(self.source, self.directory,
                                       ZoneInfo("Europe/Amsterdam"), dt.time(3), 2)
        self.writer = sqlite3.connect(self.source)
        self.addCleanup(self.writer.close)
        self.writer.executescript("""
            PRAGMA journal_mode=WAL;
            PRAGMA wal_autocheckpoint=0;
            CREATE TABLE profile(id INTEGER PRIMARY KEY, revision INTEGER);
            INSERT INTO profile VALUES(1,1);
            CREATE TABLE measurement(date TEXT, weight REAL, fat REAL, waist REAL);
            INSERT INTO measurement VALUES('2026-12-27',81,24,99);
        """)
        self.writer.commit()

    def local(self, day, hour=3, minute=0):
        return dt.datetime(2026, 12, day, hour, minute, tzinfo=self.settings.timezone)

    def verify(self, path, count):
        self.assertTrue(path.is_file())
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertFalse(Path(str(path)+"-wal").exists())
        self.assertFalse(Path(str(path)+"-shm").exists())
        with closing(sqlite3.connect(path.resolve().as_uri()+"?mode=ro", uri=True)) as conn:
            self.assertEqual(conn.execute("PRAGMA integrity_check").fetchall(), [("ok",)])
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM measurement").fetchone()[0], count)

    def test_schedule_retention_wal_and_manual(self):
        first = backup_once(self.settings, self.local(26, 1))
        self.assertEqual(first.name, "tracker-2026-12-26.sqlite3")
        self.verify(first, 1)
        self.assertIsNone(backup_once(self.settings, self.local(26, 3)))
        self.assertIsNone(backup_once(self.settings, self.local(27, 2, 59)))
        self.writer.execute("INSERT INTO measurement VALUES('2026-12-28',80,23,98)")
        self.writer.commit()
        self.writer.execute("INSERT INTO measurement VALUES('2026-12-29',79,23,98)")
        second = backup_once(self.settings, self.local(27, 3))
        self.verify(second, 2)  # includes committed WAL, not pending transaction
        self.writer.rollback()
        manual = backup_once(self.settings, self.local(27, 5), manual=True)
        self.verify(manual, 2)
        marker = self.directory / "unrelated.sqlite3"
        marker.touch()
        invalid = self.directory / "tracker-2026-02-31.sqlite3"
        invalid.touch()
        third = backup_once(self.settings, self.local(28, 12))
        self.verify(third, 2)
        self.assertFalse(first.exists())
        self.assertTrue(second.exists())
        self.assertTrue(manual.exists())
        self.assertTrue(marker.exists())
        self.assertTrue(invalid.exists())
        self.assertEqual(len(daily_files(self.directory)),2)

    def test_failure_does_not_prune_or_publish(self):
        first = backup_once(self.settings, self.local(26))
        second = backup_once(self.settings, self.local(27))
        with patch("backup.copy_database", side_effect=OSError("disk full")):
            with self.assertRaises(OSError):
                backup_once(self.settings, self.local(28))
        self.assertTrue(first.exists())
        self.assertTrue(second.exists())
        self.assertFalse((self.directory/"tracker-2026-12-28.sqlite3").exists())

    def test_missing_source_and_lock(self):
        self.directory.mkdir()
        lockpath = self.directory / ".tracker-backup.lock"
        with lockpath.open("wb") as lock:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.assertIsNone(backup_once(self.settings, self.local(28)))
            with self.assertRaises(RuntimeError):
                backup_once(self.settings, self.local(28), manual=True)
        missing = self.source.parent/"absent.sqlite3"
        broken = BackupSettings(missing,self.directory,self.settings.timezone,self.settings.at,2)
        with self.assertRaises(sqlite3.OperationalError):
            backup_once(broken,self.local(28))
        self.assertFalse(missing.exists())
        self.assertEqual(list(self.directory.glob(".tracker-backup-*.tmp*")),[])
        self.assertEqual(daily_files(self.directory),[])

    def test_timezone_and_configuration(self):
        with patch.dict(os.environ, {"TRACKER_BACKUP_TZ":"Europe/Amsterdam",
                                    "TRACKER_BACKUP_TIME":"03:00",
                                    "TRACKER_BACKUP_KEEP":"7"}):
            settings = BackupSettings.from_env()
            self.assertEqual(settings.keep,7)
            self.assertEqual(settings.at,dt.time(3))
        # Winter 02:00 UTC is 03:00 local; summer 01:00 UTC is 03:00 local.
        for month,utc_hour in [(1,2),(7,1)]:
            now = dt.datetime(2026,month,1,utc_hour,tzinfo=dt.timezone.utc)
            self.assertEqual(now.astimezone(settings.timezone).time(),dt.time(3))
        with patch.dict(os.environ, {"TRACKER_BACKUP_TIME":"25:00"}):
            with self.assertRaises(ValueError):
                BackupSettings.from_env()


if __name__ == "__main__":
    unittest.main()
