// Variante de color de la interfaz. Granate es la predeterminada; verde es opcional.
// Se guarda por navegador (localStorage) y se aplica antes de pintar mediante app/layout.tsx.
export const THEME_KEY = "heredai.tema";
export const THEMES = [
  { id: "granate", label: "Granate", hint: "Barra lateral granate, botón principal verde", principal: "#4a261c", acento: "#353524" },
  { id: "verde", label: "Verde", hint: "Barra lateral verde, botón principal granate", principal: "#353524", acento: "#4a261c" },
] as const;
export type ThemeId = (typeof THEMES)[number]["id"];

export function getTheme(): ThemeId {
  try {
    return localStorage.getItem(THEME_KEY) === "verde" ? "verde" : "granate";
  } catch {
    return "granate";
  }
}

export function setTheme(id: ThemeId) {
  try {
    localStorage.setItem(THEME_KEY, id);
  } catch {
    /* sin almacenamiento: se aplica solo a esta pestaña */
  }
  if (id === "granate") delete document.documentElement.dataset.tema;
  else document.documentElement.dataset.tema = id;
}

/** Script en línea que aplica la variante guardada antes del primer pintado. */
export const THEME_BOOT = `try{if(localStorage.getItem("heredai.tema")==="verde")document.documentElement.dataset.tema="verde"}catch(e){}`;
