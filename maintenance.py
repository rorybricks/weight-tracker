"""Cooperative filesystem lock: a running tracker excludes offline restores."""
import fcntl
import os
from pathlib import Path


def database_path():
    return Path(os.environ.get("TRACKER_DB", "/data/tracker.sqlite3"))


def acquire_database_lock(path, exclusive=False):
    path = Path(path).resolve()
    fd = os.open(path.parent / ("." + path.name + ".maintenance.lock"),
                 os.O_RDWR | os.O_CREAT, 0o600)
    handle = os.fdopen(fd, "r+b")
    try:
        fcntl.flock(handle, (fcntl.LOCK_EX if exclusive else fcntl.LOCK_SH) | fcntl.LOCK_NB)
    except BlockingIOError:
        handle.close()
        raise RuntimeError("Database is in use or a restore is running. Stop all tracker processes before restoring.") from None
    except BaseException:
        handle.close()
        raise
    return handle
