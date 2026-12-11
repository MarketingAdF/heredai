import type { Metadata } from "next";

export const metadata: Metadata = { title: "Contacto · Heredai" };

export default function Contacto() {
  return (
    <>
      <h1>Contacto</h1>
      <p>Para cualquier consulta sobre Heredai o sobre el tratamiento de datos:</p>
      <ul>
        <li>Correo: [Correo electrónico]</li>
        <li>Teléfono: [Teléfono]</li>
        <li>Dirección: [Domicilio]</li>
      </ul>
      <p>Los datos de contacto definitivos están pendientes de confirmar por el despacho.</p>
    </>
  );
}
