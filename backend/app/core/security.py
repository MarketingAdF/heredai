"""Autenticación JWT, contraseñas bcrypt y cifrado de campos sensibles (Fernet)."""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from cryptography.fernet import Fernet, InvalidToken

from app.core.config import get_settings

ALGORITHM = "HS256"


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode(), bcrypt.gensalt()).decode()


def verify_password(password: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


def create_access_token(subject: str, role: str) -> str:
    s = get_settings()
    exp = datetime.now(timezone.utc) + timedelta(minutes=s.access_token_minutes)
    return jwt.encode({"sub": subject, "role": role, "exp": exp}, s.secret_key, algorithm=ALGORITHM)


def decode_token(token: str) -> dict:
    return jwt.decode(token, get_settings().secret_key, algorithms=[ALGORITHM])


def _fernet() -> Fernet | None:
    key = get_settings().field_encryption_key
    return Fernet(key.encode()) if key else None


def encrypt_field(value: str | None) -> str | None:
    """Cifra un dato personal sensible. Sin clave configurada se niega a guardarlo."""
    if value is None or value == "":
        return None
    f = _fernet()
    if f is None:
        raise RuntimeError("FIELD_ENCRYPTION_KEY no configurada: no se almacenan datos sensibles sin cifrar")
    return f.encrypt(value.encode()).decode()


def decrypt_field(value: str | None) -> str | None:
    if not value:
        return None
    f = _fernet()
    if f is None:
        return None
    try:
        return f.decrypt(value.encode()).decode()
    except InvalidToken:
        return None
