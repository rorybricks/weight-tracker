# Weight & Body Tracker v1.11.0 — GitHub Pages and self-hosted editions

A single-user, local-first Progressive Web App. The existing dashboard,
calculations, goals, calendar, charts, dark mode and exports remain intact.
In the self-hosted edition, Flask serves the frontend and a same-origin API; Gunicorn runs the HTTP server;
SQLite stores the shared profile, goals and one measurement per calendar date.
No separate database container, CDN, or cloud account is required.

## v1.11.0 GitHub Pages

The public edition stores measurements in the current browser profile. It
offers the dashboard, Sofia’s example, charts, goals, all eight languages,
reports, CSV files, JSON backups and offline use. The Podman edition retains
passwords, passkeys, synchronization, server diagnostics and automatic backups.
There is no connection between the two editions.

**Privacy and recovery.** The site host receives normal web requests for
public files. The Pages app makes no measurement API calls. Anyone using
your browser profile can see the data. Other pages and scripts on the same
origin can access the same browser storage, even under a different URL path.
For example, projects under `rorybricks.github.io` share an origin. Use a
dedicated trusted origin for sensitive records. Keep backups private.

Use **Export backup** to save JSON before clearing site data, changing
devices or switching domains. Check that the download finished. A reminder
appears after the first change and, if there are new changes, seven days
after requesting a backup. **Privacy and backups → Import backup** replaces
the current browser’s records. Export existing records first. Opening the
site in another browser starts a separate profile.

### Publish

1. In the repository settings, open **Pages** and choose **GitHub Actions**
   as the source. Never publish the repository root.
2. Merge the Pages workflow into `main`. The **GitHub Pages** workflow
   builds and tests the project path on pull requests. Only runs on
   `main` can publish the tested static artifact. To redeploy, run the
   workflow manually on `main`.
3. Open the URL shown by the deploy job and refresh once online to cache
   the app. A project named `weight-tracker` uses `/weight-tracker/`.

### Test the Pages artifact locally

Use a fresh output directory outside the repository. The build uses only
the Python standard library. The browser test requires Node.js and Chromium.

```sh
out=$(mktemp -d)
python3 scripts/build_pages.py "$out/weight-tracker"
npm ci
npx --no-install playwright install chromium
node tests/pages.cjs "$out/weight-tracker"
python3 -m http.server 8080 --bind 127.0.0.1 --directory "$out"
```

Open `http://127.0.0.1:8080/weight-tracker/`. The builder copies only
listed assets, substitutes the release version, removes the server scripts
and updates the offline cache. Do not copy databases, backups or secrets
into the output directory.

## v1.10.0 example profile

Select **Try example** next to **Sync now** or open `./index.html?example=sofia`.
No sign-in is required. Save any unfinished edits before switching pages.

Sofia is a fictional 36-year-old woman, 166 cm tall. Her weight goes from
72 kg to 65 kg over five calendar months ending today. Explore the charts,
waist and body fat readings, goal progress, calendar and reports. The sample
illustrates the app and makes no recommendation about weight or pace.

The example runs in memory with synchronization disabled. Reload it to start
over or select **Exit example** to return to your own records. Changing the
language reloads the example. Downloads from the example have an
`example-sofia-` filename prefix. Like other downloads, they remain on your
device until you remove them.

## v1.9.1 German, Spanish, French and Portuguese

Select **Deutsch**, **Español**, **Français** or **Português (Portugal)** in
the header. The app uses regional formats for dates and localized report
values for Germany, Spain, France and Portugal. Language selection stays on
this device. Save edits before switching because the page reloads. Refresh
online once after upgrading to cache the updated interface for offline use.
The CSV column names, backups and synchronization format are unchanged.

## v1.9.0 Chinese language support

Use the language selector in the header to choose **普通话（简体）** for
Mandarin in Simplified Chinese or **廣東話（繁體）** for Cantonese in
Traditional Chinese. Dates and numbers use mainland China or Hong Kong
formatting respectively. Changing languages reloads the page, so save any
edits first. Refresh online after upgrading to cache the new offline assets.

The PDF exporter embeds a subset of Noto Sans SC with a Unicode map for
selectable Chinese text. The generated asset `static/pdf-chinese.js` includes
the SIL Open Font License. After adding Chinese characters to the dictionary,
regenerate the asset with `python scripts/subset-chinese.py /path/to/notosanssc`
using fontTools and the Google Fonts source files named in the script.
These tools are only needed when rebuilding the font.

## v1.8.0 body composition and health indicators

Check the saved height first. Under **Body composition and health indicators**,
select **Show adult ranges (18+)**. This option starts off. Choose an optional
male or female reference for body fat. The optional age adds context for people
aged 65 and over. The adult tables use fixed thresholds across ages. The
calorie calculator has separate inputs.

| Indicator | Adult reference | Lower bounds in category order |
| --- | --- | --- |
| BMI | WHO | Underweight below 18.5, healthy weight 18.5, overweight 25, obesity classes I, II and III at 30, 35 and 40 |
| Body fat | ACE, male | Essential fat 2%, athletic 6%, fitness 14%, average 18%, obesity range 25% |
| Body fat | ACE, female | Essential fat 10%, athletic 14%, fitness 21%, average 25%, obesity range 32% |
| Waist-to-height ratio | NICE | Healthy central adiposity 0.4, increased 0.5, high 0.6 |

These are general screening references. Avoid using them for diagnosis or
as personal targets. BMI can be misleading for people with high muscle mass.
NICE uses waist-to-height ratio alongside BMI in adults with BMI below 35.
Body fat measurements vary with the device and hydration. Values below the
lowest waist or fat reference are shown separately.

Each card uses the latest available reading for that indicator. The 30-day
change compares the first and last readings in the last 30 calendar days,
including today. Fat changes use percentage points. Expand a card to see
ranges or dated category changes. The main history chart shades the visible
ranges, including when displaying averages.

Settings are stored in this browser. Current height and reference settings
apply to the whole history. Weekly, monthly and yearly PDFs show the latest
reading and the first and last categories within that period. The body fat
row identifies the selected reference. Turn off adult ranges before exporting
to omit the indicator section. Resetting preferences clears these settings.
No changes to measurement storage or the sync API are required.

## v1.7.0 optional passkeys for sync

Set `TRACKER_ORIGIN` to the exact public HTTPS origin used by your devices.
Use a domain name, include any nonstandard port and omit paths. For Podman
Quadlet, add the following line under `[Container]` with your own hostname.

```ini
Environment=TRACKER_ORIGIN=https://weight.example.nl
```

For `podman run`, use `-e TRACKER_ORIGIN=https://weight.example.nl`.
Recreate the container with the same volumes and secrets, then refresh online.
Leaving the setting unset keeps password-only access.

1. Sign in with the server password in a current browser that supports WebAuthn
   JSON methods. Open **Manage passkeys** in the sync panel.
2. Name the passkey, re-enter the server password and choose **Add passkey**.
   Confirm with your device PIN, biometrics or a compatible security key.
3. Next time choose **Sign in with a passkey**. Keep the password for recovery
   and for adding or removing keys. Up to 16 passkeys can be registered.

Removing a key disconnects other sessions using it on their next API request.
Delete its saved copy separately in your password manager. Your provider may
sync passkeys across devices. The server stores public credential records in
SQLite, including the name you entered. Private keys and biometrics stay with
your authenticator or provider. Backups include public records, but the built-in
restore clears registrations to prevent revoked keys from returning. Register
again after restoring or changing the origin, password or signing secret.

Passkeys protect server access. Offline measurements remain accessible to anyone
who can open the same browser profile on your device.

## v1.6.0 dashboard and insights

Use **Arrange dashboard** to hide or reorder measurement cards. Drag a row
or use its arrow buttons. Card order and visibility stay on this device.
Resetting preferences restores the default layout. The recording calendar
covers the current week and the previous eleven weeks, Monday first. Badges
track recorded days and your longest consecutive streak across all entries.

**Earlier** and **Later** move half a chart window. Zoom keeps the end date
fixed. **Compare periods** opens the current selection alongside the preceding
window of equal length. Week and month shortcuts compare the current period
to date with the same number of days in the previous one, capped at its end.

Goal rings use the latest seven-day average. The optional target date range
projects the endpoints of a 95% Student t interval for the recent linear
slope, holding the current average fixed. The model assumes independent
errors and a steady trend. It cannot predict individual outcomes. Ranges
that include a flat slope, extend beyond a year or begin in the past are
omitted. A date range is displayed only when its endpoints differ.

**About & system status** shows build metadata for CI images, last device
sync, database readiness, maintenance mode and backup status after sign-in.
The container probes `/health` every 30 seconds. Use `podman healthcheck run
weight-tracker` for a manual check. The existing database format is unchanged.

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

Pull requests and main builds run the same checks on native Linux AMD64 and ARM64 runners. Each timed Actions summary
combines individual Python tests, JavaScript suites, syntax checks, packaged
regression tests, smoke checks, Chromium and Trivy. A failed check blocks
publication. The browser and smoke tests use separate disposable containers.

Trivy scans the saved image for OS and Python vulnerabilities. Fixable
High and Critical findings or a scanner error block publication. Unfixed
findings and lower severities are outside this gate. Update the pinned
scanner digest in the workflow when upgrading Trivy.

Only the publish job on main receives package write access. It loads both
tested images from one-day artifacts and publishes a multi-platform index
under `sha-<commit>`, `v1.11.0`, `1.11` and `latest` on GHCR. Version tags move on subsequent builds
of the same version. Pin a registry digest for an immutable deployment.

For each release set `VERSION` in `tracker/__init__.py` to a stable
`MAJOR.MINOR.PATCH` value. The Flask server uses it for the footer,
diagnostics and offline cache. CI uses it for the image version label,
tags and summary. Bump the patch before shipping changed cached assets.

Run the image tests locally with Docker, curl, Python 3 and Node.js 22.
Keep runtime secrets on your Podman host.

```bash
docker build -f Containerfile -t weight-tracker:test .
sh scripts/smoke-test.sh weight-tracker:test
npm ci
npx playwright install --with-deps chromium
sh scripts/browser-test.sh weight-tracker:test
```

After the pipeline succeeds:

```bash
podman pull ghcr.io/rorybricks/weight-tracker:latest
```

Run the same Podman deployment command above, replacing the final image name
with `ghcr.io/rorybricks/weight-tracker:latest`. Reuse both named volumes and
two secrets on every upgrade. If the GHCR package is private, authenticate
with a token permitted to read packages first. For automatic updates and
startup at boot, use the Quadlet deployment below instead.

## Podman Quadlet: automatic GHCR updates and startup at boot

For RHEL 10 and other Linux distributions with Podman Quadlet and systemd,
use the included [Quadlet template](deploy/podman/weight-tracker.container)
instead of creating the tracker with a standalone `podman run`. The app
will start on boot and Podman can replace it automatically whenever the
registry's `latest` tag changes. Only images published successfully by your
GitHub workflow are available to update; a source commit alone is not enough.

### Before switching an existing installation

Use the **same Podman account** (rootful or rootless) as your existing container.
Rootful and rootless Podman use different image, volume and secret stores.
Do not recreate the database volume or signing secret to switch to Quadlet.

Review the current deployment and take a fresh backup:

```bash
podman inspect weight-tracker
podman volume inspect weight-tracker-data weight-tracker-backups
podman secret inspect weight-tracker-password weight-tracker-session
podman exec weight-tracker python /app/backup.py --now
```

Prefix these commands with `sudo` if the installation is rootful.
The inspect output can contain sensitive environment settings; keep it private.
Copy the resulting SQLite backup off-host and export JSON from each device.
The templates assume the named volumes, secrets and loopback port shown in
the deployment section above. Adapt them to match your existing setup,
including any custom environment or network settings. For a fresh install,
create the two volumes and secrets as described in that section, using the
appropriate Podman account, before starting the Quadlet.

### Rootful installation (system-wide)

From the extracted archive, install and review the template:

```bash
sudo install -D -m 0644 deploy/podman/weight-tracker.container \
  /etc/containers/systemd/weight-tracker.container
sudoedit /etc/containers/systemd/weight-tracker.container
sudo podman pull ghcr.io/rorybricks/weight-tracker:latest
sudo systemctl daemon-reload
sudo systemctl cat weight-tracker.service
```

Change the fully qualified image name if your GHCR package differs. If private,
configure authentication as shown below **before** pulling. Check that the
generated service exists and its volumes and secrets are correct before stopping
the old container. If the old container is already managed by another systemd
unit, stop and disable that old unit first so it cannot recreate the container.

For migration from the old standalone container only:

```bash
sudo podman stop weight-tracker
sudo podman rm weight-tracker
```

Do not use `podman rm -v`, `podman volume rm`, or reset Podman.
Start the generated service and verify it:

```bash
sudo systemctl start weight-tracker.service
sudo systemctl status weight-tracker.service
curl -fsS http://127.0.0.1:8080/ready
sudo podman logs weight-tracker
```

Check the usual HTTPS URL and verify that your existing data and backups
are present. Allow the application time to initialize before checking readiness.
The `[Install]` section of the Quadlet starts it at boot; generated Quadlet
services are not enabled with `systemctl enable weight-tracker.service`.

Then enable recurring checks (the packaged timer usually runs daily):

```bash
sudo systemctl enable --now podman-auto-update.timer
sudo systemctl list-timers --all podman-auto-update.timer
sudo podman auto-update --dry-run
```

To run an update immediately and view its logs:

```bash
sudo systemctl start podman-auto-update.service
sudo journalctl -u podman-auto-update.service -n 50 --no-pager
```

### Rootless installation (per user)

Run these as the user that already owns the container, volumes and secrets.
The user manager must remain running after logout and start at boot.

```bash
mkdir -p ~/.config/containers/systemd
sed 's/^WantedBy=multi-user.target$/WantedBy=default.target/' \
  deploy/podman/weight-tracker.container \
  > ~/.config/containers/systemd/weight-tracker.container
vi ~/.config/containers/systemd/weight-tracker.container
sudo loginctl enable-linger "$(id -un)"
podman pull ghcr.io/rorybricks/weight-tracker:latest
systemctl --user daemon-reload
systemctl --user cat weight-tracker.service
```

As above, validate the generated service and pre-pull the image first.
For a private package, configure authentication before pulling; for a previous
systemd-managed deployment, stop/disable the former unit first.
For migration from an existing standalone rootless container only, run
`podman stop weight-tracker` and `podman rm weight-tracker` (without sudo
or volume removal). Then:

```bash
systemctl --user start weight-tracker.service
systemctl --user status weight-tracker.service
curl -fsS http://127.0.0.1:8080/ready
systemctl --user enable --now podman-auto-update.timer
systemctl --user list-timers --all podman-auto-update.timer
podman auto-update --dry-run
```

Run `systemctl --user start podman-auto-update.service` to check and apply
updates now, and inspect `journalctl --user -u podman-auto-update.service`.
Use the user-level systemctl commands on subsequent upgrades.

### Optional: check every hour

The included [hourly.conf](deploy/podman/hourly.conf) is a timer drop-in,
not a new service. It changes the timer for **all** opted-in containers
belonging to that systemd manager, not just Weight Tracker.

Rootful:

```bash
sudo install -D -m 0644 deploy/podman/hourly.conf \
  /etc/systemd/system/podman-auto-update.timer.d/hourly.conf
sudo systemctl daemon-reload
sudo systemctl restart podman-auto-update.timer
sudo systemctl list-timers --all podman-auto-update.timer
```

Rootless:

```bash
install -D -m 0644 deploy/podman/hourly.conf \
  ~/.config/systemd/user/podman-auto-update.timer.d/hourly.conf
systemctl --user daemon-reload
systemctl --user restart podman-auto-update.timer
systemctl --user list-timers --all podman-auto-update.timer
```

Remove only the installed hourly drop-in, then reload/restart the timer, if
you want to return to the distribution's schedule.

### Private GHCR package: persistent authentication

Public packages typically require no login. For private packages use a token
with permission to read the package (for example, a GitHub PAT with
`read:packages` and package access). Do not store tokens in source control,
the Quadlet or the app's environment. Podman's default runtime authfile may
not survive a reboot. Use a protected, persistent file on the host.

Rootful example:

```bash
sudo install -d -m 0700 /etc/containers/weight-tracker-auth
sudo podman login --authfile /etc/containers/weight-tracker-auth/auth.json ghcr.io
sudo chmod 0600 /etc/containers/weight-tracker-auth/auth.json
sudo podman pull --authfile /etc/containers/weight-tracker-auth/auth.json \
  ghcr.io/rorybricks/weight-tracker:latest
```

Enter your GitHub username and token when prompted. Add these settings to the
existing sections of the installed Quadlet (not to the application environment):

```ini
[Container]
Label=io.containers.autoupdate.authfile=/etc/containers/weight-tracker-auth/auth.json

[Service]
Environment=REGISTRY_AUTH_FILE=/etc/containers/weight-tracker-auth/auth.json
```

The label supplies credentials to the updater; the systemd service environment
supplies them to Podman for pulls during startup. The authfile is not mounted
into the app container.

For rootless, use a persistent user-owned path instead:

```bash
install -d -m 0700 ~/.config/containers/weight-tracker-auth
podman login --authfile "$HOME/.config/containers/weight-tracker-auth/auth.json" ghcr.io
chmod 0600 "$HOME/.config/containers/weight-tracker-auth/auth.json"
podman pull --authfile "$HOME/.config/containers/weight-tracker-auth/auth.json" \
  ghcr.io/rorybricks/weight-tracker:latest
```

Use the full absolute path (e.g. `/home/youruser/.config/containers/weight-tracker-auth/auth.json`)
in both Quadlet settings shown above. Reload the appropriate systemd manager
and start/restart the service after any edits, then run the dry-run check.
For the explicit authenticated initial pull, use the commands in this section
in place of the unauthenticated pull in the installation instructions.

### Caddy and existing networking

The template publishes port 8080 on the host loopback only, for a reverse proxy
on the host. If Caddy is in a separate container on a private Podman network,
remove `PublishPort=`, add `Network=YOUR_EXISTING_NETWORK` in `[Container]`,
and keep Caddy on that same network with `reverse_proxy weight-tracker:8080`.
Use the normal HTTPS URL on all devices. In a network-only setup test readiness
through the HTTPS reverse proxy (for example, `curl -fsS https://your-host/ready`)
instead of the loopback command above.

### Update behavior, rollback and troubleshooting

- `AutoUpdate=registry` compares the remote image digest with the running one;
  when different, it pulls the new image and restarts the generated service.
  `Pull=missing` allows restarting the installed image without needing the
  registry every time. Expect a short outage during an update. Offline PWA
  measurements can be saved and synced when the server returns.
- The data and backup volumes stay attached; no application/database migration
  is introduced by this deployment change. Retain regular off-host backups.
- Podman normally rolls back an image if the systemd restart fails. This
  is not an application readiness or migration check; the current image does
  not implement application-level SD_NOTIFY readiness. Verify `/ready`,
  logs, and synchronization after updates.
- To pause automatic updates, disable the timer with
  `systemctl disable --now podman-auto-update.timer` (use sudo or --user
  as appropriate). This pauses all containers using that timer. To opt this
  tracker out only, remove its `AutoUpdate=registry` setting and reload and
  restart its service.
- To roll back manually, stop automatic updates for this tracker and set
  `Image=` to a previous known-good `sha-<commit>` tag from GHCR rather than
  `latest`. Pull that image, reload systemd and restart. Keep the same
  volumes and secrets. Confirm database compatibility before using an older
  application; the image rollback does not roll back SQLite.
- If the service is not generated, check your installed Podman version and
  run the generator in dry-run mode:
  `sudo /usr/lib/systemd/system-generators/podman-system-generator --dryrun`
  or, rootless,
  `/usr/lib/systemd/system-generators/podman-system-generator --user --dryrun`.
  Run `systemctl cat weight-tracker.service` (sudo or --user as appropriate)
  to see the generated settings. Check the service journal and the updater
  journal for image authentication, configuration or startup errors.

References: [Podman Quadlet documentation](https://docs.podman.io/en/stable/markdown/podman-systemd.unit.5.html),
[Podman auto-update documentation](https://docs.podman.io/en/stable/markdown/podman-auto-update.1.html)
and [RHEL 10 container/systemd documentation](https://docs.redhat.com/en/documentation/red_hat_enterprise_linux/10/html/building_running_and_managing_containers/porting-containers-to-systemd-using-podman).

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | /health | Public database readiness check (compatibility alias) |
| GET | /live | Public process liveness |
| GET | /ready | Public SQLite readiness (503 on failure) |
| GET | /api/status | Authenticated version, database, maintenance and daily backup status |
| POST | /api/login | Authenticate with JSON password |
| POST | /api/passkeys/login/options, /api/passkeys/login/finish | Start and verify passkey sign-in |
| GET | /api/passkeys/list | List registered passkey names and handles |
| POST | /api/passkeys/register/options, /api/passkeys/register/finish | Start and verify registration |
| POST | /api/passkeys/remove | Revoke a passkey with the server password |
| POST | /api/logout | End session |
| GET | /api/sync | Fetch current revision and snapshot |
| PUT | /api/sync | Submit snapshot with instance, revision, request ID; 409 for stale revision |

API responses are not cacheable; non-read API requests require
`X-Tracker-Request: 1` and use same-origin requests. Password attempts are
rate-limited globally to five failures followed by a one-minute cooldown.
Keep HTTPS and network access controls in place.

## Development and tests

```bash
python3 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
# Linux needs installed IANA timezone data (tzdata package).
sh scripts/test.sh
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

Choose English, Nederlands, Deutsch, Español, Français, Português (Portugal), 普通话（简体） or 廣東話（繁體） in the header. All eight languages use the same local storage, SQLite database and synchronization API. The preference is stored on the current device. One shared page, synchronization script and translation dictionary are cached for offline use. Switching language reloads the shared page. CSV formats remain unchanged; JSON backups remain backward-compatible and include new fields. The legacy `/nl.html` URL still opens the shared page in Dutch. Add translations in `static/i18n.js`.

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
- All eight languages use the same HTML, logic and centralized i18n dictionary.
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
for test in advanced preferences insights goals goal_i18n merge client tracker sw; do
  node "tests/test_$test.cjs" || exit 1
done
```

The automated Playwright integration scenario is in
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
- Translations remain centralized in `static/i18n.js`; calculation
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

Python and JavaScript regression tests remain enabled, including
`tests/test_insights.cjs`. The Chromium test also covers localized
reports, the energy calculator, offline notes and synchronization.

## v1.3 — Personalization

Open **Personalize** in the header to change the dashboard on the current
browser/device. No measurement or goal records are modified by preferences.

- **Dashboard:** show or hide each of the seven measurement cards and the
  progress chart, calendar, goals, body composition, weekly report, calorie
  calculator, weekly averages and monthly averages. Logging, history,
  synchronization, backups, profile and personalization remain accessible.
- **Units:** choose metric (kg/cm) or imperial (lb/in). Measurements, profile
  height, weight and waist goals, chart labels, reports, analytics, calendar,
  history and calculator inputs use the selected unit. Percentages, BMI and
  waist-to-height ratio do not change. Imperial inputs show two decimal
  places, while unchanged fields retain their original canonical values.
  All SQLite records, synchronization payloads and JSON/CSV data exports
  use kg/cm regardless of display preference. The text weekly report uses
  the chosen display units.
- **Chart preferences:** the selected metric, date range and aggregation
  are remembered automatically. Toggle the data point markers and personal
  goal line on the main progress chart. A single reading retains its marker
  even with markers disabled. Planned-versus-actual goal charts are unchanged.
- Preferences are saved independently of measurement data in browser
  localStorage, work offline and are intentionally not synchronized between
  devices or added to backups. **Reset personalization** restores the default
  visibility, units and chart options without changing measurements, language
  or theme.

### Server maintenance mode

Set `TRACKER_MAINTENANCE=1` on the tracker container and recreate it using
the same image, data/backup volumes, secrets and networking. An unset
variable or `TRACKER_MAINTENANCE=0` leaves maintenance mode off.

For the existing Podman deployment command, add this option:

```bash
-e TRACKER_MAINTENANCE=1
```

Authenticated GET requests to `/api/sync` continue to work and advertise
`maintenance: true`. PUT requests are rejected with HTTP 503 and
`Retry-After: 60`. The app shows a localized maintenance message when it
connects, keeps measurements and edits on the device, preserves pending
requests, and resumes the normal synchronization loop when the server is
available. You may also tap **Sync now** after disabling maintenance.
Login, logout, health endpoint and the automatic backup scheduler continue
to function. This is a synchronization write pause, **not an offline
database maintenance lock**. For restore or direct SQLite maintenance, stop
the tracker and follow the existing restore/locking instructions.

### Upgrade from v1.2

Back up SQLite and export each device's JSON backup. Extract and rebuild
this release and retain the same data/backup volumes, secrets and HTTPS
origin. No new SQLite migration is necessary. Refresh the app online on
each device to install service worker cache v10 and the new centralized
`static/preferences.js` module.

Python and
JavaScript regression tests remain enabled, including maintenance pause,
pending-request recovery and unit conversions. The Playwright
test covers offline personalization, Dutch labels and reset as well as the
existing v1.2 scenarios.

## v1.4 — Production quality

### Modular architecture

- `app.py` is the Flask application factory and retains the original
  `create_app` and `validate_state` imports for compatibility with backup/restore.
- `tracker/config.py`: runtime configuration and secret-file handling.
- `tracker/database.py`: SQLite transactions, serialized worker initialization, migrations and snapshots.
- `tracker/validation.py`: shared canonical snapshot validation.
- `tracker/auth.py`, `tracker/security.py`: authentication, throttling,
  same-origin guards and response headers.
- `tracker/sync.py`: synchronization protocol and idempotent writes.
- `tracker/observability.py`, `tracker/web.py`: operational status and
  public asset routing.
- `static/styles.css`, `tracker-state.js`, `tracker-views.js`,
  `tracker-chart.js`, `tracker.js`, `pwa.js` and `diagnostics.js` separate
  styles, state/preferences, rendering, charts, form actions, PWA and
  diagnostics. Existing shared i18n, analytics and merge helpers remain.

All application scripts are served locally. Service worker cache v11
pre-caches the new asset set. No SQLite migration or change to the API
measurement snapshot format is required.

### Observability

In the app, open **Server diagnostics** inside Device synchronization and
click **Refresh status**. It displays the server version, database readiness,
maintenance mode and most recent daily backup date. This is authenticated,
on-demand information; it is not cached for offline use.

For monitoring, use the public endpoints (replace the hostname with your
deployment):

```bash
curl -fsS https://weight.example.nl/live
curl -fsS https://weight.example.nl/ready
```

`/health` remains an alias of `/ready` for existing monitoring. Both
readiness endpoints return HTTP 503 if SQLite cannot be opened/read;
liveness only checks that the HTTP process responds. Planned sync
maintenance does not make readiness fail.

Authenticated `GET /api/status` example:

```json
{
  "version": "1.4",
  "database": "ready",
  "maintenance": false,
  "backup": {
    "enabled": true,
    "state": "available",
    "last_daily_date": "2026-12-29"
  }
}
```

Backup state is `available`, `not_created`, `unavailable` or `disabled`.
This reports the newest recognized daily snapshot filename date; it is not
a fresh integrity check or guarantee that a backup is current. The backup
scheduler still verifies each newly produced SQLite snapshot. Monitor the
date against your backup schedule and periodically test restoration.

Structured JSON startup and access records are written to stderr. Each network
response includes a server-generated `X-Request-ID`, route template,
HTTP status and duration in milliseconds. These records omit request
bodies, query strings, cookies, client-supplied request IDs, passwords,
notes and measurements. SQLite operation errors are reported without
database exception details in the API. View the logs with:

```bash
podman logs -f weight-tracker
```

Existing Gunicorn and backup scheduler logs remain available. Reverse proxy
logging policies are independent; avoid logging sensitive request content.
Set `TRACKER_REQUEST_LOG=0` to suppress the structured startup/access
records (database error records are retained).

### Security hardening

- A Content Security Policy permits only same-origin scripts; no inline
  JavaScript or inline event handlers are needed. Inline styles remain
  allowed for dynamic chart/tooltips/layout styling. Framing, object
  embedding and cross-origin resource embedding are restricted.
- Permissions policy disables camera, microphone and geolocation.
- Existing secure, HttpOnly, SameSite=Strict cookies, authentication,
  request size limits, same-origin custom-header guard, login throttling
  and no-store API responses remain.
- Optional origin and host allowlists, and opt-in HSTS:
  
| Environment variable | Default | Description |
| --- | --- | --- |
| TRACKER_ORIGIN | unset | Exact public origin, e.g. https://weight.example.nl. Rejects mismatched Origin headers on mutating API calls. |
| TRACKER_TRUSTED_HOSTS | unset | Comma-separated allowed Host header names, e.g. weight.example.nl,localhost. Include any health-probe hostname. |
| TRACKER_HSTS | 0 | Set to 1 only when the public origin is consistently HTTPS; sends a one-year HSTS policy. |
| TRACKER_REQUEST_LOG | 1 | Set to 0 to suppress structured request/startup logs. |

For a Caddy-backed HTTPS deployment, you can optionally add:

```bash
-e TRACKER_ORIGIN=https://weight.example.nl \
-e TRACKER_TRUSTED_HOSTS=weight.example.nl,localhost,127.0.0.1 \
-e TRACKER_HSTS=1
```

Use your actual public hostname and port in the origin, preserve the
external Host header through the proxy, and include legitimate local
health-probe hosts. Do not enable HSTS on a development HTTP endpoint.
The app does not automatically trust forwarded headers or require changes
to existing Caddy configuration. Existing deployments continue to work
without these optional settings.

New SQLite files are created with mode 0600; Gunicorn uses a restrictive
umask. Existing volumes are not chmodded automatically. Keep the existing
non-root UID, private volume permissions, persistent secrets, HTTPS access
controls and off-host backups. This release adds hardening, not a formal
penetration test or compliance certification; keep underlying dependencies,
container images and the host patched.

### Automated quality checks

Run all local regression tests and JavaScript syntax checks:

```bash
python -m pip install -r requirements.txt
sh scripts/test.sh
```

The GitHub workflow checks pull requests and main. Only successful main
builds are published. See [GitHub Actions / GHCR](#github-actions--ghcr).

### Upgrade from v1.3

Back up SQLite and export each device's JSON backup. Extract and rebuild
this release, retain all existing volumes, secrets and the original HTTPS
origin; refresh each device online to install the v11 asset cache.
Personal preferences, language, goals, notes, maintenance behavior and
measurement data remain compatible. The app footer shows v1.4.

## v1.5 — Analytics, reporting and data quality

All features work locally after the updated PWA has been loaded online once,
and use the shared translation dictionary (`static/i18n.js`).

- **Custom date ranges:** select inclusive start and end dates in the main
  chart instead of a fixed lookback.
- **Period comparison:** choose periods A and B independently; averages,
  changes, sample counts and measurement consistency are displayed. The
  difference is A minus B. Missing readings are not filled with zeroes.
- **Rolling averages:** select 7, 14, 30 or 90 calendar days. Only available
  readings in each trailing window count, including earlier observations
  before the displayed range where applicable.
- **Multi-metric charts:** compare weight, body fat and waist over the same
  dates in separate aligned charts with their own scales and rolling trends.
- **PDF reports:** export weekly (Monday–Sunday), monthly or yearly summaries
  in the selected language with selected units, averages, coverage, comparison to
  the previous full calendar period, and a weight trend chart. Current periods
  end at today. Reports are generated entirely in the browser, even offline;
  they are summaries, not complete data backups.
- **CSV import:** download a template, choose a UTF-8 CSV and preview before
  applying. Use required headers `date,weight_kg` (ISO YYYY-MM-DD and metric
  values), optionally `body_fat_pct,waist_cm,note`. Comma-delimited files use
  decimal points; semicolon-delimited files may use decimal commas. Quoted
  notes can include commas or line breaks. Invalid rows and repeated dates
  within the file block import. Existing dates are skipped by default; choose
  replacement explicitly. Omitted optional columns preserve existing values
  on replacement; included empty optional cells clear those values. No upload
  takes place during preview; applying changes triggers normal synchronization.
  The preview displays up to 100 rows, and existing record/payload limits apply.
- **Measurement review flags:** flag changes larger than 5 kg, 5 percentage
  points of body fat or 7 cm of waist between consecutive available readings
  no more than seven days apart. These are illustrative data-entry review
  thresholds, not medical assessments or recommendations. Valid measurements
  can still be saved after confirmation.
- **Undo and recovery:** individual deletions create a local recovery copy
  before deletion. Immediately undo or restore later from the recovery bin.
  It holds up to 100 measurements; restore or remove one before deleting
  further entries. A restore never overwrites an occupied date. Restored
  measurements synchronize like ordinary entries. Recovery copies themselves
  are device-local and not synchronized or included in JSON/SQLite backups;
  clearing browser data removes them. Keep regular backups.
- **Goal evaluation:** assess expired or replaced plans using the average of
  available measurements in the final seven calendar days of the plan,
  compared with its planned progress and baseline. Missing readings,
  unknown end dates and ambiguous same-day replacements are identified
  rather than inventing outcomes.
- **Measurement consistency:** shows measured days / elapsed calendar days
  for a selected period, alongside the percentage. It is descriptive, not
  a requirement to measure every day.

The new dashboard panels can be hidden using Personalization. Existing chart
preferences, units, notes, goals, sync protocol, SQLite schema, daily database
backup and restore commands remain compatible. The existing text weekly
report, JSON backups and CSV exports are retained. The PWA cache follows the release version.

### Upgrade from v1.4

Back up the existing database and export JSON backups from each device,
then extract and rebuild this release. Reuse the same named data and backup
volumes, secrets and HTTPS origin. Refresh the app online on each device
to activate the updated service worker. No new SQLite migration is needed
for v1.5.

### Validation

The standard `sh scripts/test.sh` includes the v1.5 analytics, CSV, PDF,
and recovery tests. The real Chromium integration scenario tests
both languages, offline PDF downloads, CSV preview, offline recovery and
synchronization against a disposable SQLite server.
