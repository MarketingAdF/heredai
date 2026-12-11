# Base de datos en Supabase

HEREDAI guarda sus datos en un **proyecto de Supabase propio y exclusivo**. No se
comparte con ningún otro proyecto (en particular, **nunca con el Supabase del hub de
/FUNDACIONES**). La aplicación usa Supabase solo como PostgreSQL + PostGIS: no usa su
API REST, ni su autenticación, ni sus claves `anon` o `service_role`.

Redis (colas) y el almacenamiento de archivos siguen fuera de Supabase, como en
`docker-compose.yml`.

## 1. Crear el proyecto (una sola vez)

1. En [supabase.com/dashboard](https://supabase.com/dashboard) pulsa **New project**.
   Si la organización también tiene el proyecto del hub, comprueba que estás creando
   uno **nuevo** y no abriendo el existente.
2. Nombre: `heredai`. Región: la más cercana a España (**West EU (Paris)** o
   **Central EU (Frankfurt)**).
3. **Database password**: genera una larga y guárdala solo en tu `.env` (nunca en el
   repositorio ni en un chat).

## 2. Activar PostGIS

**Database → Extensions →** busca `postgis` → actívala eligiendo el esquema
**`extensions`** (no `public`). Así sus tablas internas no quedan expuestas en la API.

## 3. Copiar la cadena de conexión al `.env`

1. Pulsa **Connect** (arriba) → pestaña **Connection string** → **Session pooler**.
   No uses *Direct connection* (solo funciona por IPv6) ni *Transaction pooler*
   (puerto 6543, incompatible con las sentencias preparadas de psycopg).
2. La cadena tiene esta forma:
   `postgresql://postgres.<REF>:[YOUR-PASSWORD]@aws-0-<REGION>.pooler.supabase.com:5432/postgres`
3. En `.env` (raíz del proyecto) pon:
   ```
   DATABASE_URL=postgresql+psycopg://postgres.<REF>:<CONTRASEÑA>@aws-0-<REGION>.pooler.supabase.com:5432/postgres?sslmode=require
   ```
   Cambios respecto a lo copiado: `postgresql://` pasa a `postgresql+psycopg://`, la
   contraseña va sin corchetes y se añade `?sslmode=require` al final. Si la contraseña
   tiene símbolos como `@`, `:` o `/`, genera otra solo con letras y números.

## 4. Aplicar los cambios de la base de datos (migraciones)

Sin Docker ni programas instalados: cada cambio de estructura llega como un **archivo SQL**
en `backend/alembic/sql/`, numerado en orden (`001_...sql`, `002_...sql`...). Cada
archivo se aplica **una sola vez**, en orden, y nunca se edita después de aplicado.

1. Abre el archivo en GitHub (`MarketingAdF/heredai` → `backend/alembic/sql/`) o en la
   carpeta del proyecto, y copia **todo** su contenido.
2. En el panel del proyecto `heredai` de Supabase: **SQL Editor → New query**, pega y
   pulsa **Run**.
3. Debe terminar con «Success. No rows returned». Si sale un error, no sigas: copia el
   mensaje completo y pásalo a la sesión de Claude Code.

Notas prácticas:
- Si Supabase avisa de que se crean tablas sin RLS, elige **«Run and enable RLS»**.
- Desde el móvil, en GitHub usa el botón **«Copy raw file»** (arriba a la derecha del
  archivo) para copiarlo entero. Si al copiar cambian las comillas rectas `'` por curvas
  `’`, el SQL falla: corrígelas a mano.
- Después de pegar y ejecutar, vuelve a pulsar **Run** en la pestaña de la comprobación:
  el resultado anterior no se actualiza solo.

Cada archivo va dentro de una transacción (`BEGIN; ... COMMIT;`): si falla, no deja
nada a medias. También actualiza la tabla `alembic_version`, así que la aplicación sabe
en qué versión está la base de datos.

## 5. Comprobar en Supabase

En el panel del proyecto `heredai`: **SQL Editor → New query**, pega y ejecuta:

```sql
select
  (select version_num from alembic_version)                       as version,
  (select extversion from pg_extension where extname = 'postgis') as postgis,
  (select count(*) from pg_tables
     where schemaname = 'public' and tablename <> 'spatial_ref_sys') as tablas,
  (select count(*) from pg_tables
     where schemaname = 'public' and tablename <> 'spatial_ref_sys'
       and not rowsecurity)                                        as tablas_sin_rls;
```

Resultado correcto con la estructura actual:

| version | postgis | tablas | tablas_sin_rls |
|---|---|---|---|
| `fd72663e1b7c` | 3.x | 30 | **0** |

(30 = las 29 tablas de la aplicación + `alembic_version`. Archivos aplicados: `001`, `002`
y `003_anuncios_oficiales.sql`, que añade `official_notices` y `notice_scan_days`.)

`tablas_sin_rls` debe ser siempre **0**: con RLS activado y sin políticas, la API
pública de Supabase no puede leer ni escribir nada. El backend no se ve afectado porque
se conecta como propietario de las tablas. Como comprobación extra, **Advisors →
Security Advisor** no debe mostrar errores sobre tablas de `public`.

## 6. Primer arranque

Con la base de datos recién creada (solo estructura), al arrancar la aplicación por
primera vez se crean el administrador (ADMIN_EMAIL / ADMIN_PASSWORD), las etapas del CRM,
las fuentes y las automatizaciones, y se encola la importación de los 8.132 municipios
del IGN (≈ 3 min). Después quedan activados León y Lugo. No hace falta importar nada a
mano.

Comprobación tras unos minutos (SQL Editor):

```sql
select count(*) as municipios from municipalities;
```

## 7. Cada vez que cambie la base de datos

Cuando un cambio del código añada una migración nueva, Claude Code te dirá qué archivo
de `backend/alembic/sql/` es nuevo. Entonces:

1. Paso 4: pega ese archivo en el SQL Editor y ejecútalo.
2. Paso 5: ejecuta la consulta de comprobación y confirma que `version` es la nueva y
   `tablas_sin_rls` es 0 (y lo que indique la propia migración).
3. Dile a Claude Code el resultado (o pégale una captura) antes de seguir.

Para deshacer un cambio, Claude Code te dará el SQL de vuelta atrás de esa migración;
no borres tablas a mano.

## Pruebas automáticas

Las pruebas **nunca** usan Supabase: necesitan un PostgreSQL + PostGIS local desechable
(`TEST_DATABASE_URL`, base `inmo_test`), que hoy no está instalado en este ordenador.
Mientras no lo esté, los cambios se prueban en la medida posible y se dice qué quedó sin
probar.
