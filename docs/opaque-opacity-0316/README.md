# Opacité opaque facultative — FERRO 0.3.16

`mesh.opacity` règle la couverture d'un objet opaque entre 0 et 1, avec 1 par
défaut. Les valeurs non finies conservent le défaut ; les autres sont bornées.
Le fondu conserve le matériau, la teinte, l'éclairage et les passes opaques.
`mesh.alpha` reste réservé au contrat des effets translucides.

Le GPU élimine des fragments selon un grain déterministe attaché aux coordonnées
locales de l'objet (64 cellules par unité). La couleur et la profondeur des ombres
utilisent la même fonction. Le masque ne dépend ni de l'heure ni de la caméra.
Les fragments conservés écrivent normalement leur profondeur. Il ne s'agit pas
d'une transparence physique : une couverture intermédiaire laisse voir le grain.

Le format d'instance reste de 16 flottants. Le dernier flottant garde ses marqueurs
historiques 0 et 1 pour une opacité de 1. Pendant le fondu, une teinte explicite
utilise `2 + opacity` ; sans teinte, le marqueur vaut `-1 - opacity`. Le vertex
shader restaure séparément la présence de teinte et la couverture. Les packers
dynamiques, statiques et d'ombres appliquent ce même codage. Les valeurs alpha
des effets restent inchangées. Le repli Canvas applique une opacité de peinture
et pondère les ombres ; son résultat n'est pas un masque de couverture GPU.

## Qualification reproductible

La référence est FERRO `7de089805ba04465d48684085a79a84fa6160b26` (0.3.15).
Le workflow `qualification-opacity.yml` s'exécute sur une branche `codex/**`
dont le commit contient `[qualification-opacity]`, ou sur déclenchement manuel.
Il génère `world`, `depth` et `fx` avec le Naga 30.0.1 verrouillé, régénère le
verrou, construit la distribution complète et exécute les contrats canoniques.
Il exporte les fichiers générés, leurs SHA256, les journaux et les images dans
un artefact nommé avec le SHA du candidat. Le premier commit de sources reste
un candidat de génération jusqu'au réimport exact de ces fichiers et au passage
de la qualification canonique ordinaire.

`renderer-opacity.test.mjs` vérifie le vrai packing, la réutilisation des buffers,
les révisions statiques, les effets et la correspondance GLSL/WGSL. Le banc EGL
exécute les vrais shaders sur un plan procédural : 120 comparaisons à opacité
par défaut (30 matériaux, jour/nuit, avec/sans teinte), puis 28 cas de couverture.
Il exige les mêmes pixels conservés, les mêmes masques couleur/profondeur, des
masques monotones, une couverture proche de la valeur demandée et un grain stable
dans le temps et sous déplacement/rotation de l'objet avec sa caméra.

Le pilote EMPRISE utilise les sept contrats originaux de rendu et de cycle de
vie épinglés par `tests/hosts/emprise/SOURCE.json`, exécutés dans deux hôtes isolés
avec le moteur de référence puis le candidat. Les blobs de l'hôte sont vérifiés
avant leur exécution. Cette réception ne représente ni une compilation complète
de la ville ni une mesure de jeu ou de FPS. Naga valide le WGSL ; l'exécution
matérielle WebGPU et les captures de l'hôte affecté restent des réceptions
distinctes. Les anciennes preuves restent inchangées.

Deux anciens contrats de l'hôte échouent déjà avec le moteur de référence :
`renderer-overlay.mjs` omet `photoOverlay` dans son contexte isolé ;
`webgpu-renderer.mjs` attend 0 octet là où le moteur de référence en produit 128.
Le rapport conserve ces échecs. La comparaison n'accepte leur présence que si
le candidat produit exactement les mêmes signatures et journaux normalisés ;
tout échec supplémentaire bloque. Les cinq autres contrats doivent réussir.
Ce résultat est une absence de régression détectée, pas sept tests réussis.
