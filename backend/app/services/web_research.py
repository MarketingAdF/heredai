"""Investigación contextual en internet para localizar VÍAS LEGÍTIMAS de contacto.

Salvaguardas (aplicadas en código, no solo en documentación):
- Solo para personas registradas con base de legitimación y vinculadas al expediente por
  documentación (nota simple, documentación aportada). Nunca por coincidencia de nombre.
- La consulta exige `legal_basis` y queda registrada (source_queries + activity_log).
- Se buscan canales profesionales, representantes y contactos publicados voluntariamente;
  se excluyen redes sociales personales y agregadores de datos personales.
- Todos los resultados entran como "coincidencia no confirmada" hasta validación humana.
- No se extraen teléfonos/domicilios particulares de forma automática: se guarda la URL
  de la fuente y el motivo de la coincidencia, y la persona usuaria valida.
"""
from __future__ import annotations

from urllib.parse import urlparse

from app.connectors.base import HttpSource, QueryContext
from app.core.config import get_settings

BRAVE_URL = "https://api.search.brave.com/res/v1/web/search"
EXCLUDED_DOMAINS = {
    "facebook.com", "instagram.com", "tiktok.com", "x.com", "twitter.com", "pinterest.com",
    "infoempresa.com", "paginasblancas.es", "radaris.com", "spokeo.com", "pipl.com",
}


class BraveSearch(HttpSource):
    key = "brave_search"
    min_interval_s = 1.1

    def search(self, query: str, count: int = 10) -> list[dict]:
        key = get_settings().brave_search_api_key
        if not key:
            raise RuntimeError("BRAVE_SEARCH_API_KEY no configurada")
        r = self.request(BRAVE_URL, {"q": query, "count": count, "country": "es", "search_lang": "es"}, "web_search", headers={"X-Subscription-Token": key, "Accept": "application/json"})
        out = []
        for it in (r.json().get("web") or {}).get("results", []):
            host = (urlparse(it.get("url", "")).hostname or "").removeprefix("www.")
            if any(host == d or host.endswith("." + d) for d in EXCLUDED_DOMAINS):
                continue
            out.append({"title": it.get("title"), "url": it.get("url"), "snippet": it.get("description"), "host": host})
        return out


def build_queries(person_name: str, municipality: str | None, is_company: bool) -> list[str]:
    """Consultas orientadas a canales profesionales o publicados, nunca a perfiles personales."""
    q = [f'"{person_name}"']
    if municipality:
        q.append(f'"{person_name}" {municipality}')
    if is_company:
        q.append(f'"{person_name}" contacto sede')
        q.append(f'"{person_name}" BORME')
    else:
        q.append(f'"{person_name}" abogado OR notario OR administrador OR despacho')
    return q


def match_reason(result: dict, person_name: str, municipality: str | None) -> tuple[str, float]:
    text = f"{result.get('title', '')} {result.get('snippet', '')}".lower()
    name_hit = person_name.lower() in text
    muni_hit = bool(municipality and municipality.lower() in text)
    reasons = []
    conf = 0.1
    if name_hit:
        reasons.append("nombre completo literal en el resultado")
        conf += 0.25
    if muni_hit:
        reasons.append(f"menciona {municipality}")
        conf += 0.15
    if not reasons:
        reasons.append("resultado del buscador sin coincidencia literal verificable")
    return "; ".join(reasons) + ". Requiere validación humana (posibles homónimos).", round(min(conf, 0.5), 2)


def run_search(person_name: str, municipality: str | None, is_company: bool, ctx: QueryContext) -> list[dict]:
    s = BraveSearch(ctx)
    seen, results = set(), []
    try:
        for q in build_queries(person_name, municipality, is_company):
            for r in s.search(q, 10):
                if r["url"] in seen:
                    continue
                seen.add(r["url"])
                reason, conf = match_reason(r, person_name, municipality)
                results.append(r | {"query": q, "match_reason": reason, "confidence": conf})
    finally:
        s.close()
    return results
