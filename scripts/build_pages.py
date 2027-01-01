"""Build only the public, browser-only PWA into a fresh output directory."""
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))
from tracker import VERSION

STATIC = ROOT / 'static'
PAGES = ROOT / 'pages'
SERVER = ('sync.js', 'passkeys.js', 'diagnostics.js')
PUBLIC = (
    'i18n.js', 'goals.js', 'insights.js', 'preferences.js', 'advanced.js',
    'pdf-chinese.js', 'report-pdf.js', 'tracker-state.js', 'tracker-views.js',
    'tracker-chart.js', 'advanced-ui.js', 'indicators.js', 'dashboard.js',
    'tracker.js', 'pwa.js', 'styles.css', 'icons/icon-192.png', 'icons/icon-512.png',
    'icons/maskable-512.png', 'icons/apple-touch-icon.png',
)
POLICY = ("default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
          "img-src 'self' data:; connect-src 'self'; worker-src 'self'; "
          "manifest-src 'self'; base-uri 'none'; form-action 'none'")


def build(out):
    # Refuse reused directories so stray files cannot enter the Pages artifact.
    out.mkdir(parents=True, exist_ok=False)
    for name in PUBLIC:
        src = STATIC / name
        if not src.resolve().is_relative_to(STATIC):
            raise ValueError(name)
        dest = out / name
        dest.parent.mkdir(exist_ok=True)
        dest.write_bytes(src.read_bytes())
    (out / 'local.js').write_bytes((PAGES / 'local.js').read_bytes())
    html = (STATIC / 'index.html').read_text()
    html = html.replace('Recovery is stored on this device only. Restoring a measurement synchronizes it normally; it never replaces an existing date.',
                        'Restored measurements stay in this browser. Existing dates are never replaced.')
    html = html.replace('Local data is available offline. Export backups regularly, even with synchronization enabled.',
                        'Export backups regularly. Clearing browser data deletes your records.')
    start = html.index('<section id="syncPanel"')
    end = html.index('</section>', start) + len('</section>')
    html = html[:start] + (PAGES / 'panel.html').read_text() + html[end:]
    html = html.replace('<body data-passkeys="__PASSKEYS__">', '<body data-local-only="true">')
    html = html.replace('<meta charset="utf-8"/>',
                        f'<meta charset="utf-8"/>\n<meta http-equiv="Content-Security-Policy" content="{POLICY}"/>')
    html = html.replace('__TRACKER_VERSION__', VERSION)
    worker = (STATIC / 'sw.js').read_text().replace('__TRACKER_VERSION__', VERSION+'-pages')
    for name in SERVER:
        html = html.replace(f'<script src="./{name}"></script>', '')
        worker = worker.replace(f"  url('{name}'),\n", '')
    html = html.replace('</body>', '<script src="./local.js"></script>\n</body>')
    worker = worker.replace('  PAGE,', "  PAGE,\n  url('local.js'),")
    if any(token in html+worker for token in (*SERVER, '__PASSKEYS__', 'syncLogin', '__TRACKER_VERSION__')):
        raise ValueError('Unexpected server markup or unresolved placeholder')
    for name in ('index.html', 'nl.html'):
        (out / name).write_text(html)
    (out / 'sw.js').write_text(worker)
    manifest = json.loads((STATIC / 'manifest.webmanifest').read_text())
    manifest['description'] = 'Track weight and body measurements offline in this browser.'
    (out / 'manifest.webmanifest').write_text(json.dumps(manifest, indent=2))
    (out / '.nojekyll').touch()


if __name__ == '__main__':
    build(Path(sys.argv[1]))
