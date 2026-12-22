/** Écrit un texte seulement s'il change : sinon le navigateur refait sa mise en page à chaque image. */
export function put(e: Element, text: string) { if (e.textContent !== text) e.textContent = text; }
