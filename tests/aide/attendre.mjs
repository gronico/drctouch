// Lecture d'une page dans les tests navigateur. Les valeurs du jeu et la mise en page
// n'arrivent qu'un instant après un clic ou un changement de page, de modèle ou de taille :
// on relit jusqu'à la valeur attendue. Une valeur qui reste fausse fait toujours échouer.
export async function settle(read, ok, what, fail, ms = 2000, step = 20) {
  const end = Date.now() + ms;
  for (;;) {
    const v = await read();
    if (ok(v)) return v;
    if (Date.now() >= end) return fail(`${what} : ${typeof v === "string" ? v : JSON.stringify(v)}`);
    await new Promise((r) => setTimeout(r, step));
  }
}
