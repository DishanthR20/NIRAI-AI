from ortools.sat.python import cp_model


def check(item, project, rule, evidence):
    d = rule["data"]
    tests = [
        ("Category", item["category"] == rule["category"], item["category"]),
        (
            "Jurisdiction",
            rule["state"] in ("India", project["state"]),
            project["state"],
        ),
        (
            "Effective period",
            d["start"] <= project["data"]["date"] <= d["end"],
            project["data"]["date"],
        ),
        (
            "Agency",
            project["data"]["agency"] in d["agencies"],
            project["data"]["agency"],
        ),
    ]
    result = [
        {"check": name, "status": "Pass" if ok else "Fail", "fact": fact}
        for name, ok, fact in tests
    ]
    if d.get("evidence"):
        accepted = next(
            (
                e
                for e in evidence
                if e["kind"] == d["evidence"] and e["status"] == "Accepted"
            ),
            None,
        )
        result.append(
            {
                "check": "Required evidence",
                "status": "Pass" if accepted else "Pending",
                "fact": accepted["id"]
                if accepted
                else "District reviewer must accept " + d["evidence"],
            }
        )
    return result


def optimize(project, rules, evidence, mode="coverage", local_only=False):
    p = project["data"]
    items = p["items"]
    model = cp_model.CpModel()
    parts = {}
    caps = {}
    checks = []
    pending = {}
    for item in items:
        iid = item["id"]
        cost = item["cost"]
        parts[iid] = {"Local funds": model.NewIntVar(0, cost, iid + "_local")}
        for r in [] if local_only else rules:
            if r["category"] != item["category"]:
                continue
            outcomes = check(item, project, r, evidence)
            status = (
                "Fail"
                if any(x["status"] == "Fail" for x in outcomes)
                else "Pending"
                if any(x["status"] == "Pending" for x in outcomes)
                else "Pass"
            )
            ceiling = min(
                cost,
                r["ceiling"],
                r["data"].get("balance", r["ceiling"]),
                cost * r["data"].get("share", 100) // 100,
            )
            checks.append(
                {
                    "item": iid,
                    "fund": r["fund"],
                    "status": status,
                    "rule": r,
                    "checks": outcomes,
                    "ceiling": ceiling,
                }
            )
            if status == "Pending":
                pending[iid] = max(pending.get(iid, 0), ceiling)
            if status != "Pass":
                continue
            parts[iid][r["fund"]] = model.NewIntVar(0, ceiling, iid + r["id"])
            caps[r["fund"]] = min(r["ceiling"], r["data"].get("balance", r["ceiling"]))
        model.Add(sum(parts[iid].values()) <= cost)
        sources = [v for k, v in parts[iid].items() if k != "Local funds"]
        # This sample rule set permits local matching and at most one named fund per work.
        flags = []
        for v in sources:
            flag = model.NewBoolVar("active_" + str(v))
            model.Add(v >= 1).OnlyEnforceIf(flag)
            model.Add(v == 0).OnlyEnforceIf(flag.Not())
            flags.append(flag)
        if flags:
            model.Add(sum(flags) <= 1)
    model.Add(sum(v["Local funds"] for v in parts.values()) <= p["local_budget"])
    for fund, cap in caps.items():
        model.Add(sum(v[fund] for v in parts.values() if fund in v) <= cap)
    covered = sum(v for a in parts.values() for v in a.values())
    total = sum(i["cost"] for i in items)
    local = sum(a["Local funds"] for a in parts.values())
    priority = sum(i.get("priority", 1) * sum(parts[i["id"]].values()) for i in items)
    # Lexicographic objectives avoid large integer coefficients and preserve maximum coverage.
    solver = cp_model.CpSolver()
    solver.parameters.max_time_in_seconds = 3
    solver.parameters.num_search_workers = 1
    for expr, sense in (
        [(priority, "max"), (covered, "max"), (local, "min")]
        if mode == "priority"
        else [(covered, "max"), (local, "min"), (priority, "max")]
    ):
        if sense == "max":
            model.Maximize(expr)
        else:
            model.Minimize(expr)
        status = solver.Solve(model)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            raise ValueError(
                "Solver timeout" if status == cp_model.UNKNOWN else "No feasible plan"
            )
        if status == cp_model.FEASIBLE:
            break
        model.Add(expr == solver.Value(expr))
    lines = []
    for i in items:
        allocations = {
            k: solver.Value(v) for k, v in parts[i["id"]].items() if solver.Value(v)
        }
        gap = i["cost"] - sum(allocations.values())
        lines.append(
            {
                "id": i["id"],
                "name": i["name"],
                "cost": i["cost"],
                "allocations": allocations,
                "gap": gap,
                "pending": min(gap, pending.get(i["id"], 0)),
            }
        )
    result = {
        "mode": mode,
        "local_only": local_only,
        "lines": lines,
        "total": total,
        "covered": sum(i["cost"] - i["gap"] for i in lines),
        "gap": sum(i["gap"] for i in lines),
        "pending": sum(i["pending"] for i in lines),
        "checks": checks,
        "solver": solver.StatusName(status),
        "snapshot": {"project": project, "rules": rules, "evidence": evidence},
    }
    validate(result)
    return result


def validate(plan):
    snapshot = plan["snapshot"]
    seen = set()
    balances = {}
    items = {i["id"]: i for i in snapshot["project"]["data"]["items"]}
    for line in plan["lines"]:
        iid = line["id"]
        if iid in seen:
            raise ValueError("Duplicate expense: " + iid)
        seen.add(iid)
        if iid not in items or line["cost"] != items[iid]["cost"]:
            raise ValueError("Unknown or changed expense: " + iid)
        if (
            any(not isinstance(v, int) or v < 0 for v in line["allocations"].values())
            or sum(line["allocations"].values()) > line["cost"]
        ):
            raise ValueError("Overallocated expense: " + iid)
        for fund, amount in line["allocations"].items():
            balances[fund] = balances.get(fund, 0) + amount
            if fund != "Local funds":
                rule = next(
                    (
                        r
                        for r in snapshot["rules"]
                        if r["fund"] == fund
                        and all(
                            c["status"] == "Pass"
                            for c in check(
                                items[iid], snapshot["project"], r, snapshot["evidence"]
                            )
                        )
                    ),
                    None,
                )
                if not rule or amount > min(
                    rule["ceiling"],
                    line["cost"] * rule["data"].get("share", 100) // 100,
                ):
                    raise ValueError("Invalid allocation: " + iid)
        if (
            len([f for f, v in line["allocations"].items() if f != "Local funds" and v])
            > 1
        ):
            raise ValueError("Multiple named funds: " + iid)
    if seen != set(items):
        raise ValueError("Missing expense line")
    if balances.get("Local funds", 0) > snapshot["project"]["data"]["local_budget"]:
        raise ValueError("Local balance exceeded")
    for r in snapshot["rules"]:
        if balances.get(r["fund"], 0) > min(
            r["ceiling"], r["data"].get("balance", r["ceiling"])
        ):
            raise ValueError("Fund balance exceeded")
    return True
