import React, { useEffect, useState, FormEvent, ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { locales, Lang } from "./locales";
import { User, Project, Plan, Rule, Work, PlanData, Evidence } from "./types";
import "./style.css";
import { SampleMap } from "./Extra";
const L = 10000000;
const money = (n: number) =>
  "₹" + (n / L).toLocaleString("en-IN", { maximumFractionDigits: 2 }) + " L";
const short = (s: string) => s.slice(0, 10);
async function api<T>(url: string, method = "GET", body?: unknown): Promise<T> {
  const form = body instanceof FormData;
  const res = await fetch("/api" + url, {
    method,
    headers: {
      "X-Nirai-Client": "1",
      ...(!form ? { "Content-Type": "application/json" } : {}),
    },
    body: body === undefined ? undefined : form ? body : JSON.stringify(body),
  });
  if (!res.ok) {
    const r = await res.json().catch(() => ({ detail: res.statusText }));
    throw Error(
      typeof r.detail === "string" ? r.detail : JSON.stringify(r.detail),
    );
  }
  return res.json();
}
const Badge = ({ s }: { s: string }) => (
  <span
    className={
      "badge " +
      (["Pass", "Accepted", "Published", "Recommended"].includes(s)
        ? "good"
        : ["Fail", "Rejected", "Superseded"].includes(s)
          ? "bad"
          : ["Pending", "Changes requested"].includes(s)
            ? "warn"
            : "neutral")
    }
  >
    {s}
  </span>
);
const Empty = ({ children }: { children: ReactNode }) => (
  <div className="empty">{children}</div>
);
function App() {
  const [user, setUser] = useState<User | null>(null),
    [ready, setReady] = useState(false),
    [route, setRoute] = useState(location.hash.slice(1) || "/"),
    [lang, setLang] = useState<Lang>(
      (localStorage.getItem("nirai-lang") as Lang) || "en",
    ),
    [projects, setProjects] = useState<Project[]>([]),
    [loc, setLoc] = useState("All"),
    [fy, setFy] = useState("2026-27"),
    [err, setErr] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState(""),
    [account, setAccount] = useState(false);
  const t = (s: string) => (locales[lang] as Record<string, string>)[s] || s;
  const go = (p: string) => {
    location.hash = p;
    setAccount(false);
    setErr("");
    setNotice("");
  };
  useEffect(() => {
    const f = () => setRoute(location.hash.slice(1) || "/");
    window.addEventListener("hashchange", f);
    api<User>("/me")
      .then(setUser)
      .catch(() => null)
      .finally(() => setReady(true));
    return () => window.removeEventListener("hashchange", f);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
    localStorage.setItem("nirai-lang", lang);
  }, [lang]);
  const refresh = async () => {
    if (user) setProjects(await api<Project[]>("/projects"));
  };
  useEffect(() => {
    refresh().catch((e) => setErr(e.message));
  }, [user, route]);
  const run = async (fn: () => Promise<unknown>, msg = "Saved") => {
    setErr("");
    setNotice("");
    setBusy(true);
    try {
      await fn();
      await refresh();
      setNotice(msg);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const [email, setEmail] = useState("officer@nirai.local"),
    [password, setPassword] = useState("");
  const login = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      setUser(await api<User>("/login", "POST", { email, password }));
      setPassword("");
      go("/");
    }, "Signed in");
  };
  const scoped = projects.filter(
    (p) => (loc === "All" || p.state === loc) && p.data.fy === fy,
  );
  const nav = [
    ["Overview", "/"],
    ["Projects", "/projects"],
    ["Schemes", "/schemes"],
    ["Reviews", "/reviews"],
    ["Reports", "/reports"],
  ];
  const canWrite = user && ["officer", "admin"].includes(user.role);
  return (
    <>
      <header>
        <div className="head-inner">
          <button className="brand" onClick={() => go("/")}>
            <span className="mark">
              <svg width="31" height="31" viewBox="0 0 32 32" fill="none">
                <path
                  d="M5 25V10l8-5v20M15 25V14l7-5v16M24 25V5l3 2v18M3 26h27"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span>
              NIRAI <b>AI</b>
              <small>PUBLIC DEVELOPMENT</small>
            </span>
          </button>
          {user && (
            <nav>
              {nav.map(([n, p]) => (
                <button
                  key={p}
                  className={
                    (p === "/" ? route === "/" : route.startsWith(p))
                      ? "active"
                      : ""
                  }
                  onClick={() => go(p)}
                >
                  {t(n)}
                </button>
              ))}
            </nav>
          )}
          <div className="right">
            <select
              aria-label="Language"
              value={lang}
              onChange={(e) => setLang(e.target.value as Lang)}
            >
              <option value="en">EN</option>
              <option value="ta">தமிழ்</option>
              <option value="hi">हिन्दी</option>
            </select>
            {user && (
              <>
                <button
                  className="bell"
                  aria-label="Review notifications"
                  onClick={() => go("/reviews")}
                >
                  Reviews{" "}
                  <span>
                    {
                      projects.filter(
                        (p) =>
                          p.status === "Under review" ||
                          p.status === "Changes requested",
                      ).length
                    }
                  </span>
                </button>
                <div className="account">
                  <button
                    className="account-toggle"
                    onClick={() => setAccount(!account)}
                    aria-expanded={account}
                  >
                    <span className="avatar">{user.role[0].toUpperCase()}</span>
                    <span className="account-label">{user.role}</span>⌄
                  </button>
                  {account && (
                    <div className="account-menu">
                      <strong>{user.email}</strong>
                      {user.role === "admin" && (
                        <button onClick={() => go("/admin")}>
                          {t("Administration")}
                        </button>
                      )}
                      <button
                        onClick={() =>
                          run(async () => {
                            await api("/logout", "POST");
                            setUser(null);
                            setAccount(false);
                          }, "Signed out")
                        }
                      >
                        {t("Sign out")}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      </header>
      {!ready ? (
        <main>
          <Empty>Loading workspace…</Empty>
        </main>
      ) : !user ? (
        <main className="signin">
          <div className="signin-intro">
            <div className="eyebrow">NIRAI AI / KKH-26</div>
            <h1>
              Plan with evidence.
              <br />
              Fund with confidence.
            </h1>
            <p>
              Government scheme planning and decision support for public
              development projects.
            </p>
            <div className="demo-note">
              <strong>Demonstration environment</strong>
              <p>
                Use the temporary account provided by the sample setup command.
                All installed schemes and village records are fictional.
              </p>
            </div>
          </div>
          <form className="panel login" onSubmit={login}>
            <h2>{t("Sign in")}</h2>
            <p className="muted">Access your planning workspace.</p>
            <label>
              Email
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </label>
            <label>
              Password
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </label>
            {err && (
              <div className="error" role="alert">
                {err}
              </div>
            )}
            <button className="primary" disabled={busy}>
              {busy ? "Signing in…" : t("Sign in")}
            </button>
          </form>
        </main>
      ) : (
        <main>
          <div className="context">
            <div className="breadcrumb">
              <button onClick={() => go("/")}>Workspace</button>
              <span>/</span>
              <span>{route.split("/")[1] || "Overview"}</span>
            </div>
            <div className="filters">
              <label>
                {t("Location")}
                <select value={loc} onChange={(e) => setLoc(e.target.value)}>
                  <option value="All">{t("All locations")}</option>
                  {[...new Set(projects.map((p) => p.state))].map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label>
                {t("Financial year")}
                <select value={fy} onChange={(e) => setFy(e.target.value)}>
                  {[
                    ...new Set(["2026-27", ...projects.map((p) => p.data.fy)]),
                  ].map((y) => (
                    <option key={y}>{y}</option>
                  ))}
                </select>
              </label>
            </div>
          </div>
          <div className="banner">
            <span className="dot" /> Fictional demonstration records · Not
            official funding entitlements
          </div>
          {err && (
            <div className="error" role="alert">
              {err}
              <button onClick={() => setErr("")}>Dismiss</button>
            </div>
          )}
          {notice && (
            <div className="success" role="status">
              {notice}
            </div>
          )}
          {busy && (
            <div className="loading" role="status">
              Working…
            </div>
          )}
          {route === "/" ? (
            <>
              <div className="page-head">
                <div>
                  <div className="eyebrow">PLANNING WORKSPACE</div>
                  <h1>{t("What needs your attention today?")}</h1>
                  <p className="muted">
                    Review project readiness and resolve funding gaps before
                    submitting proposals.
                  </p>
                </div>
                {canWrite && (
                  <button
                    className="primary"
                    onClick={() => go("/projects/new")}
                  >
                    + {t("New project")}
                  </button>
                )}
              </div>
              <div className="metrics">
                {[
                  ["Active projects", scoped.length, "/projects"],
                  [
                    "Awaiting review",
                    scoped.filter((p) =>
                      ["Under review", "Resubmitted"].includes(p.status),
                    ).length,
                    "/reviews",
                  ],
                  [
                    "Evidence pending",
                    scoped.filter((p) => (p.latest?.pending || 0) > 0).length,
                    "/projects",
                  ],
                  [
                    "Funding shortfall",
                    money(scoped.reduce((a, p) => a + (p.latest?.gap || 0), 0)),
                    "/reports",
                  ],
                ].map(([name, val, path]) => (
                  <button
                    key={name}
                    className="metric"
                    onClick={() => go(String(path))}
                  >
                    <span>{name}</span>
                    <strong>{val}</strong>
                    <small>View records →</small>
                  </button>
                ))}
              </div>
              <div className="section-head">
                <div>
                  <h2>Project worklist</h2>
                  <p className="muted">
                    Open a record to inspect its latest saved decision.
                  </p>
                </div>
                <button onClick={() => go("/projects")}>
                  View all projects →
                </button>
              </div>
              <ProjectTable projects={scoped} go={go} />
              <div className="panel summary">
                <h2>Planning guidance</h2>
                <p>
                  Only reviewed rules and accepted evidence count toward
                  verified proposed coverage. Pending funds do not reduce the
                  shortfall.
                </p>
                <button onClick={() => go("/schemes")}>
                  Open scheme register →
                </button>
              </div>
            </>
          ) : route === "/projects/new" ? (
            <ProjectForm
              onSave={(b) =>
                run(async () => {
                  const p = await api<Project>("/projects", "POST", b);
                  go("/projects/" + p.id + "/Overview");
                }, "Project created")
              }
              cancel={() => go("/projects")}
            />
          ) : route.startsWith("/projects/") ? (
            <ProjectPage
              key={route.split("/")[2]}
              id={route.split("/")[2]}
              tab={route.split("/")[3] || "Overview"}
              go={go}
              user={user}
              run={run}
              lang={lang}
              t={t}
            />
          ) : route === "/projects" || route === "/reviews" ? (
            <>
              <div className="page-head">
                <div>
                  <h1>{t(route === "/projects" ? "Projects" : "Reviews")}</h1>
                  <p className="muted">
                    {route === "/reviews"
                      ? "Review evidence and proposals awaiting a decision."
                      : "Search and compare public development requests."}
                  </p>
                </div>
                {canWrite && (
                  <button
                    className="primary"
                    onClick={() => go("/projects/new")}
                  >
                    + {t("New project")}
                  </button>
                )}
              </div>
              <ProjectList
                projects={
                  route === "/reviews"
                    ? scoped.filter(
                        (p) =>
                          p.status !== "Draft" || (p.latest?.pending || 0) > 0,
                      )
                    : scoped
                }
                go={go}
              />
            </>
          ) : route === "/schemes" ? (
            <Schemes user={user} run={run} />
          ) : route === "/reports" ? (
            <Reports projects={scoped} go={go} />
          ) : route === "/admin" && user.role === "admin" ? (
            <Admin run={run} />
          ) : (
            <Empty>Page not found.</Empty>
          )}
        </main>
      )}
      <footer>
        NIRAI AI <span>Planning & decision support · KKH-26</span>
        <span>Internal review only</span>
      </footer>
    </>
  );
}
function ProjectTable({
  projects,
  go,
}: {
  projects: Project[];
  go: (s: string) => void;
}) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>Project / Location</th>
            <th>Status</th>
            <th>Estimated cost</th>
            <th>Proposed gap</th>
            <th>Last updated</th>
          </tr>
        </thead>
        <tbody>
          {projects.map((p) => (
            <tr key={p.id}>
              <td>
                <button
                  className="text-link"
                  onClick={() => go("/projects/" + p.id + "/Overview")}
                >
                  {p.name}
                </button>
                <small>
                  {p.district}, {p.state}
                </small>
              </td>
              <td>
                <Badge s={p.status} />
              </td>
              <td>{money(p.data.items.reduce((a, i) => a + i.cost, 0))}</td>
              <td>{p.latest ? money(p.latest.gap) : "Not calculated"}</td>
              <td>{short(p.updated)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {!projects.length && <Empty>No records match these filters.</Empty>}
    </div>
  );
}
function ProjectList({
  projects,
  go,
}: {
  projects: Project[];
  go: (s: string) => void;
}) {
  const [q, setQ] = useState(""),
    [status, setStatus] = useState("All");
  return (
    <>
      <div className="filterline">
        <input
          aria-label="Search projects"
          placeholder="Search by project or district"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <select
          aria-label="Status filter"
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          {[
            "All",
            "Draft",
            "Under review",
            "Changes requested",
            "Resubmitted",
            "Recommended",
          ].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <SampleMap projects={projects} go={go} />
      <ProjectTable
        projects={projects.filter(
          (p) =>
            (status === "All" || p.status === status) &&
            (p.name + " " + p.district + " " + p.state)
              .toLowerCase()
              .includes(q.toLowerCase()),
        )}
        go={go}
      />
    </>
  );
}
const categories = ["water", "roads", "drainage", "lights", "access", "other"];
function ProjectForm({
  onSave,
  cancel,
  initial,
}: {
  onSave: (b: unknown) => void;
  cancel: () => void;
  initial?: Project;
}) {
  const [data, setData] = useState(
    initial
      ? {
          ...initial.data,
          name: initial.name,
          state: initial.state,
          district: initial.district,
        }
      : {
          name: "",
          state: "Tamil Nadu",
          district: "Kanniyakumari",
          village: "",
          agency: "Gram Panchayat",
          date: "2026-12-18",
          fy: "2026-27",
          description: "",
          households: null as number | null,
          local_budget: 0,
          items: [] as Work[],
        },
  );
  const change = (k: string, v: unknown) => setData((d) => ({ ...d, [k]: v }));
  const itemChange = (idx: number, k: string, v: unknown) =>
    change(
      "items",
      data.items.map((i, j) => (j === idx ? { ...i, [k]: v } : i)),
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave({ ...data, version: initial?.version });
      }}
    >
      <div className="page-head">
        <div>
          <h1>{initial ? "Edit project" : "New project"}</h1>
          <p className="muted">
            Record community needs, estimates and available funding.
          </p>
        </div>
      </div>
      <section className="panel">
        <h2>1. Request details</h2>
        <div className="formgrid">
          {[
            ["name", "Project name"],
            ["state", "State / UT"],
            ["district", "District"],
            ["village", "Village / local body"],
            ["agency", "Implementing agency"],
            ["fy", "Financial year"],
          ].map(([k, n]) => (
            <label key={k}>
              {n}
              <input
                required
                value={String(data[k as keyof typeof data])}
                onChange={(e) => change(k, e.target.value)}
              />
            </label>
          ))}
          <label>
            Planning date
            <input
              type="date"
              value={data.date}
              onChange={(e) => change("date", e.target.value)}
              required
            />
          </label>
          <label>
            Households (blank = unknown)
            <input
              type="number"
              min="0"
              value={data.households ?? ""}
              onChange={(e) =>
                change(
                  "households",
                  e.target.value === "" ? null : Number(e.target.value),
                )
              }
            />
          </label>
          <label>
            Local budget (₹ lakh)
            <input
              type="number"
              min="0"
              step=".01"
              value={data.local_budget / L}
              onChange={(e) =>
                change("local_budget", Math.round(Number(e.target.value) * L))
              }
            />
          </label>
        </div>
        <label>
          Service gap and request
          <textarea
            required
            value={data.description}
            onChange={(e) => change("description", e.target.value)}
          />
        </label>
      </section>
      <section className="panel">
        <h2>2. Work estimates</h2>
        {data.items.map((i, j) => (
          <div className="workform" key={i.id}>
            <label>
              Description
              <input
                value={i.name}
                required
                onChange={(e) => itemChange(j, "name", e.target.value)}
              />
            </label>
            <label>
              Category
              <select
                value={i.category}
                onChange={(e) => itemChange(j, "category", e.target.value)}
              >
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            <label>
              Cost (₹ lakh)
              <input
                required
                type="number"
                min=".01"
                step=".01"
                value={i.cost / L}
                onChange={(e) =>
                  itemChange(j, "cost", Math.round(Number(e.target.value) * L))
                }
              />
            </label>
            <label>
              Priority
              <select
                value={i.priority}
                onChange={(e) =>
                  itemChange(j, "priority", Number(e.target.value))
                }
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <option key={n}>{n}</option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={() =>
                change(
                  "items",
                  data.items.filter((_, k) => k !== j),
                )
              }
            >
              Remove
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() =>
            change("items", [
              ...data.items,
              {
                id: crypto.randomUUID(),
                name: "",
                category: "water",
                cost: L,
                priority: 3,
                quantity: 1,
                unit: "lot",
              },
            ])
          }
        >
          + Add work item
        </button>
        <p>
          Total estimate:{" "}
          <strong>{money(data.items.reduce((a, i) => a + i.cost, 0))}</strong>
        </p>
      </section>
      <div className="actions">
        <button type="button" onClick={cancel}>
          Cancel
        </button>
        <button className="primary" disabled={!data.items.length}>
          Save draft
        </button>
      </div>
    </form>
  );
}
type Run = (fn: () => Promise<unknown>, msg?: string) => Promise<void>;
function ProjectPage({
  id,
  tab,
  go,
  user,
  run,
  lang,
  t,
}: {
  id: string;
  tab: string;
  go: (s: string) => void;
  user: User;
  run: Run;
  lang: Lang;
  t: (s: string) => string;
}) {
  const [p, setP] = useState<Project | null>(null),
    [error, setError] = useState(""),
    [edit, setEdit] = useState(false),
    [selected, setSelected] = useState(""),
    [scenario, setScenario] = useState(""),
    [reason, setReason] = useState(""),
    [kind, setKind] = useState("Inspection report"),
    [file, setFile] = useState<File | null>(null),
    [question, setQuestion] = useState(""),
    [answer, setAnswer] = useState<{
      message?: string;
      answer?: string;
      sources?: Record<string, string>;
    } | null>(null),
    [inspect, setInspect] = useState("");
  const load = () =>
    api<Project>("/projects/" + id).then((x) => {
      setP(x);
      setScenario(String(x.data.local_budget / L));
      return x;
    });
  useEffect(() => {
    load().catch((e) => setError(e.message));
  }, [id]);
  if (error) return <Empty>{error}</Empty>;
  if (!p) return <Empty>Loading project…</Empty>;
  const active = p.plans?.find((x) => x.id === selected) || p.plans?.[0],
    plan = active?.data;
  const mutate = (path: string, body: unknown, msg: string) =>
    run(async () => {
      await api(path, "POST", body);
      await load();
      setSelected("");
    }, msg);
  const canWrite = ["officer", "admin"].includes(user.role),
    canCalculate = canWrite || user.role === "reviewer";
  const calculate = (local_only: boolean, mode = "coverage", budget?: number) =>
    mutate(
      "/projects/" + id + "/plans",
      { local_only, mode, local_budget: budget ?? null },
      "Funding plan saved",
    );
  const tabs = [
    "Overview",
    "Funding",
    "Compliance",
    "Documents",
    "Progress",
    "History",
  ];
  if (edit)
    return (
      <ProjectForm
        initial={p}
        cancel={() => setEdit(false)}
        onSave={(b) =>
          run(async () => {
            await api("/projects/" + id, "PUT", b);
            await load();
            setEdit(false);
          }, "Revision saved")
        }
      />
    );
  return (
    <>
      <div className="page-head">
        <div>
          <button className="back" onClick={() => go("/projects")}>
            ← Projects
          </button>
          <h1>{p.name}</h1>
          <p className="muted">
            {p.data.village} · {p.district}, {p.state} · {short(p.updated)}
          </p>
          <div className="inline">
            <Badge s={p.status} />
            <small>
              Owner: {p.owner} · Revision {p.version}
            </small>
          </div>
        </div>
        {canWrite && ["Draft", "Changes requested"].includes(p.status) && (
          <button onClick={() => setEdit(true)}>Edit project</button>
        )}
      </div>
      <div className="tabs" role="tablist">
        {tabs.map((s) => (
          <button
            key={s}
            role="tab"
            aria-selected={s === tab}
            className={s === tab ? "active" : ""}
            onClick={() => go("/projects/" + id + "/" + s)}
          >
            {t(s)}
          </button>
        ))}
      </div>
      {tab === "Overview" ? (
        <>
          <div className="metrics">
            <div className="metric">
              <span>Estimated cost</span>
              <strong>
                {money(p.data.items.reduce((a, i) => a + i.cost, 0))}
              </strong>
            </div>
            <div className="metric">
              <span>Local budget</span>
              <strong>{money(p.data.local_budget)}</strong>
            </div>
            <div className="metric">
              <span>Proposed coverage</span>
              <strong>{plan ? money(plan.covered) : "—"}</strong>
            </div>
            <div className="metric">
              <span>Funding gap</span>
              <strong>{plan ? money(plan.gap) : "—"}</strong>
            </div>
          </div>
          <section className="panel">
            <h2>Community request</h2>
            <p>{p.data.description}</p>
            <dl>
              <dt>Implementing agency</dt>
              <dd>{p.data.agency}</dd>
              <dt>Estimated households</dt>
              <dd>{p.data.households ?? "Unknown"}</dd>
              <dt>Planning date</dt>
              <dd>{p.data.date}</dd>
            </dl>
            <h3>Scope of work</h3>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Work item</th>
                    <th>Priority (1–5)</th>
                    <th>Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {p.data.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.name}</td>
                      <td>{i.priority}</td>
                      <td>{money(i.cost)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <button
              className="primary"
              onClick={() => go("/projects/" + id + "/Funding")}
            >
              Open funding workspace →
            </button>
          </section>
          <section className="panel">
            <h2>Ask about this project</h2>
            <form
              className="filterline"
              onSubmit={(e) => {
                e.preventDefault();
                run(
                  async () =>
                    setAnswer(
                      await api("/projects/" + id + "/ask", "POST", {
                        question,
                      }),
                    ),
                  "Question evaluated",
                );
              }}
            >
              <input
                required
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                placeholder="Why is drainage still pending?"
              />
              <button>Ask</button>
            </form>
            {answer && (
              <>
                <p>{answer.answer || answer.message}</p>
                {Object.entries(answer.sources || {}).map(([k, v]) => (
                  <details key={k}>
                    <summary>{k}</summary>
                    <p>{v}</p>
                  </details>
                ))}
              </>
            )}
          </section>
          <section className="panel">
            <h2>Internal review</h2>
            <label>
              Review note
              <textarea
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Record your reason or outstanding questions"
              />
            </label>
            <div className="actions">
              {canWrite &&
                ["Draft", "Changes requested"].includes(p.status) && (
                  <button
                    className="primary"
                    disabled={reason.length < 3}
                    onClick={() =>
                      mutate(
                        "/projects/" + id + "/review",
                        {
                          status:
                            p.status === "Draft"
                              ? "Under review"
                              : "Resubmitted",
                          reason,
                        },
                        "Proposal submitted",
                      )
                    }
                  >
                    Submit for review
                  </button>
                )}
              {user.role === "reviewer" &&
                ["Under review", "Resubmitted"].includes(p.status) && (
                  <>
                    <button
                      disabled={reason.length < 3}
                      onClick={() =>
                        mutate(
                          "/projects/" + id + "/review",
                          { status: "Changes requested", reason },
                          "Corrections requested",
                        )
                      }
                    >
                      Request corrections
                    </button>
                    <button
                      className="primary"
                      disabled={reason.length < 3}
                      onClick={() =>
                        mutate(
                          "/projects/" + id + "/review",
                          { status: "Recommended", reason },
                          "Recommendation recorded",
                        )
                      }
                    >
                      Recommend
                    </button>
                  </>
                )}
            </div>
          </section>
        </>
      ) : tab === "Funding" ? (
        <>
          <div className="section-head">
            <div>
              <h2>Funding allocation</h2>
              <p className="muted">
                Verified proposed contributions; actual sanctions are not
                implied.
              </p>
            </div>
            {canCalculate && (
              <div className="actions">
                <button onClick={() => calculate(true)}>
                  Local funds only
                </button>
                <button className="primary" onClick={() => calculate(false)}>
                  Calculate plan
                </button>
              </div>
            )}
          </div>
          {plan ? (
            <>
              <div className="metrics">
                <div className="metric">
                  <span>Total estimate</span>
                  <strong>{money(plan.total)}</strong>
                </div>
                <div className="metric">
                  <span>Proposed coverage</span>
                  <strong>{money(plan.covered)}</strong>
                </div>
                <div className="metric">
                  <span>Awaiting evidence</span>
                  <strong>{money(plan.pending)}</strong>
                </div>
                <div className="metric gap">
                  <span>Remaining gap</span>
                  <strong>{money(plan.gap)}</strong>
                </div>
              </div>
              {(plan.snapshot.project.version !== p.version ||
                (p.rules || []).some(
                  (r) => !plan.snapshot.rules.some((old) => old.id === r.id),
                )) && (
                <div className="banner">
                  Project or published policy has changed. This saved plan is
                  historical; recalculate before review.
                </div>
              )}
              <FundingTable
                plan={plan}
                inspect={inspect}
                setInspect={setInspect}
              />
              {id === "coastal" && active && (
                <section className="panel">
                  <h2>Duplicate expense verification</h2>
                  <p className="muted">
                    Validate a separate copy of the selected plan with the road
                    expense repeated. The saved plan is not modified.
                  </p>
                  <button
                    onClick={() =>
                      run(async () => {
                        const road = plan.lines.find(
                          (l) => l.id === "coastal-roads",
                        );
                        if (!road) return;
                        await api(
                          "/projects/" +
                            id +
                            "/plans/" +
                            active.id +
                            "/validate",
                          "POST",
                          { lines: [...plan.lines, road] },
                        );
                      }, "Validation completed")
                    }
                  >
                    Check repeated road expense
                  </button>
                </section>
              )}
              <section className="panel">
                <h2>Scenario comparison</h2>
                {canCalculate && (
                  <div className="filterline">
                    <label>
                      Scenario local budget (₹ lakh)
                      <input
                        type="number"
                        min="0"
                        step=".01"
                        value={scenario}
                        onChange={(e) => setScenario(e.target.value)}
                      />
                    </label>
                    <button
                      onClick={() =>
                        calculate(
                          false,
                          "priority",
                          Math.round(Number(scenario) * L),
                        )
                      }
                    >
                      Save priority scenario
                    </button>
                  </div>
                )}
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Saved at</th>
                        <th>Strategy</th>
                        <th>Coverage</th>
                        <th>Gap</th>
                        <th>View</th>
                      </tr>
                    </thead>
                    <tbody>
                      {p.plans?.map((x) => (
                        <tr key={x.id}>
                          <td>{new Date(x.created).toLocaleString()}</td>
                          <td>
                            {x.data.local_only ? "Local only" : x.data.mode}
                          </td>
                          <td>{money(x.data.covered)}</td>
                          <td>{money(x.data.gap)}</td>
                          <td>
                            <button onClick={() => setSelected(x.id)}>
                              {active?.id === x.id ? "Selected" : "View plan"}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              <section className="panel">
                <h2>Draft exports</h2>
                <div className="actions">
                  {["pdf", "docx", "xlsx"].map((fmt) => (
                    <a
                      key={fmt}
                      className="button"
                      href={
                        "/api/projects/" +
                        id +
                        "/export/" +
                        fmt +
                        "?lang=" +
                        lang
                      }
                    >
                      Download {fmt.toUpperCase()}
                    </a>
                  ))}
                </div>
                <p className="muted">Exports use the latest saved plan.</p>
              </section>
            </>
          ) : (
            <Empty>
              No calculation yet. Run a funding plan to compare current rules.
            </Empty>
          )}
        </>
      ) : tab === "Compliance" ? (
        <>
          <h2>Rule checks</h2>
          {!plan ? (
            <Empty>Calculate a plan to inspect compliance.</Empty>
          ) : (
            plan.checks.map((c, j) => (
              <section className="panel" key={j}>
                <div className="section-head">
                  <div>
                    <h3>{c.fund}</h3>
                    <p>
                      {c.rule.data.clause} · Version {c.rule.version} · Page{" "}
                      {c.rule.data.page}
                    </p>
                  </div>
                  <Badge s={c.status} />
                </div>
                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th>Check</th>
                        <th>Result</th>
                        <th>Fact / resolution</th>
                      </tr>
                    </thead>
                    <tbody>
                      {c.checks.map((x) => (
                        <tr key={x.check}>
                          <td>{x.check}</td>
                          <td>
                            <Badge s={x.status} />
                          </td>
                          <td>{x.fact}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <details>
                  <summary>Original fictional clause</summary>
                  <p>{c.rule.data.text}</p>
                </details>
              </section>
            ))
          )}
        </>
      ) : tab === "Documents" ? (
        <>
          <section className="panel">
            <h2>Supporting evidence</h2>
            {canWrite && (
              <form
                className="formgrid"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!file) return;
                  const f = new FormData();
                  f.append("kind", kind);
                  f.append("file", file);
                  mutate(
                    "/projects/" + id + "/evidence",
                    f,
                    "Evidence uploaded for review",
                  );
                  setFile(null);
                }}
              >
                <label>
                  Evidence type
                  <select
                    value={kind}
                    onChange={(e) => setKind(e.target.value)}
                  >
                    {["Inspection report", "Site survey", "Other"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                </label>
                <label>
                  Document
                  <input
                    type="file"
                    required
                    accept=".pdf,.txt,.csv,.png,.jpg,.jpeg"
                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                  />
                </label>
                <button className="primary" disabled={!file}>
                  Upload evidence
                </button>
              </form>
            )}
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Review</th>
                  </tr>
                </thead>
                <tbody>
                  {p.evidence?.map((e) => (
                    <tr key={e.id}>
                      <td>
                        <a href={"/api/projects/" + id + "/evidence/" + e.id}>
                          {e.filename}
                        </a>
                      </td>
                      <td>{e.kind}</td>
                      <td>
                        <Badge s={e.status} />
                      </td>
                      <td>
                        {user.role === "reviewer" && e.status === "Pending" ? (
                          <EvidenceReview
                            evidence={e}
                            act={(status, reason) =>
                              mutate(
                                "/projects/" +
                                  id +
                                  "/evidence/" +
                                  e.id +
                                  "/review",
                                { status, reason },
                                "Evidence reviewed",
                              )
                            }
                          />
                        ) : (
                          e.data.reason || "—"
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!p.evidence?.length && <Empty>No documents uploaded.</Empty>}
            </div>
          </section>
        </>
      ) : tab === "Progress" ? (
        <Progress
          project={p}
          canWrite={canWrite}
          save={(b) =>
            mutate("/projects/" + id + "/progress", b, "Progress recorded")
          }
        />
      ) : (
        <section className="panel">
          <h2>Decision and revision history</h2>
          {p.history?.length ? (
            p.history.map((h) => (
              <details key={h.id}>
                <summary>
                  {h.action} · {short(h.created)} · {h.actor}
                </summary>
                <pre>{JSON.stringify(h.detail, null, 2)}</pre>
              </details>
            ))
          ) : (
            <Empty>No history yet.</Empty>
          )}
        </section>
      )}
    </>
  );
}
function EvidenceReview({
  evidence,
  act,
}: {
  evidence: Evidence;
  act: (s: string, r: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="review-actions">
      <input
        aria-label={"Review reason for " + evidence.filename}
        placeholder="Review reason"
        value={reason}
        onChange={(e) => setReason(e.target.value)}
      />
      <button
        disabled={reason.length < 3}
        onClick={() => act("Accepted", reason)}
      >
        Accept
      </button>
      <button
        disabled={reason.length < 3}
        onClick={() => act("Rejected", reason)}
      >
        Reject
      </button>
    </div>
  );
}
function FundingTable({
  plan,
  inspect,
  setInspect,
}: {
  plan: PlanData;
  inspect: string;
  setInspect: (s: string) => void;
}) {
  const sources = [
    ...new Set(plan.lines.flatMap((i) => Object.keys(i.allocations))),
  ];
  return (
    <section className="panel">
      <div
        className="fundbar"
        aria-label={
          "Coverage " + money(plan.covered) + " and gap " + money(plan.gap)
        }
      >
        <span style={{ width: (100 * plan.covered) / plan.total + "%" }} />
        <i style={{ width: (100 * plan.gap) / plan.total + "%" }} />
      </div>
      <div className="legend">
        <span>
          <b className="teal" /> Proposed coverage
        </span>
        <span>
          <b className="amber" /> Gap
        </span>
        <small>Solver: {plan.solver}</small>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Work item</th>
              <th>Cost</th>
              {sources.map((s) => (
                <th key={s}>{s}</th>
              ))}
              <th>Gap</th>
              <th>Readiness</th>
            </tr>
          </thead>
          <tbody>
            {plan.lines.map((i) => (
              <tr key={i.id}>
                <td>{i.name}</td>
                <td>{money(i.cost)}</td>
                {sources.map((s) => (
                  <td key={s}>
                    <button
                      className="text-link"
                      onClick={() => setInspect(i.id + "|" + s)}
                    >
                      {money(i.allocations[s] || 0)}
                    </button>
                  </td>
                ))}
                <td>{money(i.gap)}</td>
                <td>
                  <Badge s={i.gap ? "Pending" : "Pass"} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {inspect && (
        <div className="detail-box">
          <button className="close" onClick={() => setInspect("")}>
            Close
          </button>
          <h3>Allocation evidence</h3>
          {plan.checks
            .filter(
              (c) =>
                c.item === inspect.split("|")[0] &&
                c.fund === inspect.split("|")[1],
            )
            .map((c) => (
              <p key={c.fund}>
                {c.rule.data.text} — {c.rule.data.clause}, p. {c.rule.data.page}
                , v{c.rule.version}. <Badge s={c.status} />
              </p>
            ))}
          {inspect.endsWith("|Local funds") && (
            <p>
              Local allocation is bounded by the project local budget and
              remaining expense.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
function Schemes({ user, run }: { user: User; run: Run }) {
  const [rules, setRules] = useState<Rule[]>([]),
    [q, setQ] = useState(""),
    [selected, setSelected] = useState<Rule | null>(null),
    [ceiling, setCeiling] = useState(""),
    [reason, setReason] = useState("");
  const load = () => api<Rule[]>("/schemes").then(setRules);
  useEffect(() => {
    load().catch(() => {});
  }, []);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Scheme register</h1>
          <p className="muted">
            Reviewed fictional guidance, versions and jurisdiction.
          </p>
        </div>
      </div>
      <div className="filterline">
        <input
          value={q}
          placeholder="Search fund, state or category"
          onChange={(e) => setQ(e.target.value)}
        />
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Scheme</th>
              <th>Jurisdiction</th>
              <th>Ceiling</th>
              <th>Version</th>
              <th>Status</th>
              <th>Effective until</th>
            </tr>
          </thead>
          <tbody>
            {rules
              .filter((r) =>
                (r.fund + r.state + r.category)
                  .toLowerCase()
                  .includes(q.toLowerCase()),
              )
              .map((r) => (
                <tr key={r.id}>
                  <td>
                    <button
                      className="text-link"
                      onClick={() => {
                        setSelected(r);
                        setCeiling(String(r.ceiling / L));
                      }}
                    >
                      {r.fund}
                    </button>
                  </td>
                  <td>{r.state}</td>
                  <td>{money(r.ceiling)}</td>
                  <td>{r.version}</td>
                  <td>
                    <Badge s={r.status} />
                  </td>
                  <td>{r.data.end}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </div>
      {["policy", "reviewer", "admin"].includes(user.role) && (
        <PolicyImports user={user} run={run} refresh={load} />
      )}{" "}
      {selected && (
        <section className="panel">
          <div className="section-head">
            <h2>{selected.fund}</h2>
            <button onClick={() => setSelected(null)}>Close</button>
          </div>
          <p>
            {selected.data.authority} · {selected.data.clause} · Page{" "}
            {selected.data.page}
          </p>
          <blockquote>{selected.data.text}</blockquote>
          <a
            href={"/api/schemes/" + selected.id + "/source"}
            target="_blank"
            rel="noreferrer"
          >
            Open original clause
          </a>
          {user.role === "policy" && selected.status === "Published" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await api("/schemes/" + selected.id + "/amend", "POST", {
                    ceiling: Math.round(Number(ceiling) * L),
                    reason,
                  });
                  await load();
                  setSelected(null);
                }, "Amendment created for independent review");
              }}
            >
              <label>
                New ceiling (₹ lakh)
                <input
                  type="number"
                  min="0"
                  step=".01"
                  value={ceiling}
                  onChange={(e) => setCeiling(e.target.value)}
                />
              </label>
              <label>
                Amendment reason
                <input
                  required
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </label>
              <button className="primary">Save draft amendment</button>
            </form>
          )}
          {["reviewer", "admin"].includes(user.role) &&
            selected.status === "Draft" && (
              <button
                className="primary"
                onClick={() =>
                  run(async () => {
                    await api(
                      "/schemes/" + selected.id + "/publish",
                      "POST",
                      {},
                    );
                    await load();
                    setSelected(null);
                  }, "Amendment published")
                }
              >
                Publish after review
              </button>
            )}
        </section>
      )}
    </>
  );
}
function Reports({
  projects,
  go,
}: {
  projects: Project[];
  go: (s: string) => void;
}) {
  const total = projects.reduce((a, p) => a + (p.latest?.total || 0), 0),
    gap = projects.reduce((a, p) => a + (p.latest?.gap || 0), 0);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Planning reports</h1>
          <p className="muted">
            Small fictional sample · Latest saved calculations only
          </p>
        </div>
      </div>
      <div className="metrics">
        <div className="metric">
          <span>Calculated projects</span>
          <strong>{projects.filter((p) => p.latest).length}</strong>
        </div>
        <div className="metric">
          <span>Calculated estimates</span>
          <strong>{money(total)}</strong>
        </div>
        <div className="metric">
          <span>Funding gaps</span>
          <strong>{money(gap)}</strong>
        </div>
      </div>
      <section className="panel">
        <h2>Funding by project</h2>
        {projects.map((p) => (
          <div key={p.id} className="reportline">
            <button
              className="text-link"
              onClick={() => go("/projects/" + p.id + "/Funding")}
            >
              {p.name}
            </button>
            {p.latest ? (
              <>
                <div className="fundbar">
                  <span
                    style={{
                      width: (p.latest.covered / p.latest.total) * 100 + "%",
                    }}
                  />
                  <i
                    style={{
                      width: (p.latest.gap / p.latest.total) * 100 + "%",
                    }}
                  />
                </div>
                <small>
                  {money(p.latest.covered)} covered / {money(p.latest.total)}
                </small>
              </>
            ) : (
              <small>Not calculated</small>
            )}
          </div>
        ))}
      </section>
      <ProjectTable projects={projects} go={go} />
    </>
  );
}
function Admin({ run }: { run: Run }) {
  const [users, setUsers] = useState<User[]>([]),
    [email, setEmail] = useState(""),
    [role, setRole] = useState("officer"),
    [district, setDistrict] = useState("Kanniyakumari"),
    [temp, setTemp] = useState("");
  const load = () => api<User[]>("/users").then(setUsers);
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <h1>Administration</h1>
      <section className="panel">
        <h2>Invite local account</h2>
        <form
          className="formgrid"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              const r = await api<{ temporary_password: string }>(
                "/users",
                "POST",
                { email, role, district },
              );
              setTemp(r.temporary_password);
              await load();
            }, "Account created");
          }}
        >
          <label>
            Email
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          <label>
            Role
            <select value={role} onChange={(e) => setRole(e.target.value)}>
              {["officer", "reviewer", "policy", "admin", "auditor"].map(
                (r) => (
                  <option key={r}>{r}</option>
                ),
              )}
            </select>
          </label>
          <label>
            District (* = all)
            <input
              value={district}
              required
              onChange={(e) => setDistrict(e.target.value)}
            />
          </label>
          <button className="primary">Create account</button>
        </form>
        {temp && (
          <p>
            Temporary password: <code>{temp}</code> (share securely)
          </p>
        )}
      </section>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Email</th>
              <th>Role</th>
              <th>District scope</th>
            </tr>
          </thead>
          <tbody>
            {users.map((u) => (
              <tr key={u.email}>
                <td>{u.email}</td>
                <td>{u.role}</td>
                <td>{u.district}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
function Progress({
  project,
  canWrite,
  save,
}: {
  project: Project;
  canWrite: boolean;
  save: (b: unknown) => void;
}) {
  const [m, setM] = useState(""),
    [ref, setRef] = useState(""),
    [cost, setCost] = useState("0"),
    [households, setHouseholds] = useState(""),
    [note, setNote] = useState("");
  const milestones = project.data.milestones || [];
  return (
    <section className="panel">
      <h2>Implementation progress</h2>
      <p className="muted">
        Record external references only. This application does not sanction or
        pay funds.
      </p>
      <dl>
        <dt>Recorded expenditure</dt>
        <dd>{money(milestones.reduce((a, x) => a + x.expenditure, 0))}</dd>
        <dt>Projected households</dt>
        <dd>{project.data.households ?? "Unknown"}</dd>
      </dl>
      {canWrite && (
        <form
          className="formgrid"
          onSubmit={(e) => {
            e.preventDefault();
            save({
              milestone: m,
              approval_reference: ref,
              expenditure: Math.round(Number(cost) * L),
              actual_households: households ? Number(households) : null,
              note,
            });
            setM("");
          }}
        >
          <label>
            Milestone
            <input required value={m} onChange={(e) => setM(e.target.value)} />
          </label>
          <label>
            External approval reference
            <input value={ref} onChange={(e) => setRef(e.target.value)} />
          </label>
          <label>
            New expenditure (₹ lakh)
            <input
              type="number"
              min="0"
              step=".01"
              value={cost}
              onChange={(e) => setCost(e.target.value)}
            />
          </label>
          <label>
            Actual households (optional)
            <input
              type="number"
              min="0"
              value={households}
              onChange={(e) => setHouseholds(e.target.value)}
            />
          </label>
          <label>
            Evidence or delay note
            <input value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
          <button className="primary">Record milestone</button>
        </form>
      )}
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Milestone</th>
              <th>Reference</th>
              <th>Expenditure</th>
              <th>Actual households (per entry)</th>
              <th>Note</th>
            </tr>
          </thead>
          <tbody>
            {milestones.map((x, i) => (
              <tr key={i}>
                <td>{x.milestone}</td>
                <td>{x.approval_reference || "Unknown"}</td>
                <td>{money(x.expenditure)}</td>
                <td>{x.actual_households ?? "Unknown"}</td>
                <td>{x.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
interface ImportJob {
  id: string;
  status: string;
  data: { filename: string; pages?: string[]; error?: string };
}
function PolicyImports({
  user,
  run,
  refresh,
}: {
  user: User;
  run: Run;
  refresh: () => Promise<unknown>;
}) {
  const [jobs, setJobs] = useState<ImportJob[]>([]),
    [file, setFile] = useState<File | null>(null),
    [job, setJob] = useState<ImportJob | null>(null);
  const [form, setForm] = useState<Record<string, string>>({
    fund: "",
    state: "Tamil Nadu",
    category: "water",
    ceiling: "1",
    start: "2026-04-01",
    end: "2027-03-31",
    agency: "Gram Panchayat",
    authority: "",
    evidence: "",
    clause: "§ 1.1",
    page: "1",
  });
  const load = () => api<ImportJob[]>("/policy/imports").then(setJobs);
  useEffect(() => {
    load().catch(() => {});
  }, []);
  return (
    <section className="panel">
      <div className="section-head">
        <h2>Guidance imports</h2>
        <button onClick={() => run(load, "Import statuses refreshed")}>
          Refresh
        </button>
      </div>
      {["policy", "admin"].includes(user.role) && (
        <form
          className="filterline"
          onSubmit={(e) => {
            e.preventDefault();
            if (!file) return;
            const b = new FormData();
            b.append("file", file);
            run(async () => {
              await api("/policy/import", "POST", b);
              await load();
            }, "Import queued for background worker");
          }}
        >
          <input
            type="file"
            required
            accept=".pdf,.txt,.csv"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
          />
          <button disabled={!file}>Import guidance</button>
        </form>
      )}
      {jobs.map((j) => (
        <div className="inline" key={j.id}>
          <a href={"/api/policy/imports/" + j.id + "/source"}>
            {j.data.filename}
          </a>
          <Badge s={j.status} />
          {j.data.error && <span>{j.data.error}</span>}
          {j.status === "Completed" && (
            <button onClick={() => setJob(j)}>Inspect extracted pages</button>
          )}
        </div>
      ))}
      {job && (
        <div className="detail-box">
          <h3>{job.data.filename}</h3>
          {job.data.pages?.map((p, i) => (
            <details key={i}>
              <summary>Page {i + 1}</summary>
              <pre>{p}</pre>
            </details>
          ))}
          {user.role === "policy" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                run(async () => {
                  await api("/policy/rules", "POST", {
                    ...form,
                    ceiling: Math.round(Number(form.ceiling) * L),
                    page: Number(form.page),
                    job_id: job.id,
                  });
                  await refresh();
                  setJob(null);
                }, "Rule drafted for independent review");
              }}
            >
              <div className="formgrid">
                {Object.entries(form).map(([k, v]) => (
                  <label key={k}>
                    {k === "ceiling" ? "Ceiling (₹ lakh)" : k}
                    <input
                      required={k !== "evidence"}
                      value={v}
                      type={
                        ["ceiling", "page"].includes(k)
                          ? "number"
                          : ["start", "end"].includes(k)
                            ? "date"
                            : "text"
                      }
                      onChange={(e) =>
                        setForm({ ...form, [k]: e.target.value })
                      }
                    />
                  </label>
                ))}
              </div>
              <button className="primary">Draft structured rule</button>
            </form>
          )}
        </div>
      )}
    </section>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
