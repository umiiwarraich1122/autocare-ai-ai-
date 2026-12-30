import re
from datetime import datetime, timedelta, timezone
from typing import Optional

from jose import jwt, JWTError
from pwdlib import PasswordHash

from app.core.config import settings


# Password Hashing (Argon2 via pwdlib)
password_hash = PasswordHash.recommended()


def hash_password(password: str) -> str:
    return password_hash.hash(password)


def verify_password(plain_password: str, hashed_password: str) -> bool:
    return password_hash.verify(plain_password, hashed_password)


# JWT Access Token Generation
def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire, "type": "access"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token(data: dict) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + timedelta(days=7)
    to_encode.update({"exp": expire, "type": "refresh"})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_reset_token(email: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(minutes=20)
    to_encode = {"sub": email, "exp": expire, "type": "password_reset"}
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> Optional[dict]:
    try:
        return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.ALGORITHM])
    except JWTError:
        return None


def get_branch_slug(branch_name: Optional[str], branch_city: Optional[str] = None, fallback_id: int = 1) -> str:
    name = (branch_name or "").strip()
    city = (branch_city or "").strip()
    raw = city if (name.lower().startswith("autocare") and city) else (name or city or f"branch{fallback_id}")
    first_word = raw.split()[0] if raw.split() else raw
    slug = re.sub(r"[^a-z0-9]", "", first_word.lower())
    return slug or f"branch{fallback_id}"


def format_branch_email(
    raw_input: str,
    branch_name: Optional[str],
    branch_city: Optional[str],
    role: str,
    fallback_id: int = 1,
) -> str:
    bslug = get_branch_slug(branch_name, branch_city, fallback_id)
    local = (raw_input or "").strip().lower()
    if "@" in local:
        local = local.split("@", 1)[0]
    for suffix in (f".manager.{bslug}", f".manger.{bslug}", f".{bslug}"):
        if local.endswith(suffix):
            local = local[: -len(suffix)]
            break
    local = re.sub(r"[^a-z0-9._-]", "", local).strip("._-") or "user"
    if role == "manager":
        return f"{local}.manager.{bslug}@gmail.com"
    return f"{local}.{bslug}@gmail.com"
