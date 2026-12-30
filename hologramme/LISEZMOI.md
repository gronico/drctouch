# Hologramme hors vaisseau

- `chasseur-core.js` : maillage, arêtes vives, projection et ordre des pièces (sans DOM, testable sous Node). `mesh()` une seule fois, `project(mesh, yaw, pitch, persp)` à chaque image.
- `chasseur.js` : `drawHologram(g, ship, mesh, W, k, yaw, colors)` dessine tout l'écran hors vaisseau (projecteur, faisceau, chasseur) dans un repère W × 360, W = 466 sur 4 colonnes ; `k` = pixels du canvas par unité. `ship` est un second canvas, hors de la page, de même taille. `drawFighter` avec `plan: true, yaw: 0, pitch: 0, persp: 0` dessine le chasseur vu de dessus (bord sans modèle 3D) : le centrer 9 unités sous le milieu, échelle 0,92 pour 190 de large.
- `couleurs.json` : clair, couleur du thème et fond des 19 thèmes. `planche-19-themes.webp` : rendu vérifié.
- Rythme : angle de départ 2,45, puis 0,35 radian par seconde, 25 images par seconde au plus. Moins de mouvement demandé : une seule image fixe à 2,45. Rien n'est dessiné quand l'écran est caché ou qu'on est à bord. Densité limitée à 2.
- Coût mesuré : environ 7 ms par image en 932 × 720 (Chromium sans carte graphique).
- Titre « HORS VAISSEAU » en texte de la page, en haut à gauche (26, 24), 15 px, interlettrage .06em.
