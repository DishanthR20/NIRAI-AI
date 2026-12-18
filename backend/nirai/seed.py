import os, secrets
from .db import Session, User, Rule, Project
from .security import password_hash

L = 10_000_000


def seed(password=None):
    password = password or secrets.token_urlsafe(12)
    with Session.begin() as db:
        if db.get(User, "officer@nirai.local"):
            return None
        for role in ("officer", "reviewer", "policy", "admin", "auditor"):
            db.add(
                User(
                    email=role + "@nirai.local",
                    password=password_hash(password),
                    role=role,
                    district="*",
                )
            )
        db.flush()
        for id, state, district, name, items, budget in [
            (
                "coastal",
                "Tamil Nadu",
                "Kanniyakumari",
                "Kadalpuram coastal access & services",
                [
                    ("water", "Water supply", 25, 5),
                    ("roads", "Village roads", 18, 4),
                    ("drainage", "Drainage", 12, 1),
                    ("lights", "Streetlights", 8, 3),
                    ("access", "Accessible entrance", 7, 4),
                ],
                20,
            ),
            (
                "hill",
                "Kerala",
                "Idukki",
                "Mala fictional hillside services",
                [("water", "Water supply", 15, 4), ("roads", "Village roads", 10, 3)],
                8,
            ),
            (
                "plain",
                "Rajasthan",
                "Barmer",
                "Maru fictional village access",
                [
                    ("drainage", "Drainage", 9, 5),
                    ("access", "Accessible entrance", 4, 3),
                ],
                5,
            ),
        ]:
            db.add(
                Project(
                    id=id,
                    name=name,
                    state=state,
                    district=district,
                    owner="officer@nirai.local",
                    status="Draft",
                    data={
                        "village": name.split()[0],
                        "agency": "Gram Panchayat",
                        "date": "2026-12-18",
                        "fy": "2026-27",
                        "description": "Fictional demonstration request. No real beneficiary or entitlement data.",
                        "households": None,
                        "local_budget": budget * L,
                        "items": [
                            {
                                "id": id + "-" + cat,
                                "name": n,
                                "category": cat,
                                "cost": c * L,
                                "priority": pr,
                                "quantity": 1,
                                "unit": "lot",
                            }
                            for cat, n, c, pr in items
                        ],
                        "milestones": [],
                    },
                )
            )
        for id, fund, state, category, cap, evidence, end in [
            (
                "water-v1",
                "Sample Water Fund",
                "Tamil Nadu",
                "water",
                25,
                None,
                "2027-03-31",
            ),
            (
                "roads-v1",
                "Sample Roads Fund",
                "Tamil Nadu",
                "roads",
                13,
                None,
                "2027-03-31",
            ),
            (
                "drain-v1",
                "Sample Drainage Fund",
                "Tamil Nadu",
                "drainage",
                12,
                "Inspection report",
                "2027-03-31",
            ),
            (
                "kerala-v1",
                "Sample Hill Water Fund",
                "Kerala",
                "water",
                12,
                "Site survey",
                "2027-03-31",
            ),
            (
                "expired-v1",
                "Sample Desert Access Fund",
                "Rajasthan",
                "access",
                4,
                None,
                "2026-03-31",
            ),
        ]:
            db.add(
                Rule(
                    id=id,
                    fund=fund,
                    state=state,
                    category=category,
                    ceiling=cap * L,
                    version=1,
                    status="Published",
                    author="policy@nirai.local",
                    data={
                        "start": "2025-04-01",
                        "end": end,
                        "agencies": ["Gram Panchayat"],
                        "evidence": evidence,
                        "clause": "§ 1.1",
                        "page": 1,
                        "source": id + ".txt",
                        "authority": "Fictional demonstration department",
                        "share": 100,
                        "balance": cap * L,
                        "text": f"Fictional only. {fund} covers {category} in {state}, up to INR {cap} lakh. Local matching is permitted."
                        + (" Reviewed " + evidence + " required." if evidence else ""),
                    },
                )
            )
    return password


if __name__ == "__main__":
    password = seed(os.getenv("DEMO_PASSWORD"))
    if password:
        print(
            "Local sample accounts officer/reviewer/policy/admin/auditor@nirai.local; temporary password:",
            password,
        )
    else:
        print("Sample already installed.")
