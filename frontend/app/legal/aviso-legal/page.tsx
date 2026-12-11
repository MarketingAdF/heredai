import type { Metadata } from "next";

export const metadata: Metadata = { title: "Aviso legal · Heredai" };

export default function AvisoLegal() {
  return (
    <>
      <h1>Aviso legal</h1>
      <h2>Titular</h2>
      <p>
        En cumplimiento de la Ley 34/2002, de servicios de la sociedad de la información y de
        comercio electrónico (LSSI-CE), se informa de que esta plataforma pertenece a
        [Razón social], con NIF [NIF], domicilio en [Domicilio] e inscrita en [Registro]. Correo de
        contacto: [Correo electrónico].
      </p>
      <h2>Objeto</h2>
      <p>
        Heredai es una herramienta de uso interno del despacho para localizar viviendas en desuso a
        partir de datos públicos y gestionar su investigación por vías legítimas. El acceso está
        restringido a usuarios autorizados.
      </p>
      <h2>Condiciones de uso</h2>
      <p>
        Los usuarios se comprometen a utilizar la plataforma conforme a la ley y a su finalidad, a
        custodiar sus credenciales y a no emplear la información para fines distintos de los
        autorizados por el despacho.
      </p>
      <h2>Fuentes y responsabilidad</h2>
      <p>
        La información procede de fuentes públicas (Catastro, Instituto Geográfico Nacional, boletines
        oficiales y otras). El titular no garantiza su exactitud ni su actualidad, y ningún dato de la
        plataforma constituye por sí solo una conclusión jurídica.
      </p>
      <h2>Propiedad intelectual</h2>
      <p>
        El diseño, la marca y el código de Heredai pertenecen a su titular. Los datos de terceros se
        usan de acuerdo con sus licencias y se citan en la sección de fuentes.
      </p>
      <h2>Legislación aplicable</h2>
      <p>Este aviso se rige por la legislación española. Para cualquier controversia serán competentes los juzgados de [Ciudad].</p>
    </>
  );
}
