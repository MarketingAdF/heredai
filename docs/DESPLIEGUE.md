# Despliegue en internet: Supabase + Render + Netlify

Resultado: HEREDAI accesible desde cualquier dispositivo, con HTTPS, sin depender de
ningún ordenador encendido.

| Pieza | Servicio | Coste aproximado |
|---|---|---|
| Base de datos y archivos | Supabase (proyecto `heredai`, ya creado) | plan gratuito |
| API + trabajador con planificador + Redis | Render, región Frankfurt (`render.yaml`) | 2 × Starter ≈ 14 $/mes; Redis gratis |
| Web | Netlify (`netlify.toml`) | plan gratuito |

Antes de empezar: la estructura de la base de datos ya debe estar aplicada
(`docs/SUPABASE.md`, comprobación con versión `7c1e4a9b2d30`). Los pasos 2 y 4 conviene
hacerlos **desde el ordenador**, porque hay que copiar valores del archivo `.env`.

## Paso 1 · Supabase Storage (archivos)

En el proyecto **`heredai`** de Supabase (nunca en el del hub):

1. **Storage → New bucket**. Nombre: `heredai`. **Public bucket: desactivado** (privado).
   Pulsa **Create**.
2. **Project Settings → Storage → S3 Connection** (o *Storage → Settings*):
   - Copia el **Endpoint**. Tiene esta forma:
     `https://uivddbpgutddcwirqcno.storage.supabase.co/storage/v1/s3`
   - En **S3 Access Keys** pulsa **New access key**, ponle de descripción `heredai-render`
     y pulsa **Create**. Copia el **Access key ID** y el **Secret access key**. El secreto
     solo se muestra una vez: guárdalo hasta el paso 2.

Estas claves dan acceso total a los archivos: solo van en Render, nunca en un chat ni en
GitHub.

## Paso 2 · Render (API, trabajador y Redis)

1. Entra en [render.com](https://render.com) y crea una cuenta con **GitHub**, usando la
   cuenta **MarketingAdF**. Autoriza a Render a ver el repositorio `heredai`.
2. Añade una tarjeta en **Billing**: los servicios Starter son de pago.
3. **New → Blueprint** → elige el repositorio **`MarketingAdF/heredai`**, rama `main`.
   Render lee `render.yaml` y muestra lo que va a crear: `heredai-api`, `heredai-worker`
   y `heredai-redis`, todo en Frankfurt.
4. Render pide los valores marcados como secretos. Rellénalos así:

   | Variable | De dónde sale |
   |---|---|
   | `DATABASE_URL` | `.env`, línea `DATABASE_URL=` (todo lo que va detrás del `=`) |
   | `SECRET_KEY` | `.env`, igual |
   | `FIELD_ENCRYPTION_KEY` | `.env`, igual (**exactamente**: si cambia, los datos cifrados no se pueden leer) |
   | `ADMIN_EMAIL` | `.env` |
   | `ADMIN_PASSWORD` | `.env` |
   | `HTTP_USER_AGENT` | `.env` |
   | `CORS_ORIGINS` | de momento `https://heredai.netlify.app` (se corrige en el paso 4) |
   | `S3_ENDPOINT_URL` | Endpoint del paso 1 |
   | `S3_ACCESS_KEY` | Access key ID del paso 1 |
   | `S3_SECRET_KEY` | Secret access key del paso 1 |

5. Pulsa **Deploy Blueprint**. Tarda unos minutos. Cuando `heredai-api` esté en verde
   (**Live**), copia su dirección, arriba en la página del servicio. Será parecida a
   `https://heredai-api.onrender.com`.
6. Comprobación: abre `https://heredai-api.onrender.com/api/health` (con tu dirección).
   Debe mostrar un texto con el estado, sin error.

Al arrancar por primera vez, la API encola la importación de los 8.132 municipios y el
trabajador la procesa (≈ 3–5 min). Se puede seguir en **heredai-worker → Logs**.

## Paso 3 · Netlify (la web)

1. Entra en [netlify.com](https://app.netlify.com) con una cuenta para HEREDAI (con
   **GitHub → MarketingAdF**). No uses la cuenta o el equipo del hub.
2. **Add new project → Import an existing project → GitHub** → `MarketingAdF/heredai`.
3. Netlify lee `netlify.toml` (carpeta `frontend`, comando `npm run build`). No cambies
   nada de eso.
4. **Antes de pulsar Deploy**, en **Environment variables → Add variable**:
   - Key: `BACKEND_URL`
   - Value: la dirección de la API del paso 2, **sin barra al final**
     (p. ej. `https://heredai-api.onrender.com`).
5. **Deploy**. Al terminar, Netlify da una dirección (`https://algo-raro.netlify.app`).
   En **Project configuration → Change project name** ponle `heredai` si está libre.

Si cambias `BACKEND_URL` más adelante, hay que volver a desplegar
(**Deploys → Trigger deploy → Deploy project**): la dirección se fija al construir.

## Paso 4 · Unir las dos partes

1. En Render: **Env Groups → heredai-config → `CORS_ORIGINS`** → pon la dirección final
   de Netlify (p. ej. `https://heredai.netlify.app`) → **Save**. Render reinicia los
   servicios solo.
2. Abre la dirección de Netlify en el móvil o en cualquier ordenador y entra con
   `ADMIN_EMAIL` y `ADMIN_PASSWORD`.

## Paso 5 · Comprobaciones finales

- En Supabase, **SQL Editor**:
  ```sql
  select count(*) as municipios from municipalities;
  select count(*) as activos from municipalities where research_active;
  ```
  Tras unos minutos: `municipios` 8132 y `activos` 2 (León y Lugo).
- En la app: sube una foto de prueba a un expediente y comprueba que aparece en
  Supabase → **Storage → heredai**.
- Apaga la copia local del ordenador de la oficina: ya no hace falta.

## Mantenimiento

- **Cada cambio de código** que se suba a GitHub (`main`) se despliega solo en Render y en
  Netlify.
- **Cada cambio de base de datos**: primero el SQL en Supabase (`docs/SUPABASE.md` §4–§5),
  comprobado, y después subir el código.
- `heredai-worker` debe tener **una sola instancia**: lleva dentro el planificador y,
  con dos, las tareas programadas se ejecutarían dos veces.
