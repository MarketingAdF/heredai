"""Superficie y estudio de mercado de la vivienda de un expediente.

Todo sale de fuentes oficiales y gratuitas: superficies del Catastro (ya guardadas al consultar la
parcela) y precios del Ministerio de Vivienda (valor tasado y alquiler). Son referencias orientativas
para priorizar y negociar, no una tasación: cada cifra lleva su fuente y su periodo.
"""
from __future__ import annotations

from datetime import date
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.connectors.mivau import FICHA_TASADO, URL_ALQUILER, URL_TASADO_PROV, market_data, norm_name
from app.models import Building, Case, Municipality, Parcel, Property

UTIL_SOBRE_CONSTRUIDA = 0.8  # criterio habitual: la superficie construida incluye muros y zonas comunes
NOTARIADO = "https://www.penotariado.com/"


def _r(x: float | None, nd: int = 0) -> float | None:
    return None if x is None else round(x, nd) if nd else round(x)


def surfaces(db: Session, p: Parcel | None) -> dict[str, Any]:
    """Metros cuadrados según el Catastro, desglosados por uso y por planta."""
    if p is None:
        return {"disponible": False, "motivo": "El expediente no tiene parcela catastral."}
    props = db.scalars(select(Property).where(Property.parcel_id == p.id)).all()
    blds = db.scalars(select(Building).where(Building.parcel_id == p.id)).all()
    usos: dict[str, float] = {}
    plantas: set[str] = set()
    viviendas = 0
    for pr in props:
        cons = pr.constructions or []
        if cons:
            for c in cons:
                u = (c.get("use") or "OTROS").upper()
                usos[u] = usos.get(u, 0) + float(c.get("area_m2") or 0)
                if c.get("floor") is not None:
                    plantas.add(str(c["floor"]))
        elif pr.built_area_m2:
            u = "VIVIENDA" if (pr.use or "").lower().startswith("resid") else (pr.use or "OTROS").upper()
            usos[u] = usos.get(u, 0) + float(pr.built_area_m2)
        if (pr.use or "").lower().startswith("resid"):
            viviendas += 1
    construida = sum(usos.values()) or p.built_area_m2
    vivienda = usos.get("VIVIENDA")
    if vivienda is None and not props and p.built_area_m2 and p.is_residential:
        vivienda = p.built_area_m2  # sin detalle por inmueble: se toma la construida de la parcela
    huella = sum(b.official_area_m2 or 0 for b in blds) or None
    n_viv = viviendas or p.n_dwellings or (1 if vivienda else 0)
    return {
        "disponible": bool(construida or p.area_m2),
        "parcela_m2": _r(p.area_m2),
        "construida_m2": _r(construida),
        "vivienda_m2": _r(vivienda),
        "util_aprox_m2": _r(vivienda * UTIL_SOBRE_CONSTRUIDA) if vivienda else None,
        "otros_usos": [{"uso": k.capitalize(), "m2": _r(v)} for k, v in sorted(usos.items(), key=lambda kv: -kv[1]) if k != "VIVIENDA"],
        "viviendas": n_viv,
        "m2_por_vivienda": _r(vivienda / n_viv) if vivienda and n_viv else None,
        "plantas": len(plantas) or p.floors_max,
        "edificado_catastro_m2": _r(huella),
        "anio_construccion": p.year_built,
        "estado_catastro": p.worst_condition,
        "detalle_por_inmueble": bool(props),
        "fuente": "Dirección General del Catastro (consulta de la parcela y de sus inmuebles)",
    }


def market(db: Session, c: Case, sup: dict[str, Any], reforma_eur_m2: float | None = None) -> dict[str, Any]:
    m = db.get(Municipality, c.municipality_id) if c.municipality_id else None
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    if m is None and p is not None and p.municipality_id:
        m = db.get(Municipality, p.municipality_id)
    if m is None:
        return {"disponible": False, "motivo": "No se sabe en qué municipio está la vivienda."}
    data = market_data()
    out: dict[str, Any] = {"disponible": False, "municipio": m.name, "provincia": m.province_name, "fuentes": [], "avisos": []}
    for k, e in (data.get("errores") or {}).items():
        out["avisos"].append(f"No se pudo descargar «{k}» del Ministerio: {e}")

    anio = sup.get("anio_construccion")
    antigua = not anio or anio <= date.today().year - 5

    # 1) Valor tasado del municipio (> 25.000 hab.); si no, el de la provincia.
    venta = None
    tm = data.get("tasado_municipios") or {}
    rec = (tm.get("municipios") or {}).get(f"{norm_name(m.province_name or '')}|{norm_name(m.name)}")
    if rec:
        eur = (rec.get("mas5") if antigua else rec.get("hasta5")) or rec.get("total")
        prev = ((tm.get("anterior") or {}).get("municipios") or {}).get(f"{norm_name(m.province_name or '')}|{norm_name(m.name)}") or {}
        prev_eur = (prev.get("mas5") if antigua else prev.get("hasta5")) or prev.get("total")
        venta = {
            "ambito": f"Municipio de {rec['municipio']}",
            "periodo": tm.get("periodo"),
            "eur_m2": eur,
            "criterio": "viviendas de más de 5 años" if antigua and rec.get("mas5") else "media de todas las viviendas",
            "eur_m2_reciente": rec.get("hasta5"),
            "tasaciones": rec.get("n_mas5") if antigua and rec.get("mas5") else rec.get("n_total"),
            "variacion_anual_pct": _r((eur / prev_eur - 1) * 100, 1) if eur and prev_eur else None,
            "periodo_anterior": (tm.get("anterior") or {}).get("periodo"),
        }
        out["fuentes"].append({"nombre": "MIVAU · Valor tasado de vivienda libre en municipios de más de 25.000 habitantes (tabla 35103500)", "url": FICHA_TASADO})
    else:
        prov = (data.get("tasado_provincias") or {}).get((m.province_code or "").zfill(2))
        if prov:
            venta = {"ambito": f"Provincia de {m.province_name} (el municipio no tiene estadística propia)", "periodo": prov["periodo"], "eur_m2": prov["valor"],
                     "criterio": "media provincial de vivienda libre", "eur_m2_reciente": None, "tasaciones": None, "variacion_anual_pct": None}
            out["fuentes"].append({"nombre": "MIVAU · Valor tasado de vivienda por provincia (VDP006)", "url": URL_TASADO_PROV})
            out["avisos"].append("Precio provincial: en municipios pequeños suele ser distinto al real de la zona. Compáralo con el portal del Notariado.")
    out["venta"] = venta

    # 2) Alquiler del municipio (Sistema Estatal de Referencia del Precio del Alquiler).
    alq = (data.get("alquiler") or {}).get(m.ine_code)
    alquiler = None
    if alq:
        unif = (sup.get("viviendas") or 1) <= 1 and (p is None or (p.n_dwellings or 1) <= 1)
        tipo = "unifamiliar" if unif and alq["datos"].get("unifamiliar") else "colectiva"
        d = alq["datos"].get(tipo) or {}
        if d.get("precio_mediana") and d.get("superficie_mediana"):
            alquiler = {
                "anio": alq["anio"],
                "tipo": "vivienda unifamiliar" if tipo == "unifamiliar" else "piso en edificio colectivo",
                "renta_mediana": d.get("precio_mediana"),
                "renta_p25": d.get("precio_percent25"),
                "renta_p75": d.get("precio_percent75"),
                "superficie_mediana": d.get("superficie_mediana"),
                "eur_m2_mes": _r(d["precio_mediana"] / d["superficie_mediana"], 2),
                "contratos": d.get("vivienda_recuento"),
            }
            out["fuentes"].append({"nombre": "MIVAU · Sistema Estatal de Referencia del Precio del Alquiler (VDP001)", "url": URL_ALQUILER})
    out["alquiler"] = alquiler

    # 3) Cálculos con los metros de la vivienda.
    m2 = sup.get("vivienda_m2")
    calc: dict[str, Any] = {"m2_usados": m2}
    if m2 and venta and venta.get("eur_m2"):
        calc["valor_mercado"] = _r(m2 * venta["eur_m2"], -3) if m2 * venta["eur_m2"] > 10000 else _r(m2 * venta["eur_m2"])
        if venta.get("eur_m2_reciente") and antigua:
            calc["valor_rehabilitada"] = _r(m2 * venta["eur_m2_reciente"], -3)
        if reforma_eur_m2:
            base = calc.get("valor_rehabilitada") or calc["valor_mercado"]
            calc["coste_reforma"] = _r(m2 * reforma_eur_m2)
            calc["reforma_eur_m2"] = reforma_eur_m2
            calc["valor_objetivo"] = max(0, _r(base - calc["coste_reforma"], -3))
    if m2 and alquiler:
        calc["alquiler_mes"] = _r(m2 * alquiler["eur_m2_mes"], -1)
        if calc.get("valor_mercado"):
            calc["rentabilidad_bruta_pct"] = _r(calc["alquiler_mes"] * 12 / calc["valor_mercado"] * 100, 1)
    out["calculo"] = calc
    out["disponible"] = bool(venta or alquiler)
    out["notariado_url"] = NOTARIADO
    if sup.get("estado_catastro") in ("ruin", "declined"):
        out["avisos"].append("El Catastro la marca como deficiente o en ruina: el valor de mercado es el de una vivienda en uso; descuenta la reforma.")
    out["metodo"] = (
        "Valor de mercado = metros de vivienda (Catastro) × valor tasado medio por m² (Ministerio). "
        "Valor rehabilitada = metros × valor de vivienda reciente (hasta 5 años). "
        "Valor objetivo = valor rehabilitada (o de mercado) − coste de reforma que indiques. "
        "Alquiler = metros × renta mediana por m² del municipio. Son referencias orientativas, no una tasación."
    )
    return out


def valuation(db: Session, c: Case, reforma_eur_m2: float | None = None) -> dict[str, Any]:
    p = db.get(Parcel, c.parcel_id) if c.parcel_id else None
    sup = surfaces(db, p)
    if reforma_eur_m2 is None and c.rehab_cost and sup.get("vivienda_m2"):
        reforma_eur_m2 = round(float(c.rehab_cost) / sup["vivienda_m2"])
    mer = market(db, c, sup, reforma_eur_m2)
    if p is not None and mer.get("disponible"):
        cal, v = mer.get("calculo") or {}, mer.get("venta") or {}
        resumen = {"valor_mercado": cal.get("valor_mercado"), "eur_m2": v.get("eur_m2"), "variacion_anual_pct": v.get("variacion_anual_pct"),
                   "periodo": v.get("periodo"), "fecha": date.today().isoformat()}
        if (p.raw or {}).get("valoracion") != resumen:
            p.raw = {**(p.raw or {}), "valoracion": resumen}  # lo usa el índice comercial
    return {"superficie": sup, "mercado": mer}
