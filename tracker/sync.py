"""Snapshot sync protocol, including idempotency and legacy receipt compatibility."""
import hashlib
import hmac
import json
import re
from flask import jsonify
from .database import snapshot
from .validation import validate_state
from .security import error, json_body

def register_sync(app, database):
    @app.get("/api/sync")
    def read_sync():
        with database() as conn:
            conn.execute("BEGIN")
            result = snapshot(conn)
            if app.config["MAINTENANCE_MODE"]:
                result["maintenance"] = True
            return jsonify(result)

    @app.put("/api/sync")
    def write_sync():
        if app.config["MAINTENANCE_MODE"]:
            response = jsonify(error="Maintenance mode", maintenance=True)
            response.status_code = 503
            response.headers["Retry-After"] = "60"
            return response
        payload = json_body()
        if not isinstance(payload, dict) or type(payload.get("revision")) is not int or not isinstance(payload.get("instance"), str) or not 1 <= len(payload["instance"]) <= 128 or not 0 <= payload["revision"] <= 2**63-1:
            return error("Invalid synchronization request", 400)
        request_id = payload.get("request_id")
        if not isinstance(request_id, str) or not re.fullmatch(r"[a-f0-9]{32}", request_id):
            return error("Invalid request ID", 400)
        try:
            payload["instance"].encode("utf-8")
            incoming = validate_state(payload.get("state"))
        except (ValueError, TypeError, OverflowError):
            return error("Invalid measurement snapshot", 400)
        digest = hashlib.sha256(json.dumps([payload["instance"], payload["revision"], incoming], sort_keys=True, separators=(",", ":")).encode()).hexdigest()
        with database() as conn:
            conn.execute("BEGIN IMMEDIATE")
            current = snapshot(conn)
            receipt = conn.execute("SELECT digest,revision FROM sync_receipt WHERE request_id=?", (request_id,)).fetchone()
            if payload["instance"] == current["instance"] and receipt:
                # Previously acknowledged writes may use the old snapshot digest.
                legacy_retry = False
                if "notesVersion" not in payload["state"] and not any(e.get("note") for e in incoming["entries"]):
                    legacy = {k:v for k,v in incoming.items() if k != "notesVersion"}
                    candidates = [legacy]
                    if "goalHistory" not in payload["state"]:
                        candidates.append({k:v for k,v in legacy.items() if k not in ("goalPlanId","goalHistory")})
                    legacy_retry = any(hmac.compare_digest(receipt["digest"], hashlib.sha256(json.dumps([payload["instance"], payload["revision"], candidate], sort_keys=True, separators=(",", ":")).encode()).hexdigest()) for candidate in candidates)
                if not hmac.compare_digest(receipt["digest"], digest) and not legacy_retry:
                    return error("Request ID reused with different data", 400)
                return jsonify(instance=current["instance"], revision=receipt["revision"], state=incoming)
            if payload["instance"] != current["instance"] or payload["revision"] != current["revision"]:
                return jsonify(current), 409
            if "goalHistory" not in payload["state"] and (current["state"]["goalHistory"] or current["state"]["goalPlanId"] is not None):
                return error("Refresh the application before synchronizing goal history", 426)
            if "notesVersion" not in payload["state"] and (any(e.get("note") for e in current["state"]["entries"]) or any(e.get("note") for e in incoming["entries"])):
                return error("Refresh the application before synchronizing measurement notes", 426)
            if incoming != current["state"]:
                goals = incoming["goals"]
                conn.execute("UPDATE profile SET revision=revision+1,height=?,goal_weight=?,goal_fat=?,goal_waist=?,goal_date=?,goal_plan_id=?,goal_history=? WHERE id=1",
                             (incoming["height"], goals["weight"], goals["fat"], goals["waist"], goals["targetDate"], incoming["goalPlanId"], json.dumps(incoming["goalHistory"], separators=(",", ":"))))
                conn.execute("DELETE FROM measurement")
                conn.executemany("INSERT INTO measurement(date,weight,fat,waist,note) VALUES(:date,:weight,:fat,:waist,:note)", [{**row, "note": row.get("note", "")} for row in incoming["entries"]])
            result = snapshot(conn)
            conn.execute("INSERT INTO sync_receipt VALUES(?,?,?)", (request_id, digest, result["revision"]))
            return jsonify(result)

