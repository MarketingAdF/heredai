# Despliegue en internet: Supabase + Render (todo gratis)

Resultado: HEREDAI accesible desde cualquier dispositivo, con HTTPS, sin depender de
ningún ordenador encendido. **Todo en planes gratuitos** y con una sola cuenta de hosting
(Render).

| Pieza | Servicio | Coste |
|---|---|---|
| Base de datos y archivos | Supabase (proyecto `heredai`, ya creado) | plan gratuito |
| `heredai-api`: API + trabajador con planificador (un solo servicio) | Render, Frankfurt (`render.yaml`) | plan gratuito |
| `heredai-web`: la web (Next.js) | Render, Frankfurt (`render.yaml`) | plan gratuito |
| `heredai-redis`: colas | Render, Frankfurt (`render.yaml`) | plan gratuito |

Límites de los planes gratuitos (a tener en cuenta):

- Los servicios web gratuitos de Render **se duermen tras 15 min sin uso**. La primera
  visita después tarda ≈ 1–2 min (despierta la web y luego la API). Mientras duermen no se
  ejecutan las tareas programadas; las que estén en cola siguen al despertar.
- **750 h/mes por cuenta** entre todos los servicios gratuitos: solo cuentan mientras están
  despiertos. Si se agotan, se suspenden hasta el mes siguiente.
- Render puede reiniciar los servicios gratuitos en cualquier momento; el Redis gratuito no
  guarda datos al reiniciarse (si había una tarea en curso, hay que relanzarla).
- **Supabase gratis** pausa el proyecto si pasa una semana sin actividad; se reactiva
  desde su panel.
- Para tenerlo siempre encendido: en `render.yaml` cambiar `plan: free` por `starter` en
  `heredai-api` y `heredai-web` (≈ 7 $/mes cada uno).

Antes de empezar: la estructura de la base de datos ya debe estar aplicada
(`docs/SUPABASE.md`, comprobación con versión `7c1e4a9b2d30`). Los pasos 3 y siguientes
conviene hacerlos **desde el ordenador**, porque hay que copiar valores del archivo `.env`.

## Paso 1 · Supabase Storage (archivos)

En el proyecto **`heredai`** de Supabase (nunca en el del hub):

1. **Storage → New bucket**. Nombre: `heredai`. **Public bucket: desactivado** (privado).
   Pulsa **Create**.
2. **Project Settings → Storage → S3 Connection** (o *Storage → Settings*):
   - Copia el **Endpoint**. Tiene esta forma:
     `https://uivddbpgutddcwirqcno.storage.supabase.co/storage/v1/s3`
   - En **S3 Access Keys** pulsa **New access key**, ponle de descripción `heredai-render`
     y pulsa **Create**. Copia el **Access key ID** y el **Secret access key**. El secreto
     solo se muestra una vez: guárdalo en un sitio seguro hasta el paso 3.

Estas claves dan acceso total a los archivos: solo van en Render, nunca en un chat ni en
GitHub.

## Paso 2 · Crear la cuenta de Render

1. Entra en [render.com](https://render.com) → **Get Started** → **GitHub**, con la cuenta
   **MarketingAdF** (si GitHub está abierto con otra cuenta, cierra sesión antes).
2. **Authorize Render**.
3. Si Render pide instalar su aplicación en GitHub: **Only select repositories →
   `heredai`** → **Install**. Así solo ve este proyecto.
4. No hace falta tarjeta: todo lo que crea `render.yaml` es gratuito. Si Render la pide,
   no la añadas sin comprobar antes que ningún servicio está en un plan de pago.

## Paso 3 · Crear los servicios (Blueprint)

1. **New → Blueprint** → repositorio **`MarketingAdF/heredai`**, rama `main`. Nombre del
   Blueprint: `heredai`.
2. Render lee `render.yaml` y muestra lo que va a crear. Deben ser **solo** estos tres, todos
   **Free** y en Frankfurt: `heredai-api`, `heredai-web` y `heredai-redis`.
3. Render pide los valores marcados como secretos. Cada uno se copia entero, **todo lo que
   va detrás del `=`**, sin espacios ni comillas:

   | Variable | De dónde sale |
   |---|---|
   | `DATABASE_URL` | `.env`, línea `DATABASE_URL=` |
   | `SECRET_KEY` | `.env`, línea `SECRET_KEY=` |
   | `FIELD_ENCRYPTION_KEY` | `.env` (**exactamente**: si cambia, los datos cifrados no se pueden leer) |
   | `ADMIN_EMAIL` | `.env` |
   | `ADMIN_PASSWORD` | `.env` |
   | `HTTP_USER_AGENT` | `.env` |
   | `S3_ENDPOINT_URL` | Endpoint del paso 1 |
   | `S3_ACCESS_KEY` | Access key ID del paso 1 |
   | `S3_SECRET_KEY` | Secret access key del paso 1 |
   | `CORS_ORIGINS` | `https://heredai-web.onrender.com` (se comprueba en el paso 4) |
   | `BACKEND_URL` | `https://heredai-api.onrender.com` (se comprueba en el paso 4) |

4. Pulsa **Deploy Blueprint** (o **Apply**). La primera vez tarda ≈ 5–10 min.

## Paso 4 · Comprobar las direcciones

Render da a cada servicio una dirección `https://<nombre>.onrender.com`. Si el nombre ya
estaba cogido por otra persona, añade letras al final (p. ej. `heredai-api-x1y2`).

1. Abre **heredai-api** y mira su dirección, arriba. Ábrela añadiendo `/api/health` al
   final: debe mostrar un texto con el estado, sin error.
2. Abre **heredai-web** y mira su dirección.
3. Si alguna **no** es exactamente la que pusiste en el paso 3:
   - Dirección de la API distinta → **heredai-web → Environment → `BACKEND_URL`** → pon la
     buena (sin barra final) → **Save, rebuild and deploy** (se fija al construir: hay que
     volver a construir).
   - Dirección de la web distinta → **Env Groups → heredai-config → `CORS_ORIGINS`** → pon
     la buena → **Save**.

## Paso 5 · Entrar y comprobaciones finales

1. Abre la dirección de **heredai-web** en el móvil o en cualquier ordenador y entra con
   `ADMIN_EMAIL` y `ADMIN_PASSWORD`.
2. Al arrancar por primera vez, la API importa los 8.132 municipios (≈ 3–5 min); se puede
   seguir en **heredai-api → Logs**. Durante ese rato deja la app abierta: si pasan 15 min
   sin visitas, el servicio se duerme y la importación se detiene.
3. En Supabase, **SQL Editor**:
   ```sql
   select count(*) as municipios from municipalities;
   select count(*) as activos from municipalities where research_active;
   ```
   Tras unos minutos: `municipios` 8132 y `activos` 2 (León y Lugo).
4. En la app: sube una foto de prueba a un expediente y comprueba que aparece en
   Supabase → **Storage → heredai**.
5. Apaga la copia local del ordenador de la oficina: ya no hace falta.

Si algún servicio sale en rojo (**Failed**): abre su pestaña **Logs**, copia las últimas
líneas y pásalas para corregirlo.

## Mantenimiento

- **Cada cambio de código** que se suba a GitHub (`main`) se despliega solo en Render.
- **Cada cambio de base de datos**: primero el SQL en Supabase (`docs/SUPABASE.md` §4–§5),
  comprobado, y después subir el código.
- `heredai-api` debe tener **una sola instancia**: lleva dentro el trabajador y el
  planificador (`backend/start-render-free.sh`) y, con dos, las tareas programadas se
  ejecutarían dos veces.
