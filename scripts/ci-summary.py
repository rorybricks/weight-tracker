"""Combine the independent check logs into one GitHub Actions job summary."""
import json
import os
from collections import Counter
from pathlib import Path

reports = Path(os.environ["RUNNER_TEMP"])
steps = json.loads(os.environ["CHECKS"])
version = steps.get("release", {}).get("outputs", {}).get("version")
phases = {
    "release": "Release version",
    "install": "Dependencies and Chromium",
    "quality": "Python and JavaScript checks",
    "build": "Container build",
    "packaged": "Container regression tests",
    "smoke": "Container smoke tests",
    "browser": "Chromium · passkeys, desktop, tablet and mobile",
    "scan": "Trivy · fixable High and Critical vulnerabilities",
}
labels = {"success": "PASS", "failure": "FAIL", "skipped": "SKIP", "cancelled": "CANCELLED"}
print("# Weight Tracker" + (f" v{version}" if version else ""))
print(f"\nPlatform · {os.getenv('ARCH', 'local')}")
print("\n| Check | Result | Duration |\n| --- | --- | ---: |")
icons = {"success": "🟢", "failure": "🔴", "skipped": "⚪", "cancelled": "🟠"}
for key, label in phases.items():
    outcome = steps.get(key, {}).get("outcome", "skipped")
    timing = reports / f"{key}.ms"
    duration = f"{int(timing.read_text()) / 1000:.2f} s" if timing.exists() else "—"
    print(f"| {label} | {icons.get(outcome, '')} {labels.get(outcome, outcome)} | {duration} |")

details = []
counts = Counter()
for key in ("quality", "packaged", "smoke"):
    path = reports / f"{key}.md"
    if not path.exists():
        continue
    report = path.read_text()
    details.append(report)
    for line in report.splitlines():
        if line.startswith("| ") and line.endswith(" |"):
            status = line.split("|")[-2].strip().split(" (")[0]
            if status != "Result" and status != "---":
                counts[status] += 1
if steps.get("browser", {}).get("outcome") in ("success", "failure"):
    counts[labels[steps["browser"]["outcome"]]] += 1
if counts:
    print("\n**Test and syntax results**  " + " · ".join(f"{n} {s}" for s, n in counts.items()))

scan = reports / "trivy.json"
if scan.exists():
    print("\n## Trivy scan")
    try:
        results = json.loads(scan.read_text())["Results"]
    except (ValueError, KeyError):
        print("\nScan incomplete. See the scan log.")
    else:
        findings = [v for item in results for v in item.get("Vulnerabilities", [])]
        print(f"\n{len(findings)} fixable High or Critical findings.")
        if findings:
            print("\n| Severity | Package | Vulnerability | Fixed in |\n| --- | --- | --- | --- |")
            for v in findings[:50]:
                print(f"| {v['Severity']} | {v['PkgName']} | {v['VulnerabilityID']} | {v['FixedVersion']} |")
            if len(findings) > 50:
                print("\nShowing the first 50 findings.")

for report in details:
    print()
    print(report.rstrip())
