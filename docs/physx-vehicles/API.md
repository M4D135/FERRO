# Corps de véhicules et surfaces PhysX

L'adaptateur `src/ferro/physx.js` utilise le SDK PhysX 5.12.0 réellement exécuté par le WASM embarqué. Les masses, inerties, forces, contacts, vitesses et poses ci-dessous sont ceux de cette scène native. Il ne contient ni intégrateur automobile concurrent, ni règle de conduite, ni dimensions propres à un véhicule. Les suspensions et les pneus de l'hôte fournissent des efforts ; PhysX intègre le mouvement et résout les contacts.

## Unités et boucle

Les longueurs sont en mètres, le temps en secondes, la masse en kilogrammes, les angles en radians. Les forces sont en newtons, les couples en newtons-mètres, les impulsions en newtons-secondes et les inerties en kg·m². Les vecteurs d'entrée acceptent des tableaux JavaScript ou typés. Une pose est `[x,y,z,qx,qy,qz,qw]`, avec quaternion unitaire.

```js
await FPhysX.init(); // runtime embarqué préchargé ; aucune requête réseau
const world = FPhysX.createWorld({
  gravity: [0, -9.81, 0],
  fixedStep: 1 / 120,
  maxSubSteps: 1,
  contacts: true,
  maxContactPoints: 128,
  ccdMaxPasses: 8
});
```

L'hôte applique les efforts **avant chaque pas fixe**, puis appelle `world.step(1 / 120)`. PhysX consomme les forces au premier pas simulé : appeler `force` une seule fois avant un `step` comportant plusieurs sous-pas ne répète pas cet effort sur les sous-pas suivants. La fraction de temps est conservée ; une dette au-delà de `maxSubSteps` est abandonnée, comme dans l'API existante. `step` retourne `true` seulement s'il a simulé au moins un pas. Aucune garantie de déterminisme binaire entre plateformes n'est ajoutée.

## Création des corps

Les anciennes signatures `addBox(pos, half, options)`, `addSphere(pos, radius, options)` et `addCapsule(pos, radius, totalHeight, options)` restent valides. `half` contient les demi-dimensions. La capsule conserve son axe local vertical Y.

Options communes :

| Option | Signification |
| --- | --- |
| `type` | `'dynamic'` par défaut, `'static'` ou `'kinematic'` |
| `quaternion` | Orientation initiale `[x,y,z,w]` ; identité par défaut |
| `mass` | Masse strictement positive, `1` par défaut |
| `centerOfMass` | Position du centre de masse dans le repère local du corps |
| `inertia` | Diagonale positive `[Ix,Iy,Iz]`, autour du centre de masse, exprimée dans les axes locaux du corps |
| `ccd` | Active le CCD d'un corps dynamique ; refusé pour un corps cinématique |
| `linearDamping`, `angularDamping` | Amortissements natifs positifs ou nuls ; sans option, valeurs natives existantes |
| `solverIterations` | `[position,velocity]`, entiers de 1 à 255 |
| `group`, `mask` | Bits de filtrage des collisions ; tous les bits par défaut |
| `queryGroup` | Groupe des requêtes, hérite de `group` |
| `friction`, `restitution` | Matériau natif ; respectivement `.6` et `0` par défaut |

Sans `inertia`, PhysX calcule les propriétés de masse à partir des formes. Avec `inertia`, le repère inertiel est explicitement aligné sur les axes locaux du corps, même si les formes asymétriques auraient produit une autre rotation des axes principaux. Un `centerOfMass` explicite est conservé. Les propriétés de masse concernent les corps dynamiques.

Une paire de formes est résolue si `(groupA & maskB) && (groupB & maskA)`. Le filtrage des requêtes est indépendant. Les identifiants de corps sont propres à chaque monde.

### Corps composés et roues convexes

```js
const chassis = world.addCompound([0, 2, 0], [
  { type: 'box', half: [1.2, .15, .4] },
  { type: 'sphere', radius: .3, pose: [1, -.2, .7, 0, 0, 0, 1] },
  { type: 'convex', vertices: wheelPointsXYZ,
    pose: [1, -.2, -.7, 0, 0, 0, 1], mask: OBSTACLES | VEHICLES }
], {
  mass: vehicleMass,
  inertia: vehicleInertia,
  centerOfMass: vehicleCOM,
  group: VEHICLES,
  ccd: true,
  solverIterations: [8, 2]
});
```

Les valeurs de cet exemple illustrent le schéma de l'API ; l'hôte choisit ses dimensions et groupes. Chaque forme peut surcharger `group`, `mask`, `queryGroup`, `friction` et `restitution`. Son `pose` est local au corps et vaut l'identité par défaut. L'ordre du tableau définit l'index de forme.

`type:'convex'` cuit l'enveloppe convexe native d'au moins quatre points XYZ. Les points sont copiés pendant la création ; aucun tableau de triangles n'est nécessaire. Pour une roue à 16 côtés et axe Z, l'hôte peut fournir deux cercles de 16 points aux abscisses Z `-width/2` et `+width/2`. Cela respecte la largeur réelle, contrairement à une sphère de même rayon. Une enveloppe convexe ne représente pas les creux d'une forme concave ; les limites de cuisson du SDK s'appliquent. L'absence de maillage natif après cuisson déclenche une erreur explicite.

```js
world.setShapePose(chassis, wheelIndex, [x, y, z, qx, qy, qz, qw]);
```

Cette méthode déplace uniquement la forme locale, pour représenter le débattement ou la direction. Elle ne modifie ni la pose ni les vitesses du corps et ne recalcule pas sa masse ou son inertie. La force de suspension reste à fournir par l'hôte. Un collider de roue peut exclure le groupe sol pour que le même appui ne soit pas résolu à la fois par le pneu à raycast et par un contact rigide ; les contacts avec les autres groupes restent natifs. Le châssis peut conserver les collisions avec le sol.

### Sol exact en triangles

```js
const ground = world.addTriangleMesh(verticesXYZ, indices, {
  pos: [0, 0, 0],
  quaternion: [0, 0, 0, 1],
  group: GROUND,
  queryGroup: GROUND,
  friction: .6
});
```

Le maillage triangulé est **statique uniquement**. Les positions sont des triples XYZ locaux, les indices des triples d'entiers ; les tableaux sources restent inchangés. L'orientation des triangles doit correspondre à la face sur laquelle les requêtes sont attendues. L'adaptateur force la conservation de la table de remappage du cooking, puis en copie les valeurs.

**`raycast.faceIndex` est l'index du triangle dans les indices d'entrée**, même lorsque PhysX réordonne les triangles ou en retire un dégénéré. L'hôte peut donc lire directement un tableau de matériaux ou d'adhérence associé aux faces sources. Les maillages n'utilisent ni dalle horizontale de remplacement ni hauteur approximative.

`world.remove(id)` retire tout corps créé par ces méthodes, avec ses formes et leur géométrie. Les références natives de maillage sont libérées avec leur dernière forme.

## Efforts, vitesses et poses

| Méthode | Repère et effet |
| --- | --- |
| `force(id, vectorN)` | Force en repère monde, appliquée au centre de masse |
| `force(id, vectorN, pointWorld)` | Force au point monde, avec couple natif associé |
| `torque(id, vectorNm)` | Couple en repère monde |
| `impulse(id, vectorNs)` | Impulsion native au centre de masse, API existante |
| `readPose(id, out?)` | Pose monde `[x,y,z,qx,qy,qz,qw]` du repère du corps |
| `readVelocity(id, out?)` | Vitesse linéaire monde du centre de masse |
| `readAngularVelocity(id, out?)` | Vitesse angulaire monde, rad/s |
| `setVelocity(id, vector)` | Définit explicitement la vitesse linéaire d'un corps dynamique |
| `setAngularVelocity(id, vector)` | Définit explicitement sa vitesse angulaire |
| `setPose(id, pose7)` | Placement explicite sans remise à zéro des vitesses |
| `setKinematicTarget(id, pose7)` | Cible des corps cinématiques, API existante |

`setPose` sert au spawn ou à un replacement demandé par les règles de l'hôte. Le fonctionnement normal d'un véhicule dynamique lit la pose produite par PhysX et ne la réécrit pas à partir d'un intégrateur parallèle. Les lecteurs renvoient le tableau `out` fourni, ou en créent un s'il est absent. Ils renvoient `null` pour un identifiant absent ; les vitesses des corps statiques renvoient `null`. Forces, impulsions et écritures de vitesse n'agissent que sur les corps dynamiques.

## Raycasts de suspension

```js
const hit = world.raycast(origin, direction, length, {
  mask: GROUND,
  staticOnly: true
}, reusableHit);
```

La direction non nulle est normalisée. La distance doit être positive. `staticOnly:true` est la valeur par défaut : un châssis dynamique n'intercepte pas ses propres rayons de sol. `staticOnly:false` inclut aussi les acteurs dynamiques et cinématiques. `mask:0` ne touche rien ; sinon le masque doit partager au moins un bit avec `queryGroup`. Il n'y a pas de callback public d'exclusion d'un acteur précis : utiliser les groupes et `staticOnly` pour les suspensions.

Le résultat contient `hit`, `distance`, `fraction`, `x,y,z`, `nx,ny,nz`, `body` et `faceIndex`. Sans impact, `distance` vaut `Infinity`, `fraction` vaut `1`, `body` vaut `0` et `faceIndex` vaut `-1`. Un impact sur les anciens colliders de `setStatics` renvoie également `body:0` car cette API ne crée pas d'identifiants publics. La requête retient l'impact le plus proche parmi tous les résultats natifs ; elle n'est pas limitée aux dix premiers.

## Contacts natifs

Avec l'option `contacts:true`, le monde expose un état stable :

```js
world.contacts = {
  enabled: true, count, dropped, error,
  points: [{a,b,x,y,z,nx,ny,nz,ix,iy,iz,separation}, ...]
};
```

Seuls les `count` premiers points sont valides. **La normale pointe de `b` vers `a`. Le vecteur impulsion agit sur `a` ; son opposé agit sur `b`.** Les positions et normales sont en repère monde, les impulsions en N·s. Les identifiants `a`/`b` correspondent aux acteurs ; `0` identifie un ancien statique de `setStatics`. Les points proviennent de `PxContactPair.extractContacts`, notamment pour les impacts CCD.

L'état et ses objets sont réutilisés. `count`, `dropped` et `error` sont remis à zéro au début d'un appel `step` qui simule réellement ; les points s'accumulent si cet appel exécute plusieurs sous-pas. Un appel sans pas exécuté conserve le dernier état. `dropped` signale le nombre de points natifs omis quand la capacité est épuisée. Une erreur de lecture dans le callback est mémorisée dans `error` et remontée après `fetchResults` ; elle n'est pas remplacée par un faux résultat. Les contacts ne donnent pas un événement de fin de contact, ni un identifiant de forme ou une vitesse pré-impact. Un hôte peut associer les impulsions aux dégâts sans appliquer une seconde réponse de collision JavaScript.

## Ownership et qualification

Les temporaires de cooking sont détruits après leur utilisation. Les formes gardent les références de maillage dont elles ont besoin ; l'adaptateur relâche ses références de création. Les poses, vecteurs et points retournés par les getters natifs ou le callback sont des vues empruntées : ils sont lus immédiatement sans `destroy`. Les valeurs exposées à l'hôte sont des copies scalaires. Les vecteurs de force, les paramètres de raycast et le conteneur des résultats sont réutilisés ; ce dernier conserve sa capacité après croissance. Les poses locales temporaires de `setShapePose` sont détruites à chaque appel.

`world.dispose()` retire les corps et statiques, puis libère la scène, les buffers de contacts, le callback et les temporaires. `FPhysX.dispose()` exige que tous les mondes soient d'abord libérés.

Vérification ciblée reproductible :

```sh
node --test tests/ferro/physx-vehicles.test.mjs tests/ferro/physx.test.mjs
```

Les tests chargent le WASM embarqué dans un contexte navigateur minimal Node, sans solver simulé ni accès réseau. Ils vérifient notamment masse/inertie/centre de masse, force excentrée, triangle incliné, remappage de faces, filtre sol, plus de dix impacts de requête, formes locales, largeur réelle d'une roue convexe, impulsion et élévation roue/roue, convention de contacts, CCD à 600 m/s contre un mur de 2 cm, réutilisation des sorties et bornes des caches de wrappers natifs. Ce contrôle ne constitue pas une qualification de la conduite d'un hôte ni une mesure de performance sur Mac.
