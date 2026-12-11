"""Ministerio de Vivienda y Agenda Urbana (MIVAU) – estadísticas oficiales de precios. Gratis y reutilizables.

Ficheros usados (probados en vivo el 11-12-2026):
- Tabla 35103500 del Boletín estadístico: valor tasado medio de vivienda libre en los municipios de más
  de 25.000 habitantes, en euros/m², por antigüedad (hasta 5 años / más de 5 años), una hoja por
  trimestre desde 2005. https://cdn.transportes.gob.es/estadistica/BoletinOnline2/35103500.xls
- VDP006_01: valor tasado de vivienda por provincia y trimestre (€/m²). Sirve para municipios pequeños.
- VDP001_01: Sistema Estatal de Referencia del Precio del Alquiler, agregado por municipio (código INE):
  renta mensual y superficie (mediana y percentiles 25/75) por tipo de vivienda y año.
Los datos se descargan como mucho una vez por semana y se guardan resumidos en un fichero temporal.
"""
from __future__ import annotations

import csv
import io
import json
import os
import re
import tempfile
import threading
import time
import unicodedata
from datetime import datetime, timezone
from typing import Any

from app.connectors.base import HttpSource, SourceBadResponse, log_source_query

URL_TASADO_MUNI = "https://cdn.transportes.gob.es/estadistica/BoletinOnline2/35103500.xls"
URL_TASADO_PROV = "https://cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/VDP006_01.csv"
URL_ALQUILER = "https://cdn.mivau.gob.es/portal-web-mivau/Datos_MIVAU/CSV/VDP001_01.csv"
FICHA_TASADO = "https://boletinestadistico.transportes.gob.es/2?nivel=2&orden=35000000"

CACHE_FILE = os.path.join(tempfile.gettempdir(), "heredai_mivau_v1.json")
TTL_S = 7 * 24 * 3600
_lock = threading.Lock()
_mem: dict[str, Any] | None = None


def norm_name(s: str) -> str:
    """«Ejido (El)», «El Ejido» y «Ejido, El» → «ejido». Sin tildes, sin artículos."""
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"\((el|la|los|las|l'|o|a|os|as|es|sa)\)", " ", s)
    s = re.sub(r",\s*(el|la|los|las|l'|o|a|os|as)$", " ", s)
    s = re.sub(r"^(el|la|los|las|o|a|os|as)\s+", " ", s)
    s = s.split("/")[0]
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _num(v: Any) -> float | None:
    try:
        f = float(str(v).replace(",", "."))
        return f if f > 0 else None
    except (TypeError, ValueError):
        return None


class MIVAU(HttpSource):
    key = "mivau"
    min_interval_s = 1.0

    # --- Valor tasado por municipio (> 25.000 habitantes) ------------------------------------------
    def tasado_municipios(self) -> dict:
        import xlrd  # solo aquí: el resto de la aplicación no lo necesita

        r = self.request(URL_TASADO_MUNI, None, "valor_tasado_municipios")
        book = xlrd.open_workbook(file_contents=r.content, on_demand=True)
        names = [n.strip() for n in book.sheet_names()]
        if not names:
            raise SourceBadResponse(self.key, "Tabla 35103500 sin hojas")

        def leer(idx: int) -> tuple[str, dict]:
            sh = book.sheet_by_index(idx)
            periodo = ""
            head = None
            for i in range(min(sh.nrows, 30)):
                v = str(sh.cell_value(i, 1)).strip()
                if "trimestre" in v.lower() and not periodo:
                    periodo = v.replace("(*)", "").strip()
                if v == "Provincia":
                    head = i
                    break
            if head is None:
                raise SourceBadResponse(self.key, f"Hoja {names[idx]} sin cabecera")
            out: dict[str, dict] = {}
            prov = ""
            for i in range(head + 1, sh.nrows):
                p = str(sh.cell_value(i, 1)).strip()
                m = str(sh.cell_value(i, 2)).strip()
                if p:
                    prov = p
                if not m or sh.ncols < 6:
                    continue
                if sh.ncols >= 10:  # desde 2006 aprox.: hasta 5 años, más de 5 años, total y nº de tasaciones
                    rec = {"hasta5": _num(sh.cell_value(i, 3)), "mas5": _num(sh.cell_value(i, 4)), "total": _num(sh.cell_value(i, 5)),
                           "n_hasta5": _num(sh.cell_value(i, 7)), "n_mas5": _num(sh.cell_value(i, 8)), "n_total": _num(sh.cell_value(i, 9))}
                else:
                    rec = {"hasta5": None, "mas5": None, "total": _num(sh.cell_value(i, 3)), "n_total": _num(sh.cell_value(i, 5))}
                if rec["total"] or rec["mas5"]:
                    out[f"{norm_name(prov)}|{norm_name(m)}"] = {"provincia": prov, "municipio": m, **rec}
            book.unload_sheet(idx)
            return periodo, out

        last = len(names) - 1
        periodo, datos = leer(last)
        # Mismo trimestre del año anterior, para la variación interanual.
        prev = None
        m = re.match(r"T(\d)A(\d{4})", names[last])
        if m:
            target = f"T{m.group(1)}A{int(m.group(2)) - 1}"
            if target in names:
                prev = leer(names.index(target))
        return {"periodo": periodo, "hoja": names[last], "municipios": datos,
                "anterior": {"periodo": prev[0], "municipios": prev[1]} if prev else None}

    # --- Valor tasado por provincia ----------------------------------------------------------------
    def tasado_provincias(self) -> dict:
        r = self.request(URL_TASADO_PROV, None, "valor_tasado_provincias")
        best: dict[str, dict] = {}
        for row in csv.DictReader(io.StringIO(r.content.decode("utf-8-sig")), delimiter=";"):
            if (row.get("Régimen") or "").lower() != "libre":
                continue
            cpro = (row.get("CPRO") or "").strip()
            val = _num(row.get("Valor"))
            if not cpro.isdigit() or val is None:
                continue
            key = (int(row["Año"]), int(row["Trimestre"]))
            cur = best.get(cpro.zfill(2))
            if cur is None or key > cur["_k"]:
                best[cpro.zfill(2)] = {"_k": key, "valor": val, "provincia": row.get("Provincia"), "periodo": f"T{key[1]} {key[0]}"}
        return {k: {kk: vv for kk, vv in v.items() if kk != "_k"} for k, v in best.items()}

    # --- Alquiler por municipio (código INE) -------------------------------------------------------
    def alquiler_municipios(self) -> dict:
        """Se lee en streaming (≈ 38 MB) y solo se guarda el último año de cada municipio."""
        t0 = time.monotonic()
        out: dict[str, dict] = {}
        size = 0
        with self._client.stream("GET", URL_ALQUILER) as resp:
            if resp.status_code >= 400:
                log_source_query(self.key, "alquiler_municipios", {}, False, resp.status_code, f"HTTP {resp.status_code}", int((time.monotonic() - t0) * 1000), ctx=self.ctx)
                raise SourceBadResponse(self.key, f"HTTP {resp.status_code}", resp.status_code)
            header: list[str] | None = None
            for line in resp.iter_lines():
                size += len(line) + 1
                if header is None:
                    header = next(csv.reader([line.lstrip("﻿")], delimiter=";"))
                    continue
                vals = next(csv.reader([line], delimiter=";"), None)
                if not vals or len(vals) != len(header):
                    continue
                row = dict(zip(header, vals))
                ine = (row.get("COD_POSTAL") or "").strip()  # en este fichero es el código INE del municipio
                try:
                    year = int(row.get("AÑO") or 0)
                except ValueError:
                    continue
                cur = out.get(ine)
                if cur is None or year > cur["anio"]:
                    cur = out[ine] = {"anio": year, "municipio": row.get("NOMBRE_MUNICIPIO"), "datos": {}}
                elif year < cur["anio"]:
                    continue
                tipo = (row.get("TIPO_VIVIENDA") or "").lower()
                clave = f"{(row.get('ELEMENTO') or '').lower()}_{(row.get('TIPO_MEDIDA') or '').lower()}"
                v = _num(row.get("VALOR"))
                if v is not None:
                    cur["datos"].setdefault(tipo, {})[clave] = v
        log_source_query(self.key, "alquiler_municipios", {}, True, 200, None, int((time.monotonic() - t0) * 1000), size, ctx=self.ctx)
        return out


def market_data(force: bool = False) -> dict:
    """Datos de mercado resumidos, con caché de una semana (memoria + fichero temporal)."""
    global _mem
    with _lock:
        now = time.time()
        if _mem and not force and now - _mem.get("_ts", 0) < TTL_S:
            return _mem
        if not force and os.path.exists(CACHE_FILE):
            try:
                with open(CACHE_FILE, encoding="utf-8") as fh:
                    data = json.load(fh)
                if now - data.get("_ts", 0) < TTL_S:
                    _mem = data
                    return data
            except (OSError, ValueError):
                pass
        src = MIVAU()
        try:
            data: dict[str, Any] = {"_ts": now, "descargado": datetime.now(timezone.utc).isoformat(), "errores": {}}
            for clave, fn in (("tasado_municipios", src.tasado_municipios), ("tasado_provincias", src.tasado_provincias), ("alquiler", src.alquiler_municipios)):
                try:
                    data[clave] = fn()
                except Exception as e:  # una fuente caída no impide usar las demás
                    data[clave] = None
                    data["errores"][clave] = str(e)[:300]
        finally:
            src.close()
        if not data["errores"]:
            try:
                with open(CACHE_FILE, "w", encoding="utf-8") as fh:
                    json.dump(data, fh)
            except OSError:
                pass
            _mem = data
        return data
