# Plantilla de enriquecimiento de datos (`heredai-enriquecimiento.csv`)

Una fila por vivienda. Ábrela con Excel o Google Sheets, rellena lo que sepas y guárdala como
**CSV separado por punto y coma (;)**, en UTF-8. Las celdas que no sepas se dejan **vacías**: nunca
pongas datos supuestos.

La fila que empieza por `EJEMPLO-` es solo de muestra: bórrala antes de enviar.

## Cómo se une con cada vivienda

Por la **referencia catastral** (obligatoria, 14 o 20 caracteres, la del Catastro). Nunca se
une por nombres ni apellidos. Si conoces el expediente (`EXP-2026-…`), ponlo también: sirve de
comprobación.

## Columnas

| Columna | Qué poner | Formato / valores |
|---|---|---|
| `referencia_catastral` | Referencia catastral de la vivienda | Obligatoria |
| `expediente` | Código del expediente en Heredai, si existe | `EXP-2026-000060` |
| `fecha_visita` | Día en que se vio la vivienda | `AAAA-MM-DD` |
| `estado_observado` | Lo que se ve desde la calle | Texto libre: buzón lleno, persianas bajadas… |
| `indicios_desuso` | ¿Parece en desuso? | `si` / `no` / `dudoso` |
| `cartel_venta_alquiler` | ¿Tiene cartel de venta o alquiler? | `si` / `no` |
| `situacion_titular` | Situación del titular **acreditada** | `titularidad_aparentemente_vigente`, `titular_fallecido_acreditado`, `indicios_fallecimiento_pendientes`, `posible_sucesion`, `herencia_en_tramitacion`, `herencia_adjudicada`, `varios_titulares`, `titularidad_desconocida`, `informacion_insuficiente` |
| `situacion_herencia` | Situación de la herencia | `sin_verificar`, `comunidad_hereditaria`, `en_tramitacion`, `adjudicada`, `yacente`, `desconocida` |
| `situacion_registral` | Cómo va lo del Registro | Texto: «nota simple solicitada», «recibida»… |
| `fecha_nota_simple` | Fecha de la nota simple recibida | `AAAA-MM-DD` |
| `origen_contacto` | De dónde sale el contacto | `formulario_propietarios`, `respuesta_carta`, `ayuntamiento`, `nota_simple`, `representante`, `otro` |
| `persona_contacto` | Nombre de quien contactó o del representante | Solo si viene de una vía legítima (ver abajo) |
| `telefono` | Teléfono de contacto | `+34 600 000 000` |
| `email` | Correo de contacto | |
| `consentimiento_contacto` | ¿Ha aceptado que le contactemos? | `si` / `no` |
| `canal` | Por dónde se habla | carta, teléfono, email, despacho… |
| `estado_contacto` | En qué punto está | Texto: pendiente, en conversación… |
| `ultimo_contacto` | Fecha del último contacto | `AAAA-MM-DD` |
| `proximo_seguimiento` | Fecha del próximo seguimiento | `AAAA-MM-DD` |
| `resultado_contacto` | Resultado | Texto libre |
| `precio_pedido_eur` | Precio que pide la propiedad | Número sin puntos: `120000` |
| `coste_reforma_eur_m2` | Coste de reforma por m² (presupuesto o técnico) | Número: `900` |
| `proxima_accion` | Siguiente paso | Texto libre |
| `notas` | Cualquier otra cosa útil | Texto libre |

## Datos personales: solo de vías legítimas

`persona_contacto`, `telefono` y `email` solo pueden rellenarse si el dato viene de:

- el propio propietario o heredero, porque escribió por el formulario o respondió a una carta;
- su representante (abogado, administrador);
- un documento oficial obtenido legalmente, como la nota simple.

No pongas datos sacados de listas de impuestos, de compañías de suministros ni de búsquedas por
apellidos. Si no hay consentimiento para contactar, pon `consentimiento_contacto = no`.
