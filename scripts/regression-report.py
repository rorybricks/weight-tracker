"""Run unittest with normal stderr logs and a Markdown report on stdout."""
import contextlib
import sys
import unittest
from collections import Counter


class ReportResult(unittest.TextTestResult):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.rows = {}

    def startTest(self, test):
        super().startTest(test)
        self.rows[test.id()] = "PASS"


def main(directory, title):
    with contextlib.redirect_stdout(sys.stderr):
        suite = unittest.defaultTestLoader.discover(directory)
        result = unittest.TextTestRunner(verbosity=2, resultclass=ReportResult).run(suite)

    rows = result.rows
    for test, _ in result.skipped:
        rows[getattr(test, "test_case", test).id()] = "SKIP"
    for test, _ in result.expectedFailures:
        rows[test.id()] = "XFAIL"
    for test in result.unexpectedSuccesses:
        rows[test.id()] = "UNEXPECTED PASS"
    for status, problems in (("FAIL", result.failures), ("ERROR", result.errors)):
        for test, _ in problems:
            rows[getattr(test, "test_case", test).id()] = status

    print(f"## {title}\n")
    counts = Counter(rows.values())
    print(" · ".join(f"{n} {status}" for status, n in counts.items()) or "No tests discovered")
    print("\n| Python test | Result |\n| --- | --- |")
    for name, status in rows.items():
        print(f"| `{name}` | {status} |")
    print()
    return int(not rows or not result.wasSuccessful())


if __name__ == "__main__":
    sys.exit(main(*sys.argv[1:]))
