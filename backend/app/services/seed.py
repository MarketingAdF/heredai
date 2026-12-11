"""Datos iniciales de configuración (NO son datos de negocio ficticios)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password
from app.models import Automation, Budget, DataSource, PipelineStage, User
from app.models.crm import DEFAULT_STAGES

SOURCES = [
    # key, name, kind, url, terms, licence, cost, automation, limits, status
    ("catastro_ovc", "Catastro – Servicios web OVC (datos no protegidos)", "publica", "https://ovc.catastro.meh.es/OVCServWeb/OVCWcfCallejero/", "https://www.catastro.hacienda.gob.es/ws/Webservices_Libres.pdf", "Reutilización con atribución a la DGC", "Gratuito", "Sí, con límite de frecuencia", "Sin titulares. Cortafuegos puede bloquear IPs de nube.", "degradada"),
    ("catastro_inspire", "Catastro – INSPIRE WFS/ATOM (parcelas y edificios)", "publica", "https://www.catastro.hacienda.gob.es/webinspire/index.html", "https://www.catastro.hacienda.gob.es/webinspire/index.html", "INSPIRE, atribución DGC", "Gratuito", "Sí (ATOM mensual + WFS por celda)", "Recuadro WFS limitado; excluye País Vasco y Navarra", "degradada"),
    ("catastro_wms", "Catastro – WMS cartografía catastral", "publica", "https://ovc.catastro.meh.es/Cartografia/WMS/ServidorWMS.aspx", None, "Atribución DGC", "Gratuito", "Visualización", "Solo imagen", "operativa"),
    ("ign_au", "IGN – WFS INSPIRE Unidades Administrativas", "publica", "https://www.ign.es/wfs-inspire/unidades-administrativas", "https://www.scne.es/", "CC BY 4.0", "Gratuito", "Sí", "—", "operativa"),
    ("cartociudad", "CartoCiudad – Geocodificador (IGN/CNIG)", "publica", "https://www.cartociudad.es/geocoder/api/geocoder/", "https://www.scne.es/", "CC BY 4.0", "Gratuito", "Sí", "Uso razonable", "operativa"),
    ("pnoa", "PNOA – Ortofotos máxima actualidad (IGN)", "publica", "https://tms-pnoa-ma.idee.es/1.0.0/pnoa-ma/{z}/{x}/{-y}.jpeg", "https://www.scne.es/", "CC BY 4.0", "Gratuito", "Sí (teselas)", "Resolución 15-25 cm", "operativa"),
    ("ign_base", "IGN – Mapa base vectorial y ráster", "publica", "https://vt-mapabase.idee.es/", "https://www.scne.es/", "CC BY 4.0", "Gratuito", "Visualización", "—", "operativa"),
    ("ign_mdt", "IGN – Modelo Digital del Terreno (relieve)", "publica", "https://servicios.idee.es/wmts/mdt", "https://www.scne.es/", "CC BY 4.0", "Gratuito", "Visualización", "—", "operativa"),
    ("openfreemap", "OpenFreeMap (OpenStreetMap)", "publica", "https://openfreemap.org", "https://openfreemap.org", "ODbL (datos OSM) / atribución", "Gratuito", "Visualización", "Uso razonable", "operativa"),
    ("boe", "BOE – API de datos abiertos (anuncios de abintestato, herencias yacentes e investigación patrimonial)", "publica", "https://www.boe.es/datosabiertos/api/", "https://www.boe.es/informacion/aviso_legal/", "Reutilización con cita", "Gratuito", "Sí (sumarios diarios y documentos)", "1 petición por segundo; solo se guardan los campos publicados para localizar el inmueble", "operativa"),
    ("registro_propiedad", "Registro de la Propiedad – Nota simple", "protegida", "https://www.registradores.org", None, "Publicidad formal con interés legítimo", "≈9,02 € + IVA por finca", "No (gestión humana)", "Requiere expresar interés legítimo", "manual"),
    ("registro_civil", "Registro Civil – Certificado de defunción", "protegida", "https://sede.mjusticia.gob.es", None, "Publicidad registral", "Gratuito", "No (gestión humana)", "Solo con indicio documentado", "manual"),
    ("ultimas_voluntades", "Registro General de Actos de Última Voluntad", "protegida", "https://sede.mjusticia.gob.es", None, "Requiere certificado de defunción", "Tasa modelo 790", "No (gestión humana)", "15 días hábiles tras fallecimiento", "manual"),
    ("documentacion_aportada", "Documentación aportada por interesados", "manual", None, None, "Consentimiento / interés legítimo", "—", "No", "—", "manual"),
    ("anthropic", "Claude (Anthropic) – análisis de imágenes y documentos", "comercial", "https://docs.anthropic.com", "https://www.anthropic.com/legal", "Comercial", "Pago por uso", "Sí, con presupuesto", "Requiere ANTHROPIC_API_KEY", "no_configurada"),
    ("brave_search", "Brave Search API – búsqueda web contextual", "comercial", "https://api-dashboard.search.brave.com", "https://search.brave.com/help/api", "Comercial", "Plan gratuito limitado / pago", "Manual con base legal", "Requiere BRAVE_SEARCH_API_KEY", "no_configurada"),
]

AUTOMATIONS = [
    ("rastreo_diario", "Rastreo territorial diario", "Procesa las siguientes celdas (centro→periferia) de los municipios activos: parcelas, edificios, candidatos y expedientes.", "app.workers.tasks.daily_crawl", True, "15 2 * * *", {"max_cells_per_municipality": 50, "auto_case_threshold": 35}, None, False),
    ("detalle_inmuebles", "Detalle de cada inmueble (Catastro)", "Datos no protegidos de cada vivienda, local y garaje (uso, superficie, año, planta y puerta) de las viviendas analizadas, empezando por las de mayor índice. Sin coste.", "app.workers.tasks.enrich_properties", True, "30 3 * * *", {"max_parcels_per_day": 300}, None, False),
    ("anuncios_oficiales", "Anuncios oficiales de herencias (BOE)", "Busca en el BOE herencias sin herederos conocidos (abintestato), herencias yacentes y bienes de titularidad desconocida, y localiza sus inmuebles. Avanza hacia atrás hasta 3 años. Sin coste.", "app.workers.tasks.official_notices", True, "50 6 * * *", {"days_back": 1095, "max_days_per_run": 1100}, None, False),
    ("importacion_atom", "Importación mensual ATOM del Catastro", "Descarga completa (parcelas y edificios) de los municipios activos desde INSPIRE ATOM.", "app.workers.tasks.atom_import", True, "40 3 2 * *", {}, None, False),
    ("recalculo_indices", "Recálculo de índices", "Recalcula los tres índices de los expedientes abiertos.", "app.workers.tasks.recompute_scores", True, "10 5 * * *", {}, None, False),
    ("preparar_consultas", "Preparar consultas registrales", "Crea tareas de nota simple para expedientes en 'Titularidad pendiente' sin solicitud abierta.", "app.workers.tasks.prepare_registry_tasks", True, "20 5 * * *", {}, None, False),
    ("deduplicacion", "Eliminación de duplicados", "Detecta expedientes duplicados sobre la misma parcela.", "app.workers.tasks.deduplicate", True, "50 4 * * 0", {}, None, False),
    ("recordatorios", "Recordatorios de seguimiento", "Registra alertas de seguimientos vencidos.", "app.workers.tasks.followup_reminders", True, "25 7 * * *", {}, None, False),
    ("informe_diario", "Informe diario", "Genera el informe de actividad del día anterior.", "app.workers.tasks.daily_report", True, "35 6 * * *", {}, None, False),
    ("comprobacion_fuentes", "Comprobación de fuentes", "Prueba la disponibilidad de cada integración y actualiza su estado.", "app.workers.tasks.check_sources", True, "5 */6 * * *", {}, None, False),
    ("purga_retencion", "Política de conservación (RGPD)", "Purga registros técnicos y personas descartadas según los plazos configurados.", "app.workers.tasks.retention_purge", True, "45 1 * * *", {}, None, False),
    ("analisis_imagenes_ia", "Análisis de imágenes con IA", "Analiza ortofotos PNOA de candidatos con un modelo multimodal. Genera coste.", "app.workers.tasks.ai_image_analysis", False, "0 8 * * *", {"max_per_day": 20}, "ANTHROPIC_API_KEY + presupuesto 'ia'", True),
    ("busqueda_web", "Búsqueda web contextual", "Busca vías de contacto profesionales/publicadas para titulares verificados con base legal registrada. Genera coste.", "app.workers.tasks.web_research", False, "0 9 * * 1-5", {"max_per_day": 10}, "BRAVE_SEARCH_API_KEY + presupuesto 'apis'", True),
]

BUDGET_CATEGORIES = ["ia", "apis", "cartografia", "almacenamiento", "imagenes", "consultas_registrales", "otros"]


def seed(db: Session) -> None:
    for i, (key, label, color, terminal) in enumerate(DEFAULT_STAGES):
        if not db.scalar(select(PipelineStage).where(PipelineStage.key == key)):
            db.add(PipelineStage(key=key, label=label, color=color, is_terminal=terminal, position=i))
    for row in SOURCES:
        key = row[0]
        if not db.get(DataSource, key):
            db.add(DataSource(key=key, name=row[1], kind=row[2], url=row[3], terms_url=row[4], licence=row[5], cost=row[6], automation=row[7], limits=row[8], status=row[9]))
    for key, name, desc, task, enabled, cron, cfg, creds, cost in AUTOMATIONS:
        if not db.scalar(select(Automation).where(Automation.key == key)):
            db.add(Automation(key=key, name=name, description=desc, task_name=task, enabled=enabled, cron=cron, config=cfg, requires_credentials=creds, may_incur_cost=cost))
    for c in BUDGET_CATEGORIES:
        if not db.scalar(select(Budget).where(Budget.category == c)):
            db.add(Budget(category=c, monthly_limit_eur=0, daily_limit_eur=0, hard_stop=True))
    s = get_settings()
    if s.admin_password and not db.scalar(select(User).where(User.email == s.admin_email)):
        db.add(User(email=s.admin_email, full_name="Administrador", password_hash=hash_password(s.admin_password), role="admin"))
    db.commit()
