"""Cliente HTTP común a todas las fuentes externas.

- User-Agent identificativo y único (nunca se rota ni se suplanta un navegador).
- Pausa mínima entre peticiones por fuente (respeto a la capacidad del servicio).
- Reintentos con espera exponencial solo ante errores transitorios.
- Cada consulta queda registrada en `source_queries` (trazabilidad / RGPD / control de uso).
- Si una fuente corta la conexión (p. ej. cortafuegos), se lanza SourceUnreachable: el
  sistema lo registra como error de integración y NUNCA sustituye datos por inventados.
"""
from __future__ import annotations

import threading
import time
import uuid
from dataclasses import dataclass
from typing import Any

import httpx

from app.core.config import get_settings
from app.core.db import SessionLocal


class SourceError(Exception):
    code = "SOURCE_ERROR"

    def __init__(self, source_key: str, detail: str, status_code: int | None = None):
        super().__init__(f"[{source_key}] {detail}")
        self.source_key = source_key
        self.detail = detail
        self.status_code = status_code


class SourceUnreachable(SourceError):
    code = "SOURCE_UNREACHABLE"


class SourceNoData(SourceError):
    code = "SOURCE_NO_DATA"


class SourceBadResponse(SourceError):
    code = "SOURCE_BAD_RESPONSE"


_last_call: dict[str, float] = {}
_lock = threading.Lock()


def _throttle(key: str, min_interval: float) -> None:
    with _lock:
        now = time.monotonic()
        wait = _last_call.get(key, 0) + min_interval - now
        if wait > 0:
            time.sleep(wait)
        _last_call[key] = time.monotonic()


@dataclass
class QueryContext:
    actor: str | None = None
    purpose: str | None = None
    job_run_id: uuid.UUID | None = None
    log: bool = True


def log_source_query(
    source_key: str,
    operation: str,
    params: dict,
    ok: bool,
    status_code: int | None = None,
    error: str | None = None,
    duration_ms: int | None = None,
    size: int | None = None,
    via: str = "server",
    ctx: QueryContext | None = None,
) -> None:
    from app.models import SourceQuery

    ctx = ctx or QueryContext()
    if not ctx.log:
        return
    try:
        with SessionLocal() as db:
            db.add(
                SourceQuery(
                    source_key=source_key,
                    operation=operation,
                    params={k: v for k, v in params.items() if k.lower() not in {"apikey", "token", "key"}},
                    ok=ok,
                    status_code=status_code,
                    error=(error or "")[:2000] or None,
                    duration_ms=duration_ms,
                    bytes=size,
                    via=via,
                    actor=ctx.actor,
                    purpose=ctx.purpose,
                    job_run_id=ctx.job_run_id,
                )
            )
            db.commit()
    except Exception:  # el registro nunca debe tumbar la consulta
        pass


class HttpSource:
    key: str = "generic"
    min_interval_s: float = 0.5
    max_retries: int = 2

    def __init__(self, ctx: QueryContext | None = None, client: httpx.Client | None = None):
        s = get_settings()
        self.ctx = ctx or QueryContext()
        self._client = client or httpx.Client(
            timeout=s.http_timeout_s,
            headers={"User-Agent": s.http_user_agent},
            follow_redirects=True,
        )

    def close(self) -> None:
        self._client.close()

    def request(self, url: str, params: dict[str, Any] | None, operation: str, method: str = "GET", **kw) -> httpx.Response:
        params = params or {}
        last_exc: Exception | None = None
        for attempt in range(self.max_retries + 1):
            _throttle(self.key, self.min_interval_s)
            t0 = time.monotonic()
            try:
                resp = self._client.request(method, url, params=params, **kw)
                ms = int((time.monotonic() - t0) * 1000)
                if resp.status_code >= 500 or resp.status_code == 429:
                    last_exc = SourceUnreachable(self.key, f"HTTP {resp.status_code}", resp.status_code)
                    log_source_query(self.key, operation, params, False, resp.status_code, str(last_exc), ms, ctx=self.ctx)
                    time.sleep(min(2 ** attempt * 2, 20))
                    continue
                ok = resp.status_code < 400
                log_source_query(self.key, operation, params, ok, resp.status_code, None if ok else resp.text[:500], ms, len(resp.content), ctx=self.ctx)
                if not ok:
                    raise SourceBadResponse(self.key, f"HTTP {resp.status_code}", resp.status_code)
                return resp
            except (httpx.TransportError, httpx.RemoteProtocolError) as e:
                ms = int((time.monotonic() - t0) * 1000)
                last_exc = SourceUnreachable(self.key, f"{type(e).__name__}: {e}")
                log_source_query(self.key, operation, params, False, None, str(last_exc), ms, ctx=self.ctx)
                time.sleep(min(2 ** attempt * 2, 20))
        assert last_exc is not None
        raise last_exc
