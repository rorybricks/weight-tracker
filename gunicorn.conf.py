"""Guard the database for the server lifetime and start backup threads after fork."""
umask = 0o077

def on_starting(server):
    from maintenance import acquire_database_lock, database_path
    # Inherited by workers; released when master and all children exit.
    server.tracker_database_lock = acquire_database_lock(database_path())


def post_worker_init(worker):
    from backup import start_scheduler
    start_scheduler()
