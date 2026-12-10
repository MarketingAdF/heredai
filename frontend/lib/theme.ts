// Variante de color de la interfaz. Se guarda por navegador (localStorage) y se aplica
// antes de pintar la página mediante el script de app/layout.tsx.
export const THEME_KEY = "heredai.tema";
export const THEMES = [
  { id: "verde", label: "Verde", hint: "Barra lateral verde, botón principal granate", principal: "#353524", acento: "#4a261c" },
  { id: "granate", label: "Granate", hint: "Barra lateral granate, botón principal verde", principal: "#4a261c", acento: "#353524" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

export function getTheme(): ThemeId {
  try {
    return localStorage.getItem(THEME_KEY) === "granate" ? "granate" : "verde";
  } catch {
    return "verde";
  }
}

export function setTheme(id: ThemeId) {
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    /* sin almacenamiento: se aplica solo a esta pestaña */
  }
  if (id === "verde") delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = id;
}

/** Script en línea que aplica la variante guardada antes del primer pintado. */
export const THEME_BOOT = `try{if(localStorage.getItem("heredai.tema")==="granate")document.documentElement.dataset.tema="granate"}catch(e){}`;
