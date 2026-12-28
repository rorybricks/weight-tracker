# Weight & Body Tracker v1.2 — Flask + SQLite

A single-user, local-first Progressive Web App. The existing dashboard,
calculations, goals, calendar, charts, dark mode and exports remain intact.
Flask serves the frontend and a same-origin API; Gunicorn runs the HTTP server;
SQLite stores the shared profile, goals and one measurement per calendar date.
No separate database container, CDN, or cloud account is required.

## Upgrade without losing measurements

1. On **each device**, use **Export backup** in the old PWA. Keep these JSON
   files somewhere safe, especially if the devices have different histories.
2. Deploy this release at the **same HTTPS scheme, hostname and port** as before.
   The browser's existing `weightBodyTracker.v1` data is read automatically.
   If the URL changes, import your saved JSON backup into the new site instead.
3. Open the updated app online and reload if necessary, then sign in using the
   server password. Allow the service worker to install/update. First sync merges
   measurements from the two devices; conflicts on the same date are shown.
   On first sync, unset goals and the default height (180 cm) are treated as
   defaults, not as explicit overrides of the server profile.
4. Sign in on the second device with the same password. Verify measurements on
   both devices and try airplane mode, then reconnect.

Keep the old deployable static version and exported JSON backups until verified.
Synchronizing an old backup is not a restore of synchronization history: importing
it replaces the current local snapshot, and differences (including deletions)
are synchronized after confirmation. Before first sync, non-overlapping existing
measurements are merged; absence of a date on a never-synced device is not a
deletion. Very old unsynced devices can reintroduce previously deleted records.

## Podman deployment on Linux

Run these commands from the extracted directory containing `Containerfile`:

```bash
podman build -t weight-tracker-flask -f Containerfile .
podman volume create weight-tracker-data
podman volume create weight-tracker-backups

# Enter a strong unique password (at least 12 characters).
read -rsp 'Tracker password: ' TRACKER_PASSWORD; echo
printf '%s' "$TRACKER_PASSWORD" | podman secret create weight-tracker-password -
unset TRACKER_PASSWORD

# Persistent random Flask signing secret. Do this once, not on every update.
openssl rand -hex 32 | podman secret create weight-tracker-session -
```

With a reverse proxy (e.g. Caddy) running on the same host:

```bash
podman run -d --replace \
  --name weight-tracker \
  --restart=unless-stopped \
  -p 127.0.0.1:8080:8080 \
  -v weight-tracker-data:/data:Z,U \
  -v weight-tracker-backups:/backups:Z,U \
  --secret weight-tracker-password,type=mount,uid=10001,gid=10001,mode=0400 \
  --secret weight-tracker-session,type=mount,uid=10001,gid=10001,mode=0400 \
  -e TRACKER_PASSWORD_FILE=/run/secrets/weight-tracker-password \
  -e TRACKER_SECRET_FILE=/run/secrets/weight-tracker-session \
  weight-tracker-flask
```

`--replace` stops/removes the old container of that name. It does not erase the
dedicated named volumes or the browser's data. The `:U` volume option sets
ownership for the non-root container user (10001); use it only with these dedicated
volumes. `:Z` provides private SELinux labeling. If Caddy itself is containerized,
attach both containers to a private Podman network and proxy to
`weight-tracker:8080` instead of localhost; the tracker need not publish a port.

Caddy example (use your existing hostname, Gandi DNS challenge config and
certificate settings):

```caddyfile
weight.example.nl {
    reverse_proxy 127.0.0.1:8080
}
```

Visit your normal HTTPS hostname; both devices must use that origin. The
backend uses secure, HTTP-only, SameSite=Strict session cookies by default.
Keep the server behind your LAN/VPN or other access controls. The public
application shell contains no personal data; the API requires signing in.
Do not expose a bare HTTP port to the internet. Prefer a trusted HTTPS
certificate for the PWA/service worker.

For local development only, use `TRACKER_INSECURE_HTTP=1` to allow a non-secure
cookie on loopback HTTP. Omit this on deployments behind HTTPS. The app can
also use `TRACKER_PASSWORD` and `TRACKER_SECRET` environment variables instead
of secret files; never commit production values.

```bash
curl -fsS http://127.0.0.1:8080/health
podman logs weight-tracker
```

Expected health response: `{"status":"ok"}`. No Containerfile HEALTHCHECK
instruction is needed.

## How synchronization works

- All saves (including edits, deletions, profile height and goals) first update
  the browser's localStorage. The theme remains device-specific.
- When signed in, the app syncs on startup, after saves, when connectivity
  returns, when focused, and every 30 seconds while visible. A manual Sync now
  button is also available. A closed/suspended PWA will sync when next opened;
  this does not rely on mobile OS background sync support.
- Server revisions and an atomic SQLite transaction prevent stale writes from
  overwriting the database. A three-way merge compares the last acknowledged
  snapshot, current device and server. Different dates and goal fields merge;
  different changes to the same date, or edit versus delete, prompt you to
  choose the local or server values for those conflicting items. No device
  timestamp is used for conflict resolution. A saved change made during an
  upload is replayed over that acknowledgement, with the newer local edit
  taking precedence for that item.
- Pending requests are journaled alongside local data and have idempotency
  IDs; a successful upload whose response was lost can be safely retried.
- The server's database ID and revision detect a new database or an obvious
  rollback; if detected, export your local backup and explicitly reconnect.
- Offline launch requires that the new release was opened online and its shell
  cached at least once. The service worker caches only application assets, never
  private API responses. All local measurements remain accessible offline,
  including when signed out. Sign-out ends the browser session but does not
  remove the local copy. Do not use shared/untrusted devices.
- Multiple phones/desktops with separate browser stores are supported. For
  simultaneous editing, use one active tab per device; localStorage is not a
  transactional multi-tab database. Browser eviction/clearing can remove
  unsynced measurements. Keep backups. This is a single shared profile, not a
  multi-user service or end-to-end encrypted storage.

## SQLite and backups

Persistent path: `/data/tracker.sqlite3`. Tables: `profile`, `measurement`,
`sync_receipt` and `login_limit`. SQLite WAL mode permits concurrent reads
and serializes writes. One shared profile only. The API validates incoming
snapshots (up to 20,000 daily entries, 4 MiB request limit).

### Automatic daily backups

The container creates a verified SQLite snapshot in `/backups`. No cron,
second container, or extra Python dependency is needed. A worker thread
checks once per minute; an exclusive file lock prevents concurrent workers
from creating duplicate backups.

- First successful automatic backup: on initial startup with no daily backups.
- Following days: 03:00 in Europe/Amsterdam (local time, including DST).
- If started after the scheduled time and today's backup is missing, it runs
  on startup; missed dates cannot be recreated while the container is stopped.
- Files: `tracker-YYYY-MM-DD.sqlite3`, owner-only permissions (0600).
- Retention: latest 30 daily snapshots. Pruning occurs only after a new backup
  succeeds; manual snapshots and other filenames are not automatically deleted.
- Online SQLite backup API captures committed data, including WAL; a temporary
  file is checked with `PRAGMA integrity_check` and atomically published.
- Runtime failures are logged and retried approximately every minute; the
  application remains available.

The separate named volume `weight-tracker-backups` must be mounted at
`/backups` on **every** container replacement. Do not rely on an anonymous
volume for persistent retention. On an existing Flask deployment, create the
backup volume and add the mount to your existing Podman run command; reuse
your existing data volume and both secrets, do not recreate or delete them.

Optional environment variables (add with `-e NAME=value` to Podman):

| Variable | Default | Description |
| --- | --- | --- |
| TRACKER_BACKUP_ENABLED | 1 | Set to 0 to disable scheduling |
| TRACKER_BACKUP_TIME | 03:00 | Daily time (24-hour HH:MM) |
| TRACKER_BACKUP_TZ | Europe/Amsterdam | IANA timezone |
| TRACKER_BACKUP_KEEP | 30 | Number of daily snapshots to retain (1–3650) |
| TRACKER_BACKUP_DIR | /backups | Writable dedicated backup directory, different from database directory |

Invalid schedule configuration prevents Gunicorn worker startup; correct the
environment variables and restart. Scheduling is enabled by the included
Gunicorn configuration; the development Flask server (`python app.py`) does
not start it.

List backups and check logs:

```bash
podman exec weight-tracker ls -lh /backups
podman logs weight-tracker 2>&1 | grep -i backup
```

Create a fresh manual snapshot without overwriting the daily one (the command
prints its full path; manual snapshots are not automatically pruned):

```bash
podman exec weight-tracker python /app/backup.py --now
```

Copy a backup to another location using its actual filename:

```bash
podman cp weight-tracker:/backups/tracker-2026-12-28.sqlite3 ./tracker-backup.sqlite3
chmod 600 tracker-backup.sqlite3
```

A separate volume protects against replacing the container, **not** against
host failure, theft, ransomware or accidental volume removal. Copy snapshots
to a separate encrypted destination and periodically verify that you can
restore them. Server backups cover synced data, not unsynced browser entries.

### Restore a database

**A restore replaces the shared server database.** Export JSON backups on
every phone/desktop first, particularly those with unsynchronized measurements.
Keep the tracker stopped throughout the restore. Use the same Podman user,
data volume, backup volume, UID mapping and image version as the tracker.
The following example assumes the updated image has already been published
(and pulled); substitute `weight-tracker-flask` if built locally.

List backup files while the tracker is running:

```bash
podman exec weight-tracker ls -lh /backups
```

Choose the actual filename, then stop the tracker (and any other process
using that database). The restore tool is included in the updated image.

```bash
podman stop weight-tracker

podman run --rm --network none \
  --security-opt label=disable \
  -v weight-tracker-data:/data \
  -v weight-tracker-backups:/backups \
  --entrypoint python \
  ghcr.io/rorybricks/weight-tracker:latest \
  /app/restore.py /backups/tracker-2026-12-28.sqlite3 --yes
```

The example assumes your existing named volumes already have ownership for
UID 10001. The helper is non-root and has no network or access to the runtime
password/signing secrets. On an SELinux host, `label=disable` is used only for
this short-lived, trusted helper so the private labels of the existing
container's volumes are not changed. The tracker itself keeps its normal
SELinux isolation. If your deployment uses different volume names or
`TRACKER_DB` / `TRACKER_BACKUP_DIR` paths, use those same mounts and settings.
For an external backup, place the standalone file in the backup volume first
or mount its directory read-only in the helper and supply that path.

The restore script:

- Checks that the backup is a standalone SQLite database with the expected
  schema, valid measurements and intact pages.
- Creates a verified pre-restore snapshot of the current database in
  `/backups/tracker-rescue-*.sqlite3`. It preserves committed WAL data.
- Consolidates the old WAL using SQLite, stages the replacement in the data
  volume and atomically replaces the live database.
- Generates a new synchronization instance ID, resets its revision and clears
  obsolete synchronization receipts and login failure counters. It does not
  modify the original backup, password or signing secret.
- Refuses concurrent restore with the updated production server or manual
  backup through a cooperative filesystem lock. This does not detect older
  images or arbitrary external SQLite clients: stop **all** database users.
- If the live database is corrupt, normal restore refuses replacement rather
  than destroy it. After stopping all users, repeat the helper command with
  `--yes --quarantine-current` to preserve the raw database and any sidecars
  under a unique `/backups/tracker-quarantine-*` directory before replacement.
  Raw quarantined files are not guaranteed to be readable; keep them secure.
  A crash during this special recovery can leave the original without its
  sidecars, but their copies remain in the quarantine directory.

For a non-destructive validation, replace `--yes` with `--check` (no
database replacement or rescue snapshot). The script exits nonzero on
failure. If a restore fails, review the error and any printed rescue path
before restarting. Never remove live SQLite WAL files to force a restore.
Rescue snapshots and quarantined directories are not automatically pruned.

Once the restore succeeds:

```bash
podman start weight-tracker
podman logs weight-tracker
```

Open the PWA online, reload to get the updated shell, and sign in if prompted.
Previously synchronized devices will detect the changed database ID. Select
**Use restored server data** to replace their local measurements, goals and
height with the restored server values and discard pending local uploads.
This requires explicit confirmation. Export device JSON first! The alternative
**Merge local and server data** deliberately merges older/newer local records,
and can reintroduce measurements that were absent in the backup. Never-synced
devices or devices with cleared synchronization metadata will still behave
like new devices and merge local data on first sync; export and clear their
old local tracker data before signing in if a clean restore is desired.

Backups contain private health measurements, so keep them secure. A backup
only covers server-synced data; a separate off-host copy and saved browser
exports remain important.

## GitHub Actions / GHCR

The included `.github/workflows/build-container.yml` builds and tests the
new Containerfile, verifies the health and authenticated sync endpoints, and
publishes `latest` and `sha-<commit>` tags to GHCR using the repository
`GITHUB_TOKEN` with `packages: write`. Replace the existing repository's
workflow/container files with these. The runtime secrets belong on your Podman
host, not in GitHub or the image.

After the pipeline succeeds:

```bash
podman pull ghcr.io/rorybricks/weight-tracker:latest
```

Run the same Podman deployment command above, replacing the final image name
with `ghcr.io/rorybricks/weight-tracker:latest`. Reuse both named volumes and
two secrets on every upgrade. If the GHCR package is private, authenticate
with a token permitted to read packages first.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Public database readiness check |
| POST | /api/login | Authenticate with JSON password |
| POST | /api/logout | End session |
| GET | /api/sync | Fetch current revision and snapshot |
| PUT | /api/sync | Submit snapshot with instance, revision, request ID; 409 for stale revision |

API responses are not cacheable; non-read API requests require
`X-Tracker-Request: 1` and use same-origin requests. Login attempts are
rate-limited globally to five failures followed by a one-minute cooldown.
Keep HTTPS and network access controls in place.

## Development and tests

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
# Linux needs installed IANA timezone data (tzdata package).
python -m unittest discover -s tests -v
node tests/test_merge.cjs
node tests/test_client.cjs
node tests/test_sw.cjs
node tests/test_tracker.cjs
```

Use a current Node.js version (22+). Tests cover API authentication and
validation, SQLite persistence, stale revisions, idempotent retries, merges,
offline reload and reconnection, conflict handling, service worker caching, and
SQLite daily backup integrity, WAL consistency, retention, locking, offline
restore, corruption recovery and synchronization reset.
The browser behavior tests use simulated browser/network APIs. Test on your
real phone/desktop over HTTPS after deployment.

### Goal progress update
Set optional weight, body fat and waist goals and a shared target date in Personal goals. Progress uses the first available reading for each metric as its baseline; changing or deleting that reading changes the baseline. Goal settings use the existing offline synchronization and backup mechanisms. The database adds a nullable goal_date column automatically at startup. Back up your database before upgrading and refresh all clients to the new PWA version before editing goals.

## Language / Taal

Choose English or Nederlands in the header. Both languages use the same local storage, SQLite database and synchronization API. The preference is stored on the current device. One shared page, synchronization script and translation dictionary are cached for offline use. Switching language reloads the shared page. CSV formats remain unchanged; JSON backups remain backward-compatible and include new fields. The legacy `/nl.html` URL still opens the shared page in Dutch. Add translations in `static/i18n.js`.

## v1.1 — Advanced goals

The Personal goals section now contains a separate chart and descriptive forecast
for each configured metric (weight, body fat and waist).

- Saving a changed target creates a new plan, dated today, with the latest
  available value for each metric as its baseline. Unchanged saves do not create
  duplicates. If there is no baseline measurement, the first available reading
  on or after the plan start is used. Existing legacy goals use the first
  historical measurement until edited; the original goal is retained in history
  when replaced.
- Progress is based on the trailing seven calendar days of available readings
  since the plan start. The 25%, 50%, 75%, and 100% markers show current progress,
  not permanent awards; they can move backward as readings change.
- The brown planned line interpolates from the recorded baseline to the optional
  target date. It is a visual reference, not a recommended pace. Without a
  valid future-relative-to-start target date only the horizontal target is shown.
  The planned comparison is made on the date of the most recent reading.
- Forecasts use a least-squares slope of daily measurements from the last 28
  calendar days and project from the latest 7-day average. Estimates require at
  least four readings spanning at least 14 days, a reading within the last seven
  days, and a trend toward the target. No date is displayed for flat, contrary,
  insufficient or stale data, or projections beyond 365 days. Forecast dates
  are estimates rather than medical advice, and actual outcomes may differ.
- Expand Goal history to view previous target configurations and baselines.
  History includes cleared plans and distinguishes the current plan; it does not
  store retrospective attainment dates. The history is capped at 1,000 records.
- English and Dutch use the same HTML, logic and centralized i18n dictionary.
  JSON exports include the goal history; CSV exports keep their previous format.
- Offline changes and goal history use the same snapshot sync protocol. A
  conflicting active plan is resolved as a unit, while different history records
  merge by ID. Refresh all devices after upgrading; outdated clients are blocked
  from overwriting new goal history.

### Upgrade

1. Back up the existing database and optionally export local JSON from each device.
2. Replace your source with this archive and rebuild the container image.
3. Recreate your container with the **same data and backup volumes and secrets**.
4. The server automatically adds nullable `goal_plan_id` and default-empty
   `goal_history` columns without removing measurements or existing targets.
5. Refresh/open the app online on all devices to load PWA cache v8.
   Old SQLite backups and old JSON backups remain importable; restoring an older
   backup intentionally restores its older contents.

### Tests

Run the standard automated suite:

```bash
python -m pip install -r requirements.txt
python -m unittest discover -s tests -v
for test in insights goals goal_i18n merge client tracker sw; do
  node "tests/test_$test.cjs" || exit 1
done
```

An optional Playwright integration scenario is included in
`tests/test_browser.cjs`. It must be run only against a **disposable test server**
with a new SQLite database because it writes sample measurements and goals.
Install Playwright/Chromium separately, start Flask with test credentials and
`TRACKER_INSECURE_HTTP=1`, then run:

```bash
TRACKER_DISPOSABLE_TEST=1 TRACKER_PASSWORD=browser-test-password \
  TRACKER_TEST_URL=http://127.0.0.1:8080 node tests/test_browser.cjs
```

Use `CHROMIUM_PATH` if you have a separate Chromium executable.

## v1.2 — Body composition, notes, reports and energy estimates

- **Body composition analysis:** choose all time, 30 days or 90 days. The
  first and latest measurements that contain both weight and body fat are
  compared, with stacked composition bars and differences in weight, body fat,
  fat mass and fat-free mass. Body-fat readings are estimates; fat-free mass
  does not measure muscle mass alone. Missing measurements are never inferred.
- **Measurement notes:** add, edit or clear an optional note on each
  measurement (up to 500 UTF-16 code units). Notes appear in the history and
  weekly report, work offline, and synchronize with their measurement.
  Concurrent changes to the same date use the existing conflict dialog.
  Notes are included in JSON exports and SQLite backups; existing measurement
  CSV schemas stay unchanged. Notes appear in the report text export.
- **Weekly reports:** select a date to view its Monday–Sunday week. The report
  displays measured days, averages, available reading counts and differences
  against the preceding calendar week, with notes and a downloadable
  localized text report. Body-fat changes use percentage points. Missing
  averages/differences display a dash. The current week can be incomplete.
- **Calorie calculator:** estimates resting energy and daily maintenance
  expenditure using the Mifflin–St Jeor equation for adults ages 19–78 and
  approximate activity multipliers (1.2, 1.4, 1.6, 1.8). Inputs are optional
  to use and remain on the device for the current page session; height and
  weight can be copied from the profile and latest reading. Equation sex
  coefficient, age and activity are selected by the user. Estimates are
  rounded to 10 kcal and are not calorie targets, dietary prescriptions or
  intended for pregnancy, breastfeeding or medical situations.
  Reference: https://pubmed.ncbi.nlm.nih.gov/2305711/.
- English and Dutch remain centralized in `static/i18n.js`; calculation
  helpers are in `static/insights.js`, precached in the v9 PWA shell.

### Upgrade from v1.1

Back up SQLite and export the JSON backup from each device, then rebuild and
deploy using the same data/backup volumes, secrets and HTTPS origin. SQLite
automatically adds the `measurement.note` column with an empty default.
No manual SQL migration is necessary. Old JSON and SQLite backups still work.
The API advertises `notesVersion: 1` and rejects writes from older clients
when they could overwrite stored notes. Refresh all devices online to install
the v9 PWA before editing/synchronizing anything. Do not downgrade the
application without reviewing the backup and migration implications.

The GitHub Actions container smoke test remains disabled (`if: false`).
Python and JavaScript regression tests remain enabled, including
`tests/test_insights.cjs`. The optional Chromium test also covers localized
reports, the energy calculator, offline notes and synchronization.
