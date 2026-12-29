"""Offline recovery of a Weight Tracker SQLite snapshot."""
import argparse
import datetime as dt
import json
import os
import secrets
import shutil
import sqlite3
import sys
import tempfile
from contextlib import closing
from pathlib import Path

from app import validate_state
from backup import copy_database, sync_directory
from maintenance import acquire_database_lock, database_path


def sidecars(path):
    return [Path(str(path) + suffix) for suffix in ("-wal", "-shm", "-journal")]


def inspect_and_reset(path, reset=False):
    """Check integrity, schema and tracker values; optionally start a new sync history."""
    uri = path.resolve().as_uri() + ("?mode=rw" if reset else "?mode=ro")
    with closing(sqlite3.connect(uri, uri=True, timeout=5)) as conn:
        conn.row_factory = sqlite3.Row
        if [tuple(row) for row in conn.execute("PRAGMA integrity_check")] != [("ok",)]:
            raise ValueError("Database integrity check failed")
        profile = conn.execute("SELECT * FROM profile").fetchall()
        if len(profile) != 1 or profile[0]["id"] != 1:
            raise ValueError("Backup must contain exactly one tracker profile")
        p = profile[0]
        if not isinstance(p["instance"], str) or not p["instance"] or type(p["revision"]) is not int or p["revision"] < 0:
            raise ValueError("Invalid synchronization metadata")
        note_column = ",note" if "note" in {row[1] for row in conn.execute("PRAGMA table_info(measurement)")} else ""
        entries = [dict(row) for row in conn.execute("SELECT date,weight,fat,waist"+note_column+" FROM measurement ORDER BY date")]
        validate_state(dict(version=1, height=p["height"],
                            goals=dict(weight=p["goal_weight"], fat=p["goal_fat"], waist=p["goal_waist"], targetDate=p["goal_date"] if "goal_date" in p.keys() else None), goalPlanId=p["goal_plan_id"] if "goal_plan_id" in p.keys() else None, goalHistory=json.loads(p["goal_history"]) if "goal_history" in p.keys() else [], entries=entries))
        # Verify the remaining required tables/columns before touching the live DB.
        conn.execute("SELECT request_id,digest,revision FROM sync_receipt LIMIT 1")
        conn.execute("SELECT id,failures,until FROM login_limit LIMIT 1")
        if reset:
            if conn.execute("PRAGMA journal_mode=DELETE").fetchone()[0].lower() != "delete":
                raise RuntimeError("Could not make restored database standalone")
            with conn:
                conn.execute("UPDATE profile SET instance=?, revision=0 WHERE id=1", (secrets.token_hex(16),))
                # Restoring a historical snapshot must never revive revoked keys.
                conn.execute("DROP TABLE IF EXISTS passkey")
                conn.execute("DROP TABLE IF EXISTS used_challenge")
                conn.execute("DELETE FROM sync_receipt")
                conn.execute("DELETE FROM login_limit")
                conn.execute("INSERT INTO login_limit VALUES(1,0,0)")
            if [tuple(row) for row in conn.execute("PRAGMA integrity_check")] != [("ok",)]:
                raise RuntimeError("Restored database failed integrity check")
        return len(entries)


def raw_rescue(target, directory):
    """Preserve the exact offline files of an unreadable database; never silently discard WAL."""
    rescue = directory / ("tracker-quarantine-" + secrets.token_hex(8))
    rescue.mkdir(mode=0o700)
    for source in [target, *sidecars(target)]:
        if source.exists():
            dest = rescue / source.name
            with source.open("rb") as src, dest.open("xb") as dst:
                os.chmod(dest, 0o600)
                shutil.copyfileobj(src, dst)
                dst.flush()
                os.fsync(dst.fileno())
    sync_directory(rescue)
    sync_directory(directory)
    return rescue


def restore(source, target, rescue_dir, quarantine_current=False):
    source, target, rescue_dir = map(lambda value: Path(value).resolve(), (source,target,rescue_dir))
    if source == target or (target.exists() and source.samefile(target)):
        raise ValueError("Backup and live database must be different files")
    if not source.is_file():
        raise FileNotFoundError(f"Backup not found: {source}")
    if any(p.exists() for p in sidecars(source)):
        raise ValueError("Backup has SQLite sidecars; use a standalone snapshot from backup.py")
    if rescue_dir == target.parent:
        raise ValueError("Rescue directory must differ from the live database directory")
    with acquire_database_lock(target, exclusive=True):
        # Stage on the target filesystem, so publication is an atomic rename.
        fd, name = tempfile.mkstemp(prefix=".tracker-restore-", suffix=".tmp", dir=target.parent)
        os.close(fd)
        staged = Path(name)
        rescue = None
        try:
            copy_database(source, staged)
            count = inspect_and_reset(staged, reset=True)
            if target.exists() or any(p.exists() for p in sidecars(target)):
                rescue_dir.mkdir(mode=0o700, parents=True, exist_ok=True)
                if quarantine_current:
                    # Only use this after explicitly confirming an unreadable current DB.
                    rescue = raw_rescue(target, rescue_dir)
                    print(f"Raw rescue files saved: {rescue}", flush=True)
                    for path in sidecars(target):
                        path.unlink(missing_ok=True)
                else:
                    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
                    rescue = rescue_dir / f"tracker-rescue-{stamp}-{secrets.token_hex(4)}.sqlite3"
                    try:
                        copy_database(target, rescue)
                    except (sqlite3.Error, OSError, RuntimeError) as exc:
                        raise RuntimeError("Current database could not be backed up. No replacement was made. If it is corrupt, retry with --quarantine-current to preserve the raw files first.") from exc
                    print(f"Pre-restore rescue snapshot: {rescue}", flush=True)
                    # Consolidate old WAL before replacement. SQLite removes its own
                    # sidecars; never unlink a live WAL to force this operation.
                    with closing(sqlite3.connect(target.as_uri()+"?mode=rw", uri=True, timeout=5)) as conn:
                        busy, _, _ = conn.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchone()
                        if busy or conn.execute("PRAGMA journal_mode=DELETE").fetchone()[0].lower() != "delete":
                            raise RuntimeError("Could not checkpoint current database. Ensure all writers are stopped.")
                    if any(p.exists() for p in sidecars(target)):
                        raise RuntimeError("Current database still has SQLite sidecars; restore refused.")
            os.chmod(staged, 0o600)
            with staged.open("rb") as stream:
                os.fsync(stream.fileno())
            os.replace(staged, target)
            sync_directory(target.parent)
            return count, rescue
        finally:
            for path in [staged, *sidecars(staged)]:
                path.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser(description="Restore a standalone Weight Tracker SQLite backup (tracker must be stopped)")
    parser.add_argument("backup", type=Path)
    parser.add_argument("--yes", action="store_true", help="Confirm offline replacement of the current database")
    parser.add_argument("--quarantine-current", action="store_true", help="Preserve raw current database and sidecars instead of a verified rescue snapshot (for corruption)")
    parser.add_argument("--check", action="store_true", help="Validate the backup only, without modifying the live database")
    args = parser.parse_args()
    if args.check and (args.yes or args.quarantine_current):
        parser.error("--check cannot be combined with restore options")
    if not args.check and not args.yes:
        parser.error("Stop all tracker containers/processes and pass --yes to confirm replacement")
    try:
        if args.check:
            if any(p.exists() for p in sidecars(args.backup.resolve())):
                raise ValueError("Backup has SQLite sidecars; use a standalone snapshot")
            count = inspect_and_reset(args.backup)
            print(f"Backup verified: {count} measurements")
        else:
            count, _ = restore(args.backup, database_path(),
                               Path(os.environ.get("TRACKER_BACKUP_DIR", "/backups")),
                               args.quarantine_current)
            print(f"Restore complete: {count} measurements; new synchronization identity. Start the tracker and reconnect devices.")
    except (OSError, sqlite3.Error, ValueError, RuntimeError) as exc:
        print(f"Restore failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
