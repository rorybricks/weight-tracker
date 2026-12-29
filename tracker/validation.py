"""Snapshot validation and canonicalization (also used by restore)."""
import datetime as dt
import re

def number(value, lower, upper):
    return type(value) in (float, int) and lower <= value <= upper


def validate_state(data):
    if not isinstance(data, dict) or type(data.get("version")) is not int or data["version"] != 1:
        raise ValueError("Invalid snapshot version")
    if "notesVersion" in data and (type(data["notesVersion"]) is not int or data["notesVersion"] != 1):
        raise ValueError("Invalid notes version")
    height, goals, entries = data.get("height"), data.get("goals"), data.get("entries")
    if not number(height, 50, 250) or not isinstance(goals, dict) or not isinstance(entries, list) or len(entries) > 20000:
        raise ValueError("Invalid profile or entries")
    bounds = {"weight": (1, 700), "fat": (.1, 99.9), "waist": (1, 500)}
    def clean_targets(raw):
        if not isinstance(raw, dict):
            raise ValueError("Invalid goal")
        result = {}
        for key, (lo, hi) in bounds.items():
            value = raw.get(key)
            if value is not None and not number(value, lo, hi):
                raise ValueError("Invalid goal")
            result[key] = value
        target = raw.get("targetDate")
        if target is not None and (not isinstance(target, str) or dt.date.fromisoformat(target).isoformat() != target):
            raise ValueError("Invalid target date")
        result["targetDate"] = target
        return result

    clean_goals = clean_targets(goals)
    history = data.get("goalHistory", [])
    active = data.get("goalPlanId")
    if not isinstance(history, list) or len(history) > 1000:
        raise ValueError("Invalid goal history")
    clean_history = []
    ids = set()
    for plan in history:
        if not isinstance(plan, dict):
            raise ValueError("Invalid goal plan")
        pid, start, baseline = plan.get("id"), plan.get("startDate"), plan.get("baseline")
        if not isinstance(pid, str) or not re.fullmatch(r"[a-f0-9]{32}", pid) or pid in ids:
            raise ValueError("Invalid goal ID")
        if not isinstance(start, str) or dt.date.fromisoformat(start).isoformat() != start or not isinstance(baseline, dict):
            raise ValueError("Invalid goal start")
        ids.add(pid)
        clean_baseline = {}
        for key, (lo, hi) in bounds.items():
            v = baseline.get(key)
            if v is not None and not number(v, lo, hi):
                raise ValueError("Invalid baseline")
            clean_baseline[key] = v
        clean_history.append(dict(id=pid, startDate=start, goals=clean_targets(plan.get("goals")), baseline=clean_baseline))
    if active is not None and not any(p["id"] == active and p["goals"] == clean_goals for p in clean_history):
        raise ValueError("Invalid active plan")
    dates = set()
    clean_entries = []
    for row in entries:
        if not isinstance(row, dict):
            raise ValueError("Invalid measurement")
        date = row.get("date")
        if not isinstance(date, str) or dt.date.fromisoformat(date).isoformat() != date or date in dates:
            raise ValueError("Invalid or duplicate date")
        dates.add(date)
        clean = {"date": date}
        for key, (lo, hi) in bounds.items():
            value = row.get(key)
            if (value is None and key != "weight") or number(value, lo, hi):
                clean[key] = value
            else:
                raise ValueError("Invalid measurement")
        note = row.get("note", "")
        if not isinstance(note, str) or len(note.encode("utf-16-le")) // 2 > 500:
            raise ValueError("Invalid measurement note")
        if note:
            clean["note"] = note
        clean_entries.append(clean)
    return dict(version=1, notesVersion=1, height=height, goals=clean_goals, goalPlanId=active, goalHistory=sorted(clean_history, key=lambda p:p["id"]),
                entries=sorted(clean_entries, key=lambda row: row["date"]))

