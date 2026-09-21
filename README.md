# Daydayup

DayDayUp est une boîte à outils d'apprentissage qui centralise les frises historiques et les ressources de révision.

## Contenu

La page d'accueil est [index.html](index.html). Elle donne accès aux frises suivantes et aux outils de révision :

- [La Préhistoire](src/hist/Frise_Prehistoire_Complete_Wiki.html) : frise chronologique enrichie de la Préhistoire.
- [Le Moyen Âge](src/hist/Frise_Moyen_Age_Interactive_Wiki.html) : frise chronologique interactive du Moyen Âge.
- [Les Temps modernes](src/hist/Frise_Temps_Modernes_Interactive_Wiki.html) : frise chronologique interactive des Temps modernes.
- [Les souverains de France](src/hist/Tous%20les%20Souverains%20de%20France.html) : chronologie exhaustive et synchronisée de la France et des Plantagenêt.
- [Le carnet des erreurs](src/revi/error_notes.html) : révision des erreurs par catégorie, avec synchronisation Supabase.
- [La révon du jour](src/revi/today_review.html) : cartes dues, filtrables par type de contenu.
- [La liste des éléments à revoir](src/revi/list_review.html) : recherche, filtres et détails des cartes dues.
- [L'importeur de vocabulaire français](src/revi/upload_vocab_fr.html) : import de fichiers texte vers `vocab_fr`.
- [Le dictionnaire français](src/revi/dictionary.html?lang=fr) : recherche, prononciation, définition chinoise et ajout à `vocab_fr`.
- [Le dictionnaire anglais](src/revi/dictionary.html?lang=en) : recherche, prononciation, définition chinoise et ajout à `vocab_en`.

## Structure

```text
.
├── index.html
├── src/
│   ├── hist/
│   └── revi/
│   ├── error_notes.html
│   ├── list_review.html
│   ├── today_review.html
│   └── upload_vocab_fr.html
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

### Configuration Supabase

Pour utiliser les pages de révision, exécutez aussi `src/sql/upgrade_auth_per_user_reviews_20260920.sql`
dans l'éditeur SQL Supabase, puis activez l'inscription par e-mail dans Authentication > Providers.
Les erreurs, le vocabulaire et les leçons deviennent privés à chaque compte. Le catalogue des
conjugaisons reste partagé pour la recherche ; la progression est stockée séparément pour chaque utilisateur.
Les anciennes lignes sans `user_id` devront être associées manuellement à un compte si elles doivent être conservées.

Le carnet utilise la table publique `mistakes` du projet `nhvgefuwsafsqcnojkoh`. Dans
`erno/error_notes.html`, remplacez `VOTRE_ANON_KEY_SUPABASE` par l'anon key publique
du projet (Project Settings > API). N'exposez jamais une clé `service_role` dans ce
fichier statique.

Les champs d'énoncé et de réponse utilisent Quill : le texte mis en forme, les listes,
liens, images et emojis sont enregistrés en HTML dans les colonnes `question` et
`answer` existantes. Aucun changement de schéma n'est nécessaire. Les étiquettes sont
séparées par des espaces, par exemple `contrôle conjugaison passé`.

La page [Leçons et exercices](src/revi/lessons.html) utilise la table publique
`lessons`. Les matières disponibles sont Français (orthographe, grammaire,
vocabulaire), Mathématiques (numération, calcul, géométrie), Anglais (grammaire),
Histoire et Géographie. Exécutez `src/sql/upgrade_lessons_20260920.sql` dans
l'éditeur SQL Supabase pour créer la table et l'ajouter aux révisions du jour.

Créez ensuite la table dans l'éditeur SQL Supabase :

```sql
create table public.mistakes (
	id uuid primary key default gen_random_uuid(),
	category text not null,
	sub_category text not null,
	question text not null,
	answer text not null,
	notes text,
	created_at timestamptz not null default now()
);

alter table public.mistakes enable row level security;
create policy "Lecture publique des erreurs"
	on public.mistakes for select using (true);
create policy "Ajout public des erreurs"
	on public.mistakes for insert with check (true);
create policy "Suppression publique des erreurs"
	on public.mistakes for delete using (true);
```

Après avoir renseigné la clé et créé la table, déployez depuis la racine du projet
avec Vercel, puis ouvrez l'URL fournie par la commande :

```bash
npx vercel --prod
```

Version actuellement publiée : [daydayup-indol.vercel.app](https://daydayup-indol.vercel.app/).

## Version

La première version publiée est marquée par le tag Git [`0.0.1`](https://github.com/lc1005/daydayup/releases/tag/0.0.1).