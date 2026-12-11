import type { Metadata } from "next";

export const metadata: Metadata = { title: "Cookies · Heredai" };

export default function Cookies() {
  return (
    <>
      <h1>Política de cookies</h1>
      <h2>Qué usamos</h2>
      <p>
        Heredai no usa cookies publicitarias ni de analítica. Solo guarda en el navegador lo
        imprescindible para funcionar: la sesión iniciada y las preferencias de la plataforma
        (por ejemplo, el tema de color o la vista del mapa).
      </p>
      <h2>Por qué no pedimos consentimiento</h2>
      <p>
        Al tratarse de almacenamiento técnico necesario para prestar el servicio que el usuario
        solicita, está exento de consentimiento según el artículo 22.2 de la LSSI-CE.
      </p>
      <h2>Cómo borrarlo</h2>
      <p>
        Al cerrar sesión se elimina la sesión guardada. También puede borrar los datos del sitio
        desde la configuración de su navegador.
      </p>
      <h2>Servicios de terceros</h2>
      <p>
        Los mapas cargan teselas de servicios públicos (Catastro, IGN, OpenFreeMap). Estas peticiones
        no instalan cookies de seguimiento por parte de Heredai.
      </p>
    </>
  );
}
