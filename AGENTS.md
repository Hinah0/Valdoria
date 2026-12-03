# Règles du projet Valdoria

## Changelog obligatoire à chaque push Git
Avant chaque `git push` vers GitHub (`Hinah0/Valdoria`) :
1. **Créer un fichier de changelog** dans `changelogs/` au format `vX.Y.Z-titre-court.md` (ex. `v0.5.0-nouvelles-unites.md`).
2. **Rédiger en français simple (non technique)** en séparant clairement :
   - **Nouvelles mécaniques** ajoutées,
   - **Interface & Audio** (si applicable),
   - **Équilibrage & Corrections** (PV, coûts, vitesses, caps, correctifs).
3. **Mettre à jour `changelogs/README.md`** en ajoutant la nouvelle version en haut du tableau.
4. **Inclure `changelogs/` dans le commit** poussé sur `main`.
5. **Résumer simplement le changelog** dans la réponse au joueur juste après le push.
