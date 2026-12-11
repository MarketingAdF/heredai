# Cumplimiento (RGPD, LOPDGDD y uso de fuentes)

Este documento describe **cómo está aplicado en el código** cada principio. No es
asesoramiento jurídico: la empresa debe completar su registro de actividades, la
evaluación de impacto (si procede) y la información a los interesados.

## Principios aplicados en el código

| Principio | Cómo se aplica |
|---|---|
| Sin accesos no autorizados | Los conectores solo llaman a servicios públicos documentados, con un User-Agent honesto y configurable y un ritmo mínimo entre peticiones. No se rotan identidades ni se eluden bloqueos: si una fuente bloquea, la tarea se marca como error y se reintenta otro día. |
| Datos protegidos solo por vía legítima | Titulares, defunciones y testamentos **no se obtienen automáticamente**. Se crean tareas (nota simple, certificado de defunción, últimas voluntades, edictos BOE) con su base legal, enlace oficial y coste estimado; una persona las tramita y adjunta el documento. |
| No inventar personas ni vínculos | Una persona solo se registra con `legal_basis` y `source_description` obligatorios. Una titularidad exige fuente (`nota_simple`, `documentacion_aportada`, `certificacion_registral`, `catastro_datos_protegidos_autorizado`) y fecha de consulta; marcarla como «verificada» exige adjuntar el documento (si no, error 422). |
| La falta de información no es fallecimiento | Marcar «fallecido acreditado» exige nivel «hecho acreditado» **y** documento adjunto (error 422 en caso contrario, con ese mensaje). La ausencia de datos se refleja como «titularidad desconocida» o «información insuficiente». |
| No asumir ausencia de herederos | El motor de herencias solo registra situaciones con nivel de evidencia (hecho acreditado / indicio documentado / hipótesis / pendiente). No existe ninguna regla que deduzca «sin herederos». |
| Anuncios oficiales (BOE) | Se usan para su finalidad: el abintestato se publica para llamar a quien tenga mejor derecho a la herencia. Se guarda solo lo necesario para localizar el inmueble (expediente, causante fallecido, fallecimiento, último domicilio y bienes); se eliminan NIF/DNI y no se copian nombres de terceros vivos (denunciantes, familiares). La localización por dirección es un «indicio». Que el Estado inicie un abintestato no se trata como prueba de que no haya herederos. |
| Sin perfiles de personas vulnerables | No se estima la edad, la salud ni la situación personal de nadie para seleccionar viviendas o contactos. |
| Sin parentescos por apellidos ni inferencias | No hay ninguna búsqueda ni regla por apellidos. Los posibles herederos solo se añaden manualmente con fuente documental. |
| Sin doxxing ni datos filtrados | La búsqueda web (opcional, desactivada) solo se lanza para una persona ya vinculada documentalmente, con base legal escrita; excluye redes sociales personales y agregadores de datos; guarda URL y motivo como «coincidencia no confirmada» hasta validación humana; no extrae teléfonos ni domicilios. |
| Sin decisiones jurídicas automáticas | Los índices son orientativos y explican sus factores. Los cambios de estado jurídico los hace una persona. La IA describe indicios visibles; su resultado se guarda como «indicio» y nunca concluye que una vivienda esté en desuso. |
| Sin comunicaciones automáticas | La plataforma no envía mensajes a titulares. Las vías de contacto se validan y usan manualmente. |
| Minimización y cifrado | El NIF/CIF se cifra (Fernet, `FIELD_ENCRYPTION_KEY`). Los adjuntos se guardan con permisos 600 (local) o cifrado del servidor (S3). |
| Trazabilidad | `source_queries` registra cada consulta externa (fuente, operación, finalidad, actor, resultado). `activity_log` registra cada acción con usuario y fecha. |
| Derechos de los interesados | Acceso/portabilidad: `GET /api/persons/{id}/export`. Supresión: `DELETE /api/persons/{id}` (anonimiza y marca para purga). |
| Conservación limitada | Automatización «Política de conservación»: purga consultas técnicas (365 días) y personas descartadas (90 días), configurable. |
| Sin costes no autorizados | Las automatizaciones con coste vienen desactivadas; activarlas exige un presupuesto autorizado (error 412 si no). Cada llamada de pago se registra y se detiene al superar el límite. |
| Permisos | Roles: administrador, analista, agente, lector. Las operaciones sobre personas requieren analista o superior; la supresión, administrador. |

## Pendiente por parte de la empresa

- Registro de actividades de tratamiento y, si procede, evaluación de impacto.
- Texto informativo para los interesados en el primer contacto (art. 14 RGPD).
- Contrato de encargado del tratamiento con los proveedores en la nube que se usen.
- Revisión periódica de las condiciones de uso de cada fuente (ver `FUENTES.md`).
