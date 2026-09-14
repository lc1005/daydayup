# Daydayup

Collection de frises chronologiques interactives consacrées à l'histoire, avec une page d'accueil qui centralise les différentes ressources.

## Contenu

La page d'accueil est [index.html](index.html). Elle donne accès aux frises suivantes :

- [La Préhistoire](hist/Frise_Prehistoire_Complete_Wiki.html) : frise chronologique enrichie de la Préhistoire.
- [Le Moyen Âge](hist/Frise_Moyen_Age_Interactive_Wiki.html) : frise chronologique interactive du Moyen Âge.
- [Les Temps modernes](hist/Frise_Temps_Modernes_Interactive_Wiki.html) : frise chronologique interactive des Temps modernes.
- [Les souverains de France](hist/Tous%20les%20Souverains%20de%20France.html) : chronologie exhaustive et synchronisée de la France et des Plantagenêt.

## Structure

```text
.
├── index.html
├── README.md
└── hist/
	├── Frise_Moyen_Age_Interactive_Wiki.html
	├── Frise_Prehistoire_Complete_Wiki.html
	├── Frise_Temps_Modernes_Interactive_Wiki.html
	└── Tous les Souverains de France.html
```

## Utilisation locale

Le projet ne nécessite ni compilation ni dépendance. Pour éviter les restrictions de chargement de fichiers locaux, démarrez un serveur HTTP depuis la racine du dépôt :

```bash
python3 -m http.server 8000
```

Puis ouvrez <http://localhost:8000> dans votre navigateur.

## Déploiement

Le projet est un site statique compatible avec Vercel. `index.html`, placé à la racine, est automatiquement utilisé comme page d'accueil.

Déploiement avec la CLI Vercel :

```bash
npx vercel --prod
```

Version actuellement publiée : [daydayup-indol.vercel.app](https://daydayup-indol.vercel.app/).

## Version

La première version publiée est marquée par le tag Git [`0.0.1`](https://github.com/lc1005/daydayup/releases/tag/0.0.1).