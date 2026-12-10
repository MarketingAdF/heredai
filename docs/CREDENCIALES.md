# Credenciales

Las fuentes públicas (Catastro, IGN, CartoCiudad, PNOA, BOE, OpenFreeMap) **no necesitan
credenciales**. Solo hace falta configurar lo siguiente en `.env`.

## Obligatorias

| Variable | Cómo obtenerla |
|---|---|
| `SECRET_KEY` | `python -c "import secrets;print(secrets.token_urlsafe(48))"` |
| `FIELD_ENCRYPTION_KEY` | `python -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())"` — **guárdala en lugar seguro**: sin ella no se pueden descifrar los NIF guardados. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Las eliges tú; se crean en el primer arranque. Después, cambia la contraseña desde **Ajustes**. |
| `HTTP_USER_AGENT` | Identificación honesta de la aplicación ante las fuentes públicas, con un contacto real, p. ej. `InmobiliariaIntelligence/0.1 (+contacto: datos@tu-dominio.es)`. |

## Opcionales (generan coste; desactivadas hasta que las configures)

### Claude (Anthropic) – análisis de imágenes

1. Crea una cuenta en la Consola de Anthropic: https://console.anthropic.com
2. Añade un método de pago y, si quieres, un límite de gasto mensual en la propia consola.
3. En **API Keys** crea una clave y ponla en `ANTHROPIC_API_KEY`.
4. Reinicia backend y worker.
5. En la aplicación, **Costes → IA**: autoriza un presupuesto mensual y diario.
6. En **Automatizaciones**, activa «Análisis de imágenes con IA» (por defecto, 20 parcelas/día).

Modelo por defecto: `claude-opus-5-5` (4 $ / 20 $ por millón de tokens de entrada/salida).
Cada llamada registra su coste estimado y se detiene al superar el presupuesto.

### Brave Search API – búsqueda de vías de contacto profesionales

1. Alta en https://api-dashboard.search.brave.com (tiene plan gratuito con límite mensual).
2. Crea una clave de suscripción y ponla en `BRAVE_SEARCH_API_KEY`.
3. **Costes → APIs**: autoriza un presupuesto.
4. Se usa solo desde un expediente, para una persona ya vinculada documentalmente y con la
   base legal escrita.

### Almacenamiento S3 (MinIO, AWS S3, Cloudflare R2…)

`STORAGE_BACKEND=s3`, `S3_ENDPOINT_URL` (vacío para AWS), `S3_BUCKET`, `S3_ACCESS_KEY`,
`S3_SECRET_KEY`, `S3_REGION`. Con `docker compose` se incluye MinIO y se crea el bucket.

## Cuentas para trámites manuales (no se integran en la aplicación)

| Servicio | Uso | Alta |
|---|---|---|
| **registradores.org** | Pedir notas simples (≈ 9,02 € + IVA) | Registro de usuario en la web del Colegio de Registradores; pago con tarjeta o abono. |
| **Sede del Ministerio de Justicia** | Certificados de defunción y de últimas voluntades | Cl@ve o certificado electrónico. |
| **Sede del Catastro** | Datos protegidos (titular catastral) solo con interés legítimo | Certificado electrónico o Cl@ve. |

La aplicación crea la tarea con instrucciones, enlace y base legal; la persona la tramita
y adjunta el documento recibido al expediente.
