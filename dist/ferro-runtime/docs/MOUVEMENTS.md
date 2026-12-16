# FERRO World · Origine des captures

Les rotations proviennent de dix-huit prises du [CMU Graphics Lab](https://mocap.cs.cmu.edu/) mises en forme par [CodePawl](https://huggingface.co/datasets/codepawl/cmu-mocap-glb). Seul le squelette source a servi à la préparation des pistes. DESERT conserve son personnage et ses proportions. Le navigateur lit les courbes dérivées dans le HTML.

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

[Origine et conditions de diffusion](https://mocap.cs.cmu.edu/faqs.php) · [Liste des prises, chemins des squelettes et empreintes](../world/sources/captures-cmu.json)

| Prise | Trames, origine zéro | Utilisation |
| --- | --- | --- |
| 07_01 | 63 à 128 | Marche lente, cycle de 65 intervalles à 60 Hz |
| 02_03 | 3 à 49 | Trot, amplitude et flexion des bras |
| 09_01 | 19 à 63 | Course, retour de la jambe et phase aérienne |
| 111_01 | 177 à 265 | Recul |
| 141_33 | 94 à 134 | Pas chassés, réflexion pour la gauche |
| 111_28 | 10 à 178 | Attente, asymétrie des bras et transfert de poids |
| 02_06 | 182 à 289 | Descente du bassin et trajectoire de la main pendant la collecte |
| 69_16 | 91 à 184 | Rotation du bassin et levée des pieds lors du pivot |
| 13_39 | 51 à 146 | Saut sur place |
| 105_39 | 54 à 149 | Saut avec élan |
| 126_04 | 462 à 559 | Brasse sur place, lente et immergée |
| 126_11 | 752 à 887 | Crawl en surface |
| 80_05 | 311 à 413 | Creusement à la pelle |
| 79_34 | 195 à 289 | Geste de pêche adapté à l’épuisette |
| 80_16 | 650 à 737 | Geste de mélange adapté au tamis |
| 62_07 | 690 à 759 | Geste de martelage adapté au maillet de montage |
| 143_13 | 44 à 97 | Levée d’un panier |
| 79_38 | 142 à 455 | Prise d’eau avec la jarre |

L’extracteur compose les transformations des os dans le repère du monde, puis retrouve les axes du corps à partir des hanches. Il retire le déplacement global et la pente résiduelle de la piste. Chaque courbe est filtrée et rééchantillonnée en 48 points. Les canaux de marche gardent le déphasage des bras, des épaules, du bassin et des chevilles. Les deux côtés ne dépendent plus d’une seule oscillation symétrique.

Le contrôleur interpole ces valeurs par cubiques en conservant la même phase pendant les changements d’allure. Le déplacement dans l’île reste piloté par la simulation. Les longueurs des segments du marin, les contacts de la semelle, la pente, les cibles de la main et le volume de l’outil sont traités à l’exécution. Les dix courbes ajoutées gardent les directions des bras et des jambes, les rotations du tronc et les variations de la tête. Les squelettes de nage sont issus du [sujet 126 du CMU Graphics Lab](https://mocap.cs.cmu.edu/search.php?subjectnumber=126). Le personnage, les outils et les animations intégrées restent utilisables sans réseau.

## Régénération

`tools/mouvements.py` est l’extracteur original avec ses chemins adaptés. Depuis FERRO, lancer `python3 tools/mouvements.py /dossier/des/squelettes` avec NumPy. Le script compare le SHA-256 de chaque GLB à celui du manifeste, puis écrit le fichier intermédiaire `world/generators/captures.js`. Toute modification de son empreinte exige de vérifier les données et leur attribution avant la mise à jour de `world/sources/motion-origin.json`. Exécuter ensuite `python3 tools/build-world.py`. Le jeu ne charge aucun GLB.

Les pistes de locomotion contiennent 24 canaux, celles du pivot et du ramassage respectivement cinq et six. Les dix autres pistes ont 44 canaux incluant les directions des segments. Le contrôleur portable réalise l’interpolation, le mélange des allures, le pivot, le changement de nage et les phases de saut. Le jeu reste responsable des collisions, de l’ancrage des semelles et du contact avec les objets.
