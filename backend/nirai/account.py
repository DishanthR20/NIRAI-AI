import argparse, getpass, secrets
from .db import Session, User
from .security import password_hash


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("email")
    parser.add_argument(
        "--role",
        choices=["admin", "reviewer", "officer", "policy", "auditor"],
        default="admin",
    )
    parser.add_argument("--district", default="*")
    args = parser.parse_args()
    password = secrets.token_urlsafe(15)
    with Session.begin() as db:
        user = db.get(User, args.email)
        if user:
            user.password = password_hash(password)
        else:
            db.add(
                User(
                    email=args.email,
                    password=password_hash(password),
                    role=args.role,
                    district=args.district,
                )
            )
    print("Temporary password:", password)


if __name__ == "__main__":
    main()
