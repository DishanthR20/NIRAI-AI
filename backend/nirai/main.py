import os, uuid, time, csv, io, json, hashlib
from pathlib import Path
from collections import defaultdict, deque
from datetime import date
from fastapi import (
    FastAPI,
    Depends,
    HTTPException,
    Request,
    Response,
    UploadFile,
    File,
    Form,
)
from fastapi.responses import FileResponse, StreamingResponse
from sqlalchemy import select, update
from pydantic import BaseModel, Field
from .db import *
from .security import *
from .engine import optimize, validate, check
from .exports import export
from .rag import answer

app = FastAPI(title="NIRAI AI", version="1.0")
STORE = Path(os.getenv("UPLOAD_DIR", "./uploads"))
STORE.mkdir(parents=True, exist_ok=True)
SAMPLE = Path(os.getenv("SAMPLE_DIR", "./sample"))


def uid():
    return uuid.uuid4().hex


def db_session():
    with Session() as db:
        yield db


def current(request: Request, db=Depends(db_session)):
    u = session_user(db, request.cookies.get("nirai_session"))
    if not u:
        raise HTTPException(401, "Sign in required")
    if (
        request.method not in ("GET", "HEAD", "OPTIONS")
        and request.headers.get("x-nirai-client") != "1"
    ):
        raise HTTPException(403, "Missing request protection header")
    return u


def allow(u, *roles):
    if u.role not in roles:
        raise HTTPException(403, "Permission denied")


def get_project(db, u, id):
    p = db.get(Project, id)
    if not p or u.district not in ("*", p.district):
        raise HTTPException(404, "Project not found")
    return p


def rows(db, model, *filters):
    return [record(x) for x in db.scalars(select(model).where(*filters))]


def official(db):
    return rows(db, Rule, Rule.status == "Published")


def audit(db, u, p, action, detail):
    db.add(Audit(id=uid(), project_id=p, actor=u.email, action=action, detail=detail))


def touch(db, p, version):
    result = db.execute(
        update(Project)
        .where(Project.id == p.id, Project.version == version)
        .values(version=version + 1, updated=now())
    )
    if result.rowcount != 1:
        raise HTTPException(409, "Record changed; refresh and retry")
    db.refresh(p)


def evidence(db, p):
    return rows(db, Evidence, Evidence.project_id == p.id)


def plans(db, p):
    return [
        record(x)
        for x in db.scalars(
            select(Plan).where(Plan.project_id == p.id).order_by(Plan.created.desc())
        )
    ]


def new_plan(db, u, p, mode, local_only=False, scenario=None):
    snap = record(p)
    if scenario is not None:
        snap = {**snap, "data": {**snap["data"], "local_budget": scenario}}
    try:
        result = optimize(snap, official(db), evidence(db, p), mode, local_only)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    plan = Plan(id=uid(), project_id=p.id, data=result)
    db.add(plan)
    audit(
        db,
        u,
        p.id,
        "Plan saved",
        {"plan": plan.id, "gap": result["gap"], "scenario": scenario},
    )
    db.commit()
    return record(plan)


class Login(BaseModel):
    email: str
    password: str


attempts = defaultdict(deque)


@app.get("/api/health")
def health(db=Depends(db_session)):
    db.execute(select(1))
    return {"status": "ready", "model_configured": bool(os.getenv("OLLAMA_URL"))}


@app.post("/api/login")
def login(body: Login, request: Request, response: Response, db=Depends(db_session)):
    if request.headers.get("x-nirai-client") != "1":
        raise HTTPException(403, "Missing request protection header")
    q = attempts[request.client.host]
    t = time.time()
    while q and t - q[0] > 60:
        q.popleft()
    if len(q) >= 12:
        raise HTTPException(429, "Try again in one minute")
    q.append(t)
    u = db.get(User, body.email.lower().strip())
    if not u or len(body.password) > 200 or not verify(body.password, u.password):
        raise HTTPException(401, "Invalid credentials")
    response.set_cookie(
        "nirai_session",
        issue(db, u),
        httponly=True,
        samesite="strict",
        secure=os.getenv("SECURE_COOKIE") == "1",
        max_age=28800,
    )
    return {"email": u.email, "role": u.role, "district": u.district}


@app.get("/api/me")
def me(u=Depends(current)):
    return {"email": u.email, "role": u.role, "district": u.district}


@app.post("/api/logout")
def logout(req: Request, res: Response, u=Depends(current), db=Depends(db_session)):
    token = db.get(Token, digest(req.cookies["nirai_session"]))
    db.delete(token)
    db.commit()
    res.delete_cookie("nirai_session")
    return {"ok": True}


@app.get("/api/projects")
def list_projects(u=Depends(current), db=Depends(db_session)):
    ps = rows(
        db, Project, *([Project.district == u.district] if u.district != "*" else [])
    )
    for p in ps:
        latest = plans(db, db.get(Project, p["id"]))
        p["latest"] = latest[0]["data"] if latest else None
    return ps


class Work(BaseModel):
    id: str = Field(min_length=1, max_length=80)
    name: str = Field(min_length=1, max_length=160)
    category: str
    cost: int = Field(ge=1, le=10**12)
    priority: int = Field(default=3, ge=1, le=5)
    quantity: float = Field(default=1, gt=0)
    unit: str = "lot"


class ProjectInput(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    state: str
    district: str
    village: str
    agency: str = "Gram Panchayat"
    date: date
    fy: str
    description: str
    households: int | None = Field(default=None, ge=0)
    local_budget: int = Field(ge=0, le=10**12)
    items: list[Work] = Field(min_length=1, max_length=100)
    version: int | None = None


def project_data(b):
    data = b.model_dump(mode="json", exclude={"name", "state", "district", "version"})
    if len({i.id for i in b.items}) != len(b.items):
        raise HTTPException(422, "Duplicate work ID")
    return data


@app.post("/api/projects")
def create(b: ProjectInput, u=Depends(current), db=Depends(db_session)):
    allow(u, "officer", "admin")
    if u.district not in ("*", b.district):
        raise HTTPException(403, "Outside assigned geography")
    p = Project(
        id=uid(),
        name=b.name,
        state=b.state,
        district=b.district,
        owner=u.email,
        data=project_data(b),
    )
    db.add(p)
    audit(db, u, p.id, "Project created", {})
    db.commit()
    return record(p)


@app.put("/api/projects/{id}")
def edit(id: str, b: ProjectInput, u=Depends(current), db=Depends(db_session)):
    allow(u, "officer", "admin")
    p = get_project(db, u, id)
    if p.status not in ("Draft", "Changes requested"):
        raise HTTPException(409, "Review must request changes first")
    if u.district not in ("*", b.district):
        raise HTTPException(403, "Outside assigned geography")
    touch(db, p, b.version)
    old = record(p)
    p.name = b.name
    p.state = b.state
    p.district = b.district
    p.data = project_data(b)
    audit(db, u, id, "Project revised", {"previous": old})
    db.commit()
    return record(p)


@app.get("/api/projects/{id}")
def detail(id: str, u=Depends(current), db=Depends(db_session)):
    p = get_project(db, u, id)
    return {
        **record(p),
        "evidence": evidence(db, p),
        "plans": plans(db, p),
        "history": rows(db, Audit, Audit.project_id == id),
        "rules": official(db),
    }


class PlanInput(BaseModel):
    mode: str = "coverage"
    local_only: bool = False
    local_budget: int | None = Field(default=None, ge=0, le=10**12)


@app.post("/api/projects/{id}/plans")
def plan(id: str, b: PlanInput, u=Depends(current), db=Depends(db_session)):
    allow(u, "officer", "admin", "reviewer")
    return new_plan(db, u, get_project(db, u, id), b.mode, b.local_only, b.local_budget)


@app.post("/api/projects/{id}/plans/{pid}/validate")
def duplicate(id: str, pid: str, b: dict, u=Depends(current), db=Depends(db_session)):
    get_project(db, u, id)
    p = db.get(Plan, pid)
    if not p or p.project_id != id:
        raise HTTPException(404)
    try:
        validate({**p.data, "lines": b.get("lines", [])})
    except (ValueError, KeyError, TypeError) as e:
        raise HTTPException(422, str(e))
    return {"valid": True}


@app.post("/api/projects/{id}/evidence")
async def upload(
    id: str,
    kind: str = Form(...),
    file: UploadFile = File(...),
    u=Depends(current),
    db=Depends(db_session),
):
    allow(u, "officer", "admin")
    p = get_project(db, u, id)
    content = await file.read(10_000_001)
    suffix = Path(file.filename or "").suffix.lower()
    if len(content) > 10_000_000 or suffix not in (
        ".pdf",
        ".txt",
        ".csv",
        ".png",
        ".jpg",
        ".jpeg",
    ):
        raise HTTPException(422, "Use PDF, TXT, CSV or image under 10 MB")
    if suffix == ".pdf" and not content.startswith(b"%PDF"):
        raise HTTPException(422, "Invalid PDF")
    eid = uid()
    (STORE / eid).write_bytes(content)
    item = Evidence(
        id=eid,
        project_id=id,
        kind=kind,
        filename=Path(file.filename).name,
        status="Pending",
        author=u.email,
        data={"sha256": hashlib.sha256(content).hexdigest(), "size": len(content)},
    )
    db.add(item)
    audit(db, u, id, "Evidence uploaded", {"id": eid, "kind": kind})
    db.commit()
    return record(item)


@app.get("/api/projects/{id}/evidence/{eid}")
def download_evidence(id: str, eid: str, u=Depends(current), db=Depends(db_session)):
    get_project(db, u, id)
    e = db.get(Evidence, eid)
    if not e or e.project_id != id:
        raise HTTPException(404)
    return FileResponse(
        STORE / eid, filename=e.filename, media_type="application/octet-stream"
    )


class Decision(BaseModel):
    status: str
    reason: str = Field(min_length=3, max_length=2000)


@app.post("/api/projects/{id}/evidence/{eid}/review")
def review_evidence(
    id: str, eid: str, b: Decision, u=Depends(current), db=Depends(db_session)
):
    allow(u, "reviewer")
    get_project(db, u, id)
    e = db.get(Evidence, eid)
    if not e or e.project_id != id:
        raise HTTPException(404)
    if e.author == u.email or b.status not in ("Accepted", "Rejected"):
        raise HTTPException(422, "Independent evidence review required")
    e.status = b.status
    e.data = {**e.data, "reviewer": u.email, "reason": b.reason}
    audit(db, u, id, "Evidence " + b.status, {"id": eid, "reason": b.reason})
    db.commit()
    return record(e)


@app.post("/api/projects/{id}/review")
def review(id: str, b: Decision, u=Depends(current), db=Depends(db_session)):
    p = get_project(db, u, id)
    if b.status in ("Under review", "Resubmitted"):
        allow(u, "officer", "admin")
        if (p.status, b.status) not in (
            ("Draft", "Under review"),
            ("Changes requested", "Resubmitted"),
        ):
            raise HTTPException(409, "Invalid transition")
    elif b.status in ("Changes requested", "Recommended"):
        allow(u, "reviewer")
        if p.owner == u.email or p.status not in ("Under review", "Resubmitted"):
            raise HTTPException(409, "Independent review required")
        if b.status == "Recommended":
            latest = plans(db, p)
            if (
                not latest
                or latest[0]["data"]["gap"]
                or latest[0]["data"]["pending"]
                or latest[0]["data"]["snapshot"]["project"]["version"] != p.version
                or latest[0]["data"]["snapshot"]["project"]["data"]["local_budget"]
                != p.data["local_budget"]
            ):
                raise HTTPException(422, "Current complete verified plan required")
            fresh = optimize(record(p), official(db), evidence(db, p))
            if (
                fresh["gap"]
                or fresh["pending"]
                or fresh["snapshot"]["rules"] != latest[0]["data"]["snapshot"]["rules"]
                or fresh["snapshot"]["evidence"]
                != latest[0]["data"]["snapshot"]["evidence"]
            ):
                raise HTTPException(422, "Policy or evidence changed; recalculate")
    else:
        raise HTTPException(422, "Invalid status")
    p.status = b.status
    audit(db, u, id, "Review: " + b.status, {"reason": b.reason})
    db.commit()
    return record(p)


@app.get("/api/schemes")
def schemes(u=Depends(current), db=Depends(db_session)):
    return rows(db, Rule)


@app.get("/api/schemes/{id}/source")
def source(id: str, u=Depends(current), db=Depends(db_session)):
    r = db.get(Rule, id)
    if not r:
        raise HTTPException(404)
    return Response(r.data["text"], media_type="text/plain")


class Amendment(BaseModel):
    ceiling: int = Field(ge=0, le=10**12)
    reason: str = Field(min_length=3)


@app.post("/api/schemes/{id}/amend")
def amend(id: str, b: Amendment, u=Depends(current), db=Depends(db_session)):
    allow(u, "policy")
    r = db.get(Rule, id)
    if not r or r.status != "Published":
        raise HTTPException(404)
    item = Rule(
        id=uid(),
        fund=r.fund,
        state=r.state,
        category=r.category,
        ceiling=b.ceiling,
        version=r.version + 1,
        status="Draft",
        author=u.email,
        data={
            **r.data,
            "balance": b.ceiling,
            "clause": "§ 1.1 (amended)",
            "supersedes": id,
            "text": f"Fictional amendment: ceiling INR {b.ceiling / 100:,.2f}. "
            + b.reason,
        },
    )
    db.add(item)
    db.commit()
    return record(item)


@app.post("/api/schemes/{id}/publish")
def publish(id: str, u=Depends(current), db=Depends(db_session)):
    allow(u, "reviewer", "admin")
    r = db.get(Rule, id)
    if not r or r.status != "Draft" or r.author == u.email:
        raise HTTPException(422, "Independent draft review required")
    old = db.get(Rule, r.data["supersedes"]) if r.data.get("supersedes") else None
    if old and old.status != "Published":
        raise HTTPException(409, "Superseded rule no longer current")
    if old:
        old.status = "Superseded"
    r.status = "Published"
    for p in db.scalars(select(Project).where(Project.state == r.state)):
        audit(
            db, u, p.id, "Policy changed", {"old": old.id if old else None, "new": r.id}
        )
    db.commit()
    return record(r)


@app.post("/api/projects/{id}/ask")
def ask(id: str, b: dict, u=Depends(current), db=Depends(db_session)):
    p = get_project(db, u, id)
    return answer(
        str(b.get("question", ""))[:1000], record(p), official(db), plans(db, p)
    )


@app.get("/api/projects/{id}/export/{fmt}")
def report(
    id: str, fmt: str, lang: str = "en", u=Depends(current), db=Depends(db_session)
):
    p = get_project(db, u, id)
    pp = plans(db, p)
    if not pp:
        raise HTTPException(409, "Calculate a plan before exporting")
    try:
        content, media = export(pp[0]["data"], fmt, lang)
    except ValueError as e:
        raise HTTPException(422, str(e))
    return StreamingResponse(
        io.BytesIO(content),
        media_type=media,
        headers={"Content-Disposition": f'attachment; filename="nirai-{id}.{fmt}"'},
    )


class Invite(BaseModel):
    email: str
    role: str
    district: str


@app.get("/api/users")
def users(u=Depends(current), db=Depends(db_session)):
    allow(u, "admin")
    return [
        {"email": x.email, "role": x.role, "district": x.district}
        for x in db.scalars(select(User))
    ]


@app.post("/api/users")
def invite(b: Invite, u=Depends(current), db=Depends(db_session)):
    allow(u, "admin")
    if b.role not in ("officer", "reviewer", "policy", "admin", "auditor") or db.get(
        User, b.email
    ):
        raise HTTPException(422, "Invalid role or existing account")
    password = secrets.token_urlsafe(15)
    db.add(
        User(
            email=b.email,
            password=password_hash(password),
            role=b.role,
            district=b.district,
        )
    )
    db.commit()
    return {"temporary_password": password}


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = Field(min_length=12, max_length=200)


@app.post("/api/account/password")
def change_password(b: PasswordChange, u=Depends(current), db=Depends(db_session)):
    if not verify(b.current_password, u.password):
        raise HTTPException(403, "Current password incorrect")
    u.password = password_hash(b.new_password)
    for token in db.scalars(select(Token).where(Token.email == u.email)):
        db.delete(token)
    db.commit()
    return {"ok": True}


class ProgressInput(BaseModel):
    milestone: str = Field(min_length=3, max_length=200)
    approval_reference: str = ""
    expenditure: int = Field(ge=0, le=10**12)
    actual_households: int | None = Field(default=None, ge=0)
    note: str = ""


@app.post("/api/projects/{id}/progress")
def progress(id: str, b: ProgressInput, u=Depends(current), db=Depends(db_session)):
    allow(u, "officer", "admin")
    p = get_project(db, u, id)
    existing = p.data.get("milestones", [])
    if sum(x["expenditure"] for x in existing) + b.expenditure > sum(
        i["cost"] for i in p.data["items"]
    ):
        raise HTTPException(422, "Recorded expenditure exceeds project estimate")
    entry = {**b.model_dump(), "created": now(), "actor": u.email}
    p.data = {**p.data, "milestones": [*existing, entry]}
    audit(db, u, id, "Progress recorded", entry)
    db.commit()
    return record(p)


@app.post("/api/projects/{id}/exports")
def queue_export(id: str, b: dict, u=Depends(current), db=Depends(db_session)):
    p = get_project(db, u, id)
    pp = plans(db, p)
    if not pp:
        raise HTTPException(409, "Calculate a plan first")
    if b.get("format") not in ("pdf", "docx", "xlsx"):
        raise HTTPException(422, "Unsupported format")
    j = Job(
        id=uid(),
        project_id=id,
        status="Queued",
        data={
            "format": b["format"],
            "lang": b.get("lang", "en"),
            "plan": pp[0]["data"],
            "type": "export",
        },
    )
    db.add(j)
    db.commit()
    return {"id": j.id, "status": j.status}


@app.get("/api/projects/{id}/jobs/{jid}")
def job_status(id: str, jid: str, u=Depends(current), db=Depends(db_session)):
    get_project(db, u, id)
    j = db.get(Job, jid)
    if not j or j.project_id != id:
        raise HTTPException(404)
    return {"id": jid, "status": j.status}


@app.get("/api/projects/{id}/jobs/{jid}/download")
def job_download(id: str, jid: str, u=Depends(current), db=Depends(db_session)):
    get_project(db, u, id)
    j = db.get(Job, jid)
    if not j or j.project_id != id or j.status != "Completed":
        raise HTTPException(404)
    return FileResponse(
        STORE / j.id,
        filename=f"nirai-{id}.{j.data['format']}",
        media_type="application/octet-stream",
    )


@app.post("/api/policy/import")
async def import_policy(
    file: UploadFile = File(...), u=Depends(current), db=Depends(db_session)
):
    allow(u, "policy", "admin")
    suffix = Path(file.filename or "").suffix.lower()
    content = await file.read(10_000_001)
    if (
        suffix not in (".pdf", ".csv", ".txt")
        or len(content) > 10_000_000
        or (suffix == ".pdf" and not content.startswith(b"%PDF"))
    ):
        raise HTTPException(422, "Invalid PDF, CSV or TXT")
    j = Job(
        id=uid(),
        project_id="policy",
        status="Queued",
        data={
            "type": "policy-import",
            "suffix": suffix,
            "filename": Path(file.filename).name,
            "actor": u.email,
        },
    )
    (STORE / j.id).write_bytes(content)
    db.add(j)
    db.commit()
    return {"id": j.id, "status": j.status}


@app.get("/api/policy/imports")
def imports(u=Depends(current), db=Depends(db_session)):
    allow(u, "policy", "admin", "reviewer")
    return rows(db, Job, Job.project_id == "policy")


class RuleInput(BaseModel):
    fund: str = Field(min_length=3, max_length=100)
    state: str
    category: str
    ceiling: int = Field(ge=0, le=10**12)
    start: date
    end: date
    agency: str
    authority: str
    evidence: str = ""
    clause: str
    page: int = Field(ge=1)
    job_id: str


@app.post("/api/policy/rules")
def create_rule(b: RuleInput, u=Depends(current), db=Depends(db_session)):
    allow(u, "policy")
    j = db.get(Job, b.job_id)
    if not j or j.project_id != "policy" or j.status != "Completed":
        raise HTTPException(422, "Completed guidance import required")
    pages = j.data.get("pages", [])
    if b.page > len(pages):
        raise HTTPException(422, "Invalid source page")
    if b.end < b.start:
        raise HTTPException(422, "End date must follow start")
    if db.scalar(select(Rule).where(Rule.fund == b.fund, Rule.status == "Published")):
        raise HTTPException(409, "Use an amendment for existing fund")
    r = Rule(
        id=uid(),
        fund=b.fund,
        state=b.state,
        category=b.category,
        ceiling=b.ceiling,
        version=1,
        status="Draft",
        author=u.email,
        data={
            "start": str(b.start),
            "end": str(b.end),
            "agencies": [b.agency],
            "authority": b.authority,
            "evidence": b.evidence or None,
            "clause": b.clause,
            "page": b.page,
            "source": j.data["filename"],
            "source_job": j.id,
            "text": pages[b.page - 1],
            "balance": b.ceiling,
            "share": 100,
        },
    )
    db.add(r)
    db.commit()
    return record(r)


@app.get("/api/policy/imports/{jid}/source")
def import_source(jid: str, u=Depends(current), db=Depends(db_session)):
    allow(u, "policy", "admin", "reviewer")
    j = db.get(Job, jid)
    if not j or j.project_id != "policy":
        raise HTTPException(404)
    return FileResponse(
        STORE / j.id, filename=j.data["filename"], media_type="application/octet-stream"
    )
