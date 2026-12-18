import hashlib, secrets, time, hmac
from .db import Token, User


def password_hash(password):
    salt = secrets.token_hex(16)
    return (
        salt
        + ":"
        + hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
        ).hex()
    )


def verify(password, stored):
    salt, digest = stored.split(":")
    return hmac.compare_digest(
        hashlib.scrypt(
            password.encode(), salt=bytes.fromhex(salt), n=16384, r=8, p=1
        ).hex(),
        digest,
    )


def digest(token):
    return hashlib.sha256(token.encode()).hexdigest()


def issue(db, user):
    token = secrets.token_urlsafe(32)
    db.add(
        Token(digest=digest(token), email=user.email, expires=int(time.time()) + 28800)
    )
    db.commit()
    return token


def session_user(db, token):
    row = db.get(Token, digest(token or ""))
    return db.get(User, row.email) if row and row.expires > time.time() else None
