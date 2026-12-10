"""Plantillas de actuaciones que requieren intervención humana o acreditación.

El sistema NO realiza estas consultas automáticamente: prepara la tarea con instrucciones,
base legal y enlace oficial, y registra el resultado y el documento cuando se obtiene.
Importes orientativos: verificar siempre el importe vigente en la sede oficial.
"""

LEGAL_TASK_TEMPLATES: dict[str, dict] = {
    "nota_simple": {
        "title": "Solicitar nota simple registral",
        "official_url": "https://www.registradores.org",
        "cost_estimate_eur": 9.02,
        "legal_basis": "Publicidad formal del Registro de la Propiedad (arts. 221-222 Ley Hipotecaria): requiere expresar un interés legítimo (p. ej. interés en la adquisición del inmueble).",
        "instructions": (
            "1. Accede a la sede de los Registradores con certificado o usuario.\n"
            "2. Busca la finca por referencia catastral, IDUFIR/CRU o datos registrales.\n"
            "3. Indica la finalidad (interés legítimo: posible adquisición).\n"
            "4. Adjunta la nota obtenida a este expediente y registra titulares, cargas y fecha.\n"
            "Coste orientativo: 9,02 € + IVA por finca (comprobar arancel vigente)."
        ),
    },
    "verificar_titularidad": {
        "title": "Verificar titularidad con la nota simple obtenida",
        "official_url": None,
        "cost_estimate_eur": 0,
        "legal_basis": "Tratamiento de datos obtenidos de publicidad registral para la finalidad declarada.",
        "instructions": "Registra cada titular como persona separada, con porcentaje, fuente (nota simple), fecha y documento justificativo. No completar datos por inferencia.",
    },
    "certificado_defuncion": {
        "title": "Solicitar certificado de defunción (Registro Civil)",
        "official_url": "https://sede.mjusticia.gob.es",
        "cost_estimate_eur": 0,
        "legal_basis": "Publicidad del Registro Civil (Ley 20/2011, arts. 80 y ss.). Solo procede si existe un indicio documentado de fallecimiento del titular.",
        "instructions": "Solicitar únicamente si hay indicio documentado. La falta de información NO es prueba de fallecimiento. Adjuntar el certificado y actualizar el estado del titular a 'fallecido acreditado' solo con el documento.",
    },
    "ultimas_voluntades": {
        "title": "Certificado del Registro General de Actos de Última Voluntad",
        "official_url": "https://sede.mjusticia.gob.es",
        "cost_estimate_eur": 3.86,
        "legal_basis": "Requiere certificado de defunción y han de haber transcurrido 15 días hábiles desde el fallecimiento. Tasa modelo 790 (comprobar importe vigente).",
        "instructions": "Indica si existe testamento y ante qué notario. No permite conocer el contenido: este solo se obtiene a través del notario por quien acredite interés.",
    },
    "consulta_notarial": {
        "title": "Contacto con la notaría (testamento / declaración de herederos)",
        "official_url": "https://www.notariado.org",
        "cost_estimate_eur": None,
        "legal_basis": "El notario solo facilita información a quien acredite interés legítimo; la vía habitual es que los herederos o su representante contacten.",
        "instructions": "Documentar la comunicación. No registrar herederos sin documentación (copia autorizada, acta de notoriedad, escritura de aceptación o comunicación del propio interesado).",
    },
    "declaracion_herederos": {
        "title": "Comprobar existencia de declaración de herederos / aceptación de herencia",
        "official_url": None,
        "cost_estimate_eur": None,
        "legal_basis": "Información que solo se registra cuando la aportan los interesados o consta en el Registro de la Propiedad.",
        "instructions": "Diferenciar: hecho acreditado / indicio / hipótesis / pendiente. Nunca identificar familiares por coincidencia de apellidos.",
    },
    "catastro_datos_protegidos": {
        "title": "Solicitud de datos catastrales protegidos (titular catastral)",
        "official_url": "https://www.sedecatastro.gob.es",
        "cost_estimate_eur": 0,
        "legal_basis": "Art. 53 TRLCI: acceso a datos protegidos con consentimiento del titular o interés legítimo y directo acreditado ante la Gerencia; no basta el interés comercial genérico.",
        "instructions": "Solo procede con habilitación suficiente. Registrar la resolución de la Gerencia como documento.",
    },
    "revision_edictos_boe": {
        "title": "Revisar el Tablón Edictal Único (BOE)",
        "official_url": "https://www.boe.es/tablon_edictal_unico/",
        "cost_estimate_eur": 0,
        "legal_basis": "Publicación oficial. Uso limitado a la finalidad de verificar la situación del inmueble.",
        "instructions": "Buscar edictos relativos al inmueble (p. ej. notificaciones a herencia yacente o herederos desconocidos). Registrar URL y fecha como evidencia.",
    },
    "contacto_representante": {
        "title": "Contactar con representante/profesional identificado",
        "official_url": None,
        "cost_estimate_eur": 0,
        "legal_basis": "Comunicación individual, no automatizada, por canal profesional o expresamente publicado (art. 6.1.f RGPD, previa ponderación).",
        "instructions": "Informar de la identidad del responsable, finalidad y origen de los datos (art. 14 RGPD) en la primera comunicación. Registrar la respuesta y respetar oposición.",
    },
}
