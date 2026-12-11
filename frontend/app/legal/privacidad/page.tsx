import type { Metadata } from "next";

export const metadata: Metadata = { title: "Privacidad · Heredai" };

export default function Privacidad() {
  return (
    <>
      <h1>Política de privacidad</h1>
      <h2>Responsable del tratamiento</h2>
      <p>
        [Razón social], NIF [NIF], domicilio en [Domicilio]. Correo: [Correo electrónico].
        Delegado de protección de datos, si lo hay: [Datos del DPD].
      </p>
      <h2>Qué datos tratamos</h2>
      <ul>
        <li>De los usuarios de la plataforma: nombre, correo, rol y registro de actividad.</li>
        <li>
          De terceros: los que figuran en fuentes de acceso público (boletines oficiales y Catastro)
          o en documentación obtenida por vías legítimas, limitados a lo necesario para localizar la
          vivienda y estudiar su situación.
        </li>
      </ul>
      <h2>Finalidad y base jurídica</h2>
      <p>
        Gestionar el acceso de los usuarios (ejecución de la relación con el despacho) e investigar
        situaciones de viviendas en desuso por cuenta del despacho (interés legítimo, artículo 6.1.f
        del RGPD). No se toman decisiones automatizadas con efectos jurídicos ni se elaboran perfiles
        de personas.
      </p>
      <h2>Conservación</h2>
      <p>Los datos se conservan mientras sean necesarios para la finalidad y, después, durante los plazos legales de prescripción.</p>
      <h2>Destinatarios</h2>
      <p>
        No se ceden datos salvo obligación legal. Se usan proveedores de alojamiento y base de datos
        con sede o servidores en la Unión Europea, con los que existe contrato de encargo de tratamiento.
      </p>
      <h2>Derechos</h2>
      <p>
        Puede ejercer los derechos de acceso, rectificación, supresión, oposición, limitación y
        portabilidad escribiendo a [Correo electrónico]. También puede reclamar ante la Agencia
        Española de Protección de Datos (<a href="https://www.aepd.es" target="_blank" rel="noreferrer">aepd.es</a>).
      </p>
    </>
  );
}
