"""Private, atomic SQLite backups. Uses only Python's standard library."""
import argparse
import datetime as dt
import fcntl
import logging
import os
import re
import sqlite3
import tempfile
import threading
import time
from contextlib import closing
from dataclasses import dataclass
from pathlib import Path
from zoneinfo import ZoneInfo

LOG = logging.getLogger("gunicorn.error")
DAILY_NAME = re.compile(r"tracker-(\d{4}-\d{2}-\d{2})\.sqlite3\Z")


@dataclass(frozen=True)
class BackupSettings:
    source: Path
    directory: Path
    timezone: ZoneInfo
    at: dt.time
    keep: int

    @classmethod
    def from_env(cls):
        clock = os.environ.get("TRACKER_BACKUP_TIME", "03:00")
        if not re.fullmatch(r"(?:[01]\d|2[0-3]):[0-5]\d", clock):
            raise ValueError("TRACKER_BACKUP_TIME must be HH:MM (24-hour)")
        keep = int(os.environ.get("TRACKER_BACKUP_KEEP", "30"))
        if not 1 <= keep <= 3650:
            raise ValueError("TRACKER_BACKUP_KEEP must be 1–3650")
        return cls(
            Path(os.environ.get("TRACKER_DB", "/data/tracker.sqlite3")),
            Path(os.environ.get("TRACKER_BACKUP_DIR", "/backups")),
            ZoneInfo(os.environ.get("TRACKER_BACKUP_TZ", "Europe/Amsterdam")),
            dt.time.fromisoformat(clock),
            keep,
        )


def daily_files(directory):
    items = []
    for path in directory.iterdir():
        match = DAILY_NAME.fullmatch(path.name)
        if not match or path.is_symlink() or not path.is_file():
            continue
        try:
            date = dt.date.fromisoformat(match[1])
        except ValueError:
            continue
        items.append((date, path))
    return sorted(items, reverse=True)


def sync_directory(directory):
    fd = os.open(directory, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def copy_database(source, destination):
    """Make a standalone, verified snapshot; publish only after success."""
    fd, name = tempfile.mkstemp(prefix=".tracker-backup-", suffix=".tmp",
                                dir=destination.parent)
    os.close(fd)
    temp = Path(name)
    deadline = time.monotonic() + 120

    def progress(_status, _remaining, _total):
        if time.monotonic() > deadline:
            raise TimeoutError("SQLite backup did not finish in 120 seconds")

    try:
        # mode=ro prevents an absent source from becoming a new empty database.
        with closing(sqlite3.connect(source.resolve().as_uri() + "?mode=ro",
                                     uri=True, timeout=5)) as src:
            with closing(sqlite3.connect(temp, timeout=5)) as dst:
                src.backup(dst, pages=128, progress=progress, sleep=0.1)
                # The snapshot must be usable without any WAL or SHM sidecar.
                mode = dst.execute("PRAGMA journal_mode=DELETE").fetchone()[0]
                if mode.lower() != "delete":
                    raise RuntimeError("Could not make a standalone backup")
                if dst.execute("PRAGMA integrity_check").fetchall() != [("ok",)]:
                    raise RuntimeError("SQLite backup integrity check failed")
                if dst.execute("SELECT revision FROM profile WHERE id=1").fetchone() is None:
                    raise RuntimeError("Backup is missing the tracker profile")
                dst.execute("SELECT date,weight,fat,waist FROM measurement LIMIT 1")
        os.chmod(temp, 0o600)
        with temp.open("rb") as stream:
            os.fsync(stream.fileno())
        os.replace(temp, destination)
        sync_directory(destination.parent)
    finally:
        for path in (temp, Path(str(temp)+"-journal"), Path(str(temp)+"-wal"),
                     Path(str(temp)+"-shm")):
            path.unlink(missing_ok=True)


def backup_once(settings, now=None, manual=False):
    """One daily snapshot per local date. Use a cross-process file lock."""
    directory = settings.directory.resolve()
    if directory == settings.source.resolve().parent:
        raise ValueError("Backup directory must differ from the database directory")
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    fd = os.open(directory / ".tracker-backup.lock", os.O_CREAT | os.O_RDWR, 0o600)
    with os.fdopen(fd, "wb") as lock:
        try:
            fcntl.flock(lock.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            if manual:
                raise RuntimeError("Another backup is running; retry shortly")
            return None
        # A previous worker may have died before publishing its temporary file.
        for path in directory.glob(".tracker-backup-*.tmp*"):
            if path.is_file() and not path.is_symlink():
                path.unlink()
        local = (now or dt.datetime.now(dt.timezone.utc)).astimezone(settings.timezone)
        today = directory / f"tracker-{local.date().isoformat()}.sqlite3"
        if manual:
            timestamp = local.astimezone(dt.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
            target = directory / f"tracker-manual-{timestamp}.sqlite3"
        else:
            existing = daily_files(directory)
            if today.exists():
                return None
            # Initial snapshot immediately; after that, wait until the daily time.
            if existing and local.time() < settings.at:
                return None
            target = today
        copy_database(settings.source, target)
        LOG.info("SQLite backup completed: %s (%d bytes)", target.name, target.stat().st_size)
        if not manual:
            # Prune only recognized daily snapshots, and only after a new success.
            for _, path in daily_files(directory)[settings.keep:]:
                path.unlink()
                LOG.info("Removed old daily SQLite backup: %s", path.name)
            sync_directory(directory)
        return target


def start_scheduler():
    """Called after Gunicorn forks/initializes each worker."""
    enabled = os.environ.get("TRACKER_BACKUP_ENABLED", "1")
    if enabled == "0":
        return
    if enabled != "1":
        raise ValueError("TRACKER_BACKUP_ENABLED must be 0 or 1")
    settings = BackupSettings.from_env()

    def loop():
        while True:
            try:
                backup_once(settings)
            except Exception:
                LOG.exception("SQLite automatic backup failed; will retry in 60 seconds")
            time.sleep(60)

    threading.Thread(target=loop, name="sqlite-backup", daemon=True).start()


def main():
    parser = argparse.ArgumentParser(description="Create a verified SQLite snapshot")
    parser.add_argument("--now", action="store_true", required=True,
                        help="Create a fresh manual snapshot without replacing daily backups")
    parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    # Gunicorn's logger is not configured in this standalone invocation.
    from maintenance import acquire_database_lock
    settings = BackupSettings.from_env()
    with acquire_database_lock(settings.source):
        path = backup_once(settings, manual=True)
    print(path)


if __name__ == "__main__":
    main()
