from collections.abc import Callable

import jwt
from fastapi import Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.db import get_db
from app.core.security import decode_token
from app.models import User

ROLE_RANK = {"viewer": 0, "agent": 1, "analyst": 2, "admin": 3}


def _token_from(request: Request, token_q: str | None) -> str | None:
    auth = request.headers.get("authorization", "")
    if auth.lower().startswith("bearer "):
        return auth[7:]
    return token_q


def current_user(request: Request, token: str | None = Query(default=None, include_in_schema=False), db: Session = Depends(get_db)) -> User:
    raw = _token_from(request, token)
    if not raw:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "No autenticado")
    try:
        payload = decode_token(raw)
    except jwt.PyJWTError:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Token no válido o caducado")
    import uuid

    user = db.get(User, uuid.UUID(payload["sub"]))
    if not user or not user.active:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Usuario inactivo")
    return user


def require(role: str) -> Callable:
    def dep(user: User = Depends(current_user)) -> User:
        if ROLE_RANK.get(user.role, -1) < ROLE_RANK[role]:
            raise HTTPException(status.HTTP_403_FORBIDDEN, f"Requiere rol {role}")
        return user

    return dep
