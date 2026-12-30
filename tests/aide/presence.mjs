// Préfixes présents dans des valeurs, calculés d'un coup ; la page les tient à jour au fil des messages (State, values-core.js).
export function presence(values) {
  const set = new Set();
  for (const k of Object.keys(values)) {
    let i = k.indexOf(".");
    while (i > 0) { set.add(k.slice(0, i)); i = k.indexOf(".", i + 1); }
    set.add(k);
  }
  return set;
}
