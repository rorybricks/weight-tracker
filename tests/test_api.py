import copy
import tempfile
import unittest
import secrets
from pathlib import Path

from app import create_app

HEADERS = {"X-Tracker-Request": "1"}
PASSWORD = "a-long-test-password"
SECRET = "test-secret-value-not-for-production-123456"

class APITest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.config = dict(TESTING=True, SECRET_KEY=SECRET, TRACKER_PASSWORD=PASSWORD,
                           DB_PATH=str(Path(self.temp.name) / "tracker.sqlite3"), SESSION_COOKIE_SECURE=False)
        self.app = create_app(self.config)
        self.a, self.b = self.app.test_client(), self.app.test_client()

    def tearDown(self):
        self.temp.cleanup()

    def login(self, client):
        r = client.post("/api/login", json={"password": PASSWORD}, headers=HEADERS)
        self.assertEqual(r.status_code, 200)

    def sync(self, client):
        r = client.get("/api/sync")
        self.assertEqual(r.status_code, 200)
        return r.json

    def write(self, client, snapshot):
        return client.put("/api/sync", json={**snapshot,"request_id":snapshot.get("request_id",secrets.token_hex(16))}, headers=HEADERS)

    def test_auth_and_shell(self):
        self.assertEqual(self.a.get("/api/sync").status_code, 401)
        self.assertEqual(self.a.post("/api/login", json={"password": PASSWORD}).status_code, 403)
        self.assertEqual(self.a.post("/api/login", json={"password": PASSWORD}, headers={**HEADERS, "Sec-Fetch-Site":"cross-site"}).status_code, 403)
        self.assertEqual(self.a.post("/api/login", json={"password":"wrong"}, headers=HEADERS).status_code, 401)
        self.login(self.a)
        self.assertEqual(self.a.get("/api/sync").headers["Cache-Control"], "no-store")
        self.assertEqual(self.a.post("/api/logout", json={}, headers=HEADERS).status_code, 200)
        self.assertEqual(self.a.get("/api/sync").status_code, 401)
        for path in ["/", "/index.html", "/sw.js", "/sync.js", "/manifest.webmanifest", "/icons/icon-192.png", "/health"]:
            r = self.a.get(path)
            self.assertEqual(r.status_code, 200, path)
            r.close()

    def test_sync_concurrency_delete_and_restart(self):
        self.login(self.a)
        self.login(self.b)
        a = self.sync(self.a)
        b = self.sync(self.b)
        a["state"]["entries"] = [{"date":"2026-12-27","weight":81.2,"fat":23.9,"waist":99}]
        a["state"]["goals"]["weight"] = 75
        result = self.write(self.a,a)
        self.assertEqual(result.status_code,200)
        self.assertEqual(result.json["revision"],1)
        b["state"]["entries"] = [{"date":"2026-12-28","weight":81,"fat":None,"waist":None}]
        self.assertEqual(self.write(self.b,b).status_code,409)
        b = self.sync(self.b)
        self.assertEqual(b["state"]["entries"][0]["weight"],81.2)
        b["state"]["entries"].append({"date":"2026-12-28","weight":81,"fat":None,"waist":None})
        self.assertEqual(self.write(self.b,b).status_code,200)
        current = self.sync(self.a)
        self.assertEqual(len(current["state"]["entries"]),2)
        self.assertEqual(self.write(self.a,current).json["revision"],2)
        current["state"]["entries"].pop(0)
        self.assertEqual(self.write(self.a,current).json["revision"],3)
        new_client = create_app(self.config).test_client()
        self.login(new_client)
        restored = self.sync(new_client)
        self.assertEqual(len(restored["state"]["entries"]),1)
        self.assertEqual(restored["revision"],3)
        self.assertEqual(restored["state"]["goals"]["weight"],75)
        self.assertEqual(restored["instance"],a["instance"])

    def test_idempotent_ack_after_another_device_writes(self):
        self.login(self.a); self.login(self.b)
        a = self.sync(self.a)
        a["state"]["entries"] = [{"date":"2026-12-27","weight":81,"fat":None,"waist":None}]
        a["request_id"] = secrets.token_hex(16)
        first = self.write(self.a,a)
        self.assertEqual(first.status_code,200)
        b = self.sync(self.b)
        b["state"]["entries"].append({"date":"2026-12-28","weight":80,"fat":None,"waist":None})
        self.assertEqual(self.write(self.b,b).status_code,200)
        replay = self.write(self.a,a)
        self.assertEqual(replay.json,first.json)
        self.assertEqual(self.sync(self.a)["revision"],2)
        a["state"]["entries"][0]["weight"]=82
        self.assertEqual(self.write(self.a,a).status_code,400)

    def test_notes_migration_sync_and_restore(self):
        import sqlite3, hashlib, json
        from contextlib import closing
        from backup import copy_database
        from restore import restore
        db = Path(self.config["DB_PATH"])
        with closing(sqlite3.connect(db)) as conn, conn:
            conn.execute("ALTER TABLE measurement DROP COLUMN note")
            conn.execute("INSERT INTO measurement VALUES('2026-12-27',81,24,99)")
        self.app = create_app(self.config)
        a,b = self.app.test_client(),self.app.test_client()
        self.login(a); self.login(b)
        legacy = self.sync(a)
        legacy["state"].pop("notesVersion")
        req = secrets.token_hex(16)
        digest = hashlib.sha256(json.dumps([legacy["instance"],legacy["revision"],legacy["state"]],sort_keys=True,separators=(",",":")).encode()).hexdigest()
        with closing(sqlite3.connect(db)) as conn,conn:
            conn.execute("INSERT INTO sync_receipt VALUES(?,?,?)",(req,digest,legacy["revision"]))
        self.assertEqual(self.write(a,{**legacy,"request_id":req}).status_code,200)
        current = self.sync(a); current["state"]["entries"][0]["note"] = "Wandeling 🌷 <test>\nGoed geslapen"
        self.assertEqual(self.write(a,current).status_code,200)
        received = self.sync(b)
        self.assertEqual(received["state"]["entries"][0]["note"],current["state"]["entries"][0]["note"])
        stale = copy.deepcopy(received); stale["state"].pop("notesVersion"); stale["state"]["entries"][0].pop("note")
        self.assertEqual(self.write(b,stale).status_code,426)
        for note in [123, None, "x"*501, "🌷"*251, "\ud800"]:
            invalid=copy.deepcopy(received);invalid["state"]["entries"][0]["note"]=note
            self.assertEqual(self.write(b,invalid).status_code,400)
        backups=db.parent/"notes-backups";backups.mkdir()
        source=backups/"notes.sqlite3";copy_database(db,source)
        received["state"]["entries"][0].pop("note")
        self.assertEqual(self.write(b,received).status_code,200)
        self.assertNotIn("note",self.sync(a)["state"]["entries"][0])
        restore(source,db,backups)
        self.assertEqual(self.sync(a)["state"]["entries"][0]["note"],current["state"]["entries"][0]["note"])

    def test_maintenance_mode_preserves_data_and_resumes(self):
        self.login(self.a)
        original=self.sync(self.a)
        self.app.config["MAINTENANCE_MODE"]=True
        self.assertTrue(self.sync(self.a)["maintenance"])
        self.assertEqual(self.b.get("/api/sync").status_code,401)
        self.assertEqual(self.a.get("/health").status_code,200)
        edited=copy.deepcopy(original)
        edited["state"]["entries"]=[{"date":"2026-12-29","weight":81,"fat":24,"waist":99,"note":"Queued"}]
        edited["request_id"]=secrets.token_hex(16)
        response=self.write(self.a,edited)
        self.assertEqual(response.status_code,503)
        self.assertEqual(response.headers["Retry-After"],"60")
        self.assertTrue(response.json["maintenance"])
        self.assertEqual(self.sync(self.a)["state"],original["state"])
        self.app.config["MAINTENANCE_MODE"]=False
        self.assertNotIn("maintenance",self.sync(self.a))
        self.assertEqual(self.write(self.a,edited).status_code,200)
        self.assertEqual(self.sync(self.a)["state"]["entries"],edited["state"]["entries"])
        self.assertEqual(self.write(self.a,edited).status_code,200)

    def test_validation(self):
        self.login(self.a)
        current = self.sync(self.a)
        for invalid in [
            {"date":"2026-02-31","weight":80},
            {"date":"2026-12-28","weight":True},
            {"date":"2026-12-28","weight":80,"fat":100},
            {"date":"2026-12-28","weight":80,"waist":-1},
        ]:
            p = copy.deepcopy(current); p["state"]["entries"]=[invalid]
            self.assertEqual(self.write(self.a,p).status_code,400)
        p = copy.deepcopy(current); p["instance"]="wrong"
        self.assertEqual(self.write(self.a,p).status_code,409)
        self.assertEqual(self.sync(self.a),current)

    def test_goal_history_upgrade_sync_and_backup(self):
        import sqlite3, hashlib, json
        from contextlib import closing
        from backup import copy_database
        from restore import restore
        # Simulate the prior schema with measurements and an existing receipt.
        with closing(sqlite3.connect(self.config["DB_PATH"])) as conn, conn:
            conn.execute("ALTER TABLE profile DROP COLUMN goal_history")
            conn.execute("ALTER TABLE profile DROP COLUMN goal_plan_id")
            conn.execute("UPDATE profile SET goal_weight=77, goal_date='2027-03-31'")
            conn.execute("INSERT INTO measurement(date,weight,fat,waist) VALUES('2026-12-01',82,24,100)")
            instance = conn.execute("SELECT instance FROM profile").fetchone()[0]
            legacy = dict(version=1, height=180.0, goals=dict(weight=77.0,fat=None,waist=None,targetDate='2027-03-31'),
                          entries=[dict(date='2026-12-01',weight=82.0,fat=24.0,waist=100.0)])
            req = secrets.token_hex(16)
            digest=hashlib.sha256(json.dumps([instance,0,legacy],sort_keys=True,separators=(",",":")).encode()).hexdigest()
            conn.execute("INSERT INTO sync_receipt VALUES(?,?,0)",(req,digest))
        app = create_app(self.config)
        a,b = app.test_client(), app.test_client()
        self.login(a); self.login(b)
        current=self.sync(a)
        self.assertEqual(current["state"]["goalHistory"],[])
        self.assertEqual(current["state"]["goals"]["weight"],77)
        self.assertEqual(self.write(a,dict(instance=instance,revision=0,state=legacy,request_id=req)).status_code,200)
        goals=dict(weight=76,fat=18,waist=None,targetDate="2027-03-31")
        record=dict(id="a"*32,startDate="2026-12-28",goals=goals,baseline=dict(weight=82,fat=24,waist=None))
        current["state"].update(goals=goals,goalPlanId=record["id"],goalHistory=[record])
        self.assertEqual(self.write(a,current).status_code,200)
        received=self.sync(b);self.assertEqual(received["state"]["goalHistory"],[record])
        invalid=copy.deepcopy(received);invalid["state"]["goals"]["weight"]=74
        self.assertEqual(self.write(b,invalid).status_code,400)
        invalid=copy.deepcopy(received);invalid["state"]["goalHistory"].append(record)
        self.assertEqual(self.write(b,invalid).status_code,400)
        stale=copy.deepcopy(received)
        del stale["state"]["goalHistory"];del stale["state"]["goalPlanId"]
        self.assertEqual(self.write(b,stale).status_code,426)
        self.assertEqual(self.sync(a),received)
        db=Path(self.config["DB_PATH"]); backups=db.parent/"backups";backups.mkdir()
        source=backups/"tracker-2026-12-28.sqlite3"
        copy_database(db,source)
        restore(source,db,backups)
        new=create_app(self.config).test_client();self.login(new)
        self.assertEqual(self.sync(new)["state"]["goalHistory"],[record])
        self.assertEqual(self.sync(new)["state"]["entries"],received["state"]["entries"])

    def test_rate_limit(self):
        for _ in range(5):
            self.assertEqual(self.a.post("/api/login",json={"password":"bad"},headers=HEADERS).status_code,401)
        self.assertEqual(self.a.post("/api/login",json={"password":PASSWORD},headers=HEADERS).status_code,429)

if __name__ == "__main__":
    unittest.main()
