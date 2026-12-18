import os, tempfile
from pathlib import Path

tmp = tempfile.TemporaryDirectory()
os.environ["DATABASE_URL"] = "sqlite:///" + str(Path(tmp.name) / "test.db")
os.environ["UPLOAD_DIR"] = str(Path(tmp.name) / "uploads")
from nirai.db import Base, engine, Session, User
from nirai.seed import seed
from nirai.security import password_hash
from nirai.main import app
from fastapi.testclient import TestClient

Base.metadata.create_all(engine)
seed("test-password")
L = 10_000_000


def client(role):
    c = TestClient(app, headers={"X-Nirai-Client": "1"})
    assert (
        c.post(
            "/api/login",
            json={"email": role + "@nirai.local", "password": "test-password"},
        ).status_code
        == 200
    )
    return c


def calculate(c, only=False, id="coastal"):
    r = c.post(f"/api/projects/{id}/plans", json={"local_only": only})
    assert r.status_code == 200, r.text
    return r.json()


def test_full_acceptance():
    officer, reviewer, policy = client("officer"), client("reviewer"), client("policy")
    a = calculate(officer, True)
    assert (a["data"]["total"], a["data"]["gap"]) == (70 * L, 50 * L)
    b = calculate(officer)
    assert (b["data"]["covered"], b["data"]["gap"], b["data"]["pending"]) == (
        58 * L,
        12 * L,
        12 * L,
    )
    ev = officer.post(
        "/api/projects/coastal/evidence",
        data={"kind": "Inspection report"},
        files={"file": ("inspection.txt", b"Fictional inspection", "text/plain")},
    )
    assert ev.status_code == 200, ev.text
    path = "/api/projects/coastal/evidence/" + ev.json()["id"] + "/review"
    assert (
        officer.post(
            path, json={"status": "Accepted", "reason": "Reviewed"}
        ).status_code
        == 403
    )
    assert (
        reviewer.post(
            path, json={"status": "Accepted", "reason": "Fictional inspection accepted"}
        ).status_code
        == 200
    )
    c = calculate(officer)
    assert c["data"]["covered"] == 70 * L and c["data"]["gap"] == 0
    duplicate = c["data"]["lines"] + [c["data"]["lines"][1]]
    reject = officer.post(
        f"/api/projects/coastal/plans/{c['id']}/validate", json={"lines": duplicate}
    )
    assert reject.status_code == 422 and "Duplicate expense" in reject.text
    r = policy.post(
        "/api/schemes/roads-v1/amend",
        json={"ceiling": 10 * L, "reason": "Fictional ceiling revised"},
    )
    assert r.status_code == 200, r.text
    rid = r.json()["id"]
    assert policy.post(f"/api/schemes/{rid}/publish").status_code == 403
    assert reviewer.post(f"/api/schemes/{rid}/publish").status_code == 200
    d = calculate(officer)
    assert d["data"]["covered"] == 67 * L and d["data"]["gap"] == 3 * L
    saved = officer.get("/api/projects/coastal").json()["plans"]
    assert next(p for p in saved if p["id"] == c["id"])["data"]["gap"] == 0
    assert any(
        ch["rule"]["version"] == 2
        for ch in d["data"]["checks"]
        if ch["fund"] == "Sample Roads Fund"
    )
    for fmt, magic in [("pdf", b"%PDF"), ("docx", b"PK"), ("xlsx", b"PK")]:
        r = officer.get("/api/projects/coastal/export/" + fmt)
        assert r.status_code == 200 and r.content.startswith(magic)
    assert (
        officer.post(
            "/api/projects/coastal/ask", json={"question": "Why pending?"}
        ).json()["available"]
        is False
    )


def test_geography_and_expiry():
    officer = client("officer")
    hill = calculate(officer, id="hill")["data"]
    assert any(
        c["status"] == "Fail" and c["fund"] == "Sample Water Fund"
        for c in hill["checks"]
    )
    assert any(
        c["status"] == "Pending" and c["fund"] == "Sample Hill Water Fund"
        for c in hill["checks"]
    )
    plain = calculate(officer, id="plain")["data"]
    assert any(
        c["fund"] == "Sample Desert Access Fund" and c["status"] == "Fail"
        for c in plain["checks"]
    )


def test_permissions_and_stale_edit():
    with Session.begin() as db:
        db.add(
            User(
                email="limited@test.local",
                password=password_hash("test-password"),
                role="officer",
                district="Idukki",
            )
        )
    limited = TestClient(app, headers={"X-Nirai-Client": "1"})
    assert (
        limited.post(
            "/api/login",
            json={"email": "limited@test.local", "password": "test-password"},
        ).status_code
        == 200
    )
    assert limited.get("/api/projects/coastal").status_code == 404
    assert len(limited.get("/api/projects").json()) == 1
    officer = client("officer")
    p = officer.get("/api/projects/hill").json()
    payload = {
        **p["data"],
        "name": p["name"],
        "state": p["state"],
        "district": p["district"],
        "version": p["version"],
    }
    assert officer.put("/api/projects/hill", json=payload).status_code == 200
    assert officer.put("/api/projects/hill", json=payload).status_code == 409
    auditor = client("auditor")
    assert auditor.post("/api/projects/coastal/plans", json={}).status_code == 403


def test_worker_import_and_localized_reports():
    from nirai.worker import process_one
    from nirai.main import STORE
    from nirai.exports import export
    import fitz

    policy, reviewer, officer = client("policy"), client("reviewer"), client("officer")
    r = policy.post(
        "/api/policy/import",
        files={
            "file": ("test.txt", b"Fictional source clause on page 1", "text/plain")
        },
    )
    assert r.status_code == 200, r.text
    assert process_one(STORE)
    job = r.json()["id"]
    r = policy.post(
        "/api/policy/rules",
        json={
            "fund": "Test Fund",
            "state": "Kerala",
            "category": "roads",
            "ceiling": L,
            "start": "2026-04-01",
            "end": "2027-03-31",
            "agency": "Gram Panchayat",
            "authority": "Fictional",
            "clause": "1",
            "page": 1,
            "job_id": job,
        },
    )
    assert r.status_code == 200, r.text
    assert (
        reviewer.post("/api/schemes/" + r.json()["id"] + "/publish").status_code == 200
    )
    plan = calculate(officer)["data"]
    for lang in ("en", "ta", "hi"):
        pdf, _ = export(plan, "pdf", lang)
        with fitz.open(stream=pdf, filetype="pdf") as doc:
            assert len(doc) > 0 and "70.00 lakh" in "".join(p.get_text() for p in doc)
    r = officer.post("/api/projects/coastal/exports", json={"format": "xlsx"})
    assert r.status_code == 200
    assert process_one(STORE)
    assert officer.get(
        "/api/projects/coastal/jobs/" + r.json()["id"] + "/download"
    ).content.startswith(b"PK")
