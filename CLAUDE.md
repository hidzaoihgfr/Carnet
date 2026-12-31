# Carnet

App Windows de Fnoka : un carnet de souvenirs qui a l'air d'un livre imprimé au XIXᵉ siècle. Tauri 2 (Rust), React, TypeScript. Le code, les textes et les envois sont en français simple.

## Ce que Fnoka a décidé
- Tout est imprimé en noir sur papier jauni et déchiré. Seules les images ajoutées par Fnoka sont en couleur, toujours.
- Aucun texte qui explique quoi faire, rien qui fasse « traitement de texte » ou « généré ». La finition compte.
- Aucune page ne se ferme, ne se verrouille ni ne s'efface : on doit toujours pouvoir y retourner.
- Tout reste sur le PC. Téléphone et « il y a un an, tu écrivais… » : plus tard.

## Où est quoi
- `src/livre/` : les pages (Livre = le chef, Mur = le tableau, Ouvert, Neuf, Histoire, Table, Titre, Note). `src/encre/` : gravures, encre qui revient, page qui se tourne. `src/place.ts` : où se pose une nouvelle page.
- `src/fond.ts` : tout ce que le livre demande à Windows. `src/fond-essai.ts` le remplace dans un simple navigateur.
- `src/note/` : la petite feuille du raccourci, une fenêtre à part.
- `src-tauri/fond/` : le carnet sur le disque, les copies, la reprise, l'annonce des éditions. Sans Windows, donc essayable partout.
- `src-tauri/src/` : fenêtres, icône près de l'heure, raccourci, mises à jour.

## Règles de l'imprimeur
- `rem` = la page : deux pages de 78 × 82 rem, quelle que soit la fenêtre.
- Une écriture sur le disque est entière ou n'a pas lieu (`depot::ecrire`). Ne jamais écrire `carnet.json` autrement.
- Une page inconnue, un champ inconnu : gardés tels quels.

## Essayer
- `npm run build && npm run preview`, puis `npm run essai` (ou `node essais/livre.mjs "une note"`).
- `cargo test -p fond --manifest-path src-tauri/Cargo.toml`.
- Depuis Linux, l'app se vérifie sans se construire : `cargo check --target x86_64-pc-windows-msvc`.
- `essais/windows/pilote.mjs` conduit la vraie app sur un vrai Windows, à chaque envoi sur `main` (`.github/workflows/essais.yml`). Il laisse des photos. En trois parties, sur trois machines : `ecrire`, `garder`, `editions`.

## Mettre en ligne
1. Changer `version` dans `src-tauri/Cargo.toml` (et `Cargo.lock`), ajouter l'édition dans `NOUVEAUTES.md`.
2. Envoyer sur `main` un message qui commence par « Publier ». Si tous les essais passent, la page des éditions reçoit `Carnet.exe` et `version.json`, et les carnets installés se mettent à jour quand leur livre est fermé. La tâche `suivre` le vérifie ensuite avec un vieux carnet installé.
