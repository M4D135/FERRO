# FERRO — dépôt de référence

- Décision de David du 16 novembre 2026 : moteur commun aux quatre jeux, entièrement procédural, sans plafond de taille des sources ni des builds. L'éditeur est secondaire.
- `src/ferro/` est la source canonique. Préserver les adaptateurs et identités des jeux ; ne pas recopier leurs règles dans le moteur.
- Géométrie, matériaux, sons et musique générés par le code. Aucun modèle, texture, police ou son importé, aucun CDN ni chargement réseau implicite au runtime.
- Construire avec `python3 tools/build.py`. Vérifier avec `node --test tests/ferro/*.test.mjs tests/recipes.test.cjs`. Choisir les essais navigateur selon les fonctions modifiées.
- Pour une modification du moteur, changer sa version, régénérer son verrou, reconstruire, qualifier EMPRISE puis les hôtes concernés et propager avec `tools/install-ferro.py`.
- Les modules installés dans les jeux doivent conserver les mêmes SHA256. Leurs styles et règles passent par des adaptateurs ; aucune retouche divergente des copies.
- Les captures et journaux dans `docs/ferro-reference/` sont des preuves historiques, pas des assets utilisés au runtime. Ne pas les réécrire pour une nouvelle validation.
- Signaler les limites connues et distinguer vérification locale, commit, push et déploiement. Préserver les changements concurrents et les anciennes releases.
