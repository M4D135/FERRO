# FERRO World Library 0.1.0

Bibliothèque de contenu autonome utilisée par DESERT avec FERRO 0.3.87-sols.1. Les hôtes l’importent séparément du moteur de rendu. Aucun stockage, aucune règle de progression ni appel réseau. Les coefficients sont des valeurs de jeu choisies pour le prototype.

- Les clés `world.*` désignent une matière, une surface de rendu FERRO, un modèle, une densité sèche en kg/m³, une résistance de jeu en MPa et un facteur de rétention.
- `moduleAt` produit le volume de collision en mètres et les maillages proche et lointain pour un module de chantier. Le constructeur de maillage et la palette sont fournis par l’hôte.
- `field` indexe les retraits de matière par cellule de 1 m et fusionne les intervalles en hauteur. Les coordonnées de l’hôte doivent rester entre −4 095 m et +4 095 m. `query` et `sample` distinguent le sol et le plafond propres à chaque étage.
- `excavate` adapte les nappes carrées de 80 m à pas de 1 ou 4 m. Les 13 valeurs par sommet et les triangles sont au format du rendu FERRO. Les murs non exposés sont retirés.

Contrôle avec `node --test world/world.test.cjs`. Pour importer une copie identique dans DESERT, utiliser son outil `tools/sync-world.py` avec le chemin du dépôt FERRO. Le contenu spécifique des îles et des ateliers reste dans le jeu.
