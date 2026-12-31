//! Tout ressortir en simples fichiers, qu'on lira encore dans cinquante ans ; et tout reprendre, sans jamais rien écraser.
use crate::depot::{ecrire, id, image_de, lire, texte, Depot, Page};
use crate::texte::{date, jour, nom_de_fichier};
use anyhow::{bail, Context, Result};
use chrono::NaiveDate;
use serde_json::{json, Value};
use sha2::{Digest, Sha256};
use std::collections::{BTreeSet, HashMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};

const ENTIER: &str = "Le carnet entier";

/// Un nom encore libre dans ce dossier : « La plage », « La plage (2) »…
fn libre(pris: &mut HashSet<String>, nom: &str) -> String {
    let mut n = 1;
    loop {
        let s = if n == 1 { nom.to_string() } else { format!("{nom} ({n})") };
        if pris.insert(s.to_lowercase()) {
            return s;
        }
        n += 1;
    }
}

fn premiers_mots(t: &str) -> String {
    let l = t.trim().lines().next().unwrap_or("").trim();
    if l.chars().count() <= 48 {
        return l.into();
    }
    let mut s = String::new();
    for m in l.split_whitespace() {
        if s.chars().count() + m.chars().count() > 46 {
            break;
        }
        if !s.is_empty() {
            s.push(' ');
        }
        s.push_str(m);
    }
    s + "…"
}

fn quand(p: &Page) -> String {
    match texte(p, "d") {
        "" => date(texte(p, "quand")).map(jour).unwrap_or_default(),
        d => d.into(),
    }
}

/// Une page, telle qu'on la lirait à voix haute.
fn en_mots(p: &Page) -> String {
    let mut b: Vec<String> = vec![];
    let t = texte(p, "t");
    if !t.is_empty() {
        b.push(t.into());
    }
    if texte(p, "k") == "citation" {
        b.push(p.get("b").and_then(Value::as_str).unwrap_or("").trim_end().into());
        let signe = [texte(p, "auteur"), texte(p, "source")].into_iter().filter(|s| !s.is_empty()).collect::<Vec<_>>().join(", ");
        if !signe.is_empty() {
            b.push(signe);
        }
    }
    let q = quand(p);
    if !q.is_empty() {
        b.push(q);
    }
    let s = texte(p, "s");
    if !s.is_empty() {
        b.push(format!("Ça sentait {}.", s.trim_end_matches(['.', ' '])));
    }
    if texte(p, "k") != "citation" && !texte(p, "b").is_empty() {
        b.push(p["b"].as_str().unwrap_or("").trim_end().into());
    }
    let chapitres = p.get("chap").and_then(Value::as_array).cloned().unwrap_or_default();
    for (i, c) in chapitres.iter().enumerate() {
        let (t, x) = (c["t"].as_str().unwrap_or("").trim(), c["b"].as_str().unwrap_or("").trim_end());
        if chapitres.len() > 1 {
            b.push(if t.is_empty() { format!("Chapitre {}", i + 1) } else { format!("Chapitre {}. {t}", i + 1) });
        }
        if !x.is_empty() {
            b.push(x.into());
        }
    }
    for a in p.get("plus").and_then(Value::as_array).into_iter().flatten() {
        b.push(format!("— {}", a["t"].as_str().unwrap_or("").trim()));
    }
    b.join("\n\n")
}

/// Un simple fichier texte, que le Bloc-notes ouvre partout.
fn poser(chemin: &Path, t: &str) -> Result<()> {
    fs::write(chemin, format!("\u{feff}{}\r\n", t.replace('\r', "").replace('\n', "\r\n"))).with_context(|| format!("{} n'a pas pu être écrit", chemin.display()))
}

/// Tout le carnet, dans un dossier neuf. Rend ce dossier.
pub fn copier(d: &Depot, vers: &Path, aujourdhui: NaiveDate) -> Result<PathBuf> {
    let nom = format!("Carnet, {}", jour(aujourdhui));
    let dossier = (1..).map(|n| vers.join(if n == 1 { nom.clone() } else { format!("{nom} ({n})") })).find(|p| !p.exists()).unwrap();
    fs::create_dir_all(&dossier).context("ce dossier ne se laisse pas écrire")?;
    let images = d.dossier.join("images");
    let vivantes: Vec<&Page> = d.souvenirs.iter().filter(|p| texte(p, "arrache").is_empty()).collect();

    for (genre, sous) in [("moment", "Moments"), ("histoire", "Histoires")] {
        let (la, mut pris) = (dossier.join(sous), HashSet::new());
        for p in vivantes.iter().filter(|p| texte(p, "k") == genre) {
            fs::create_dir_all(&la)?;
            let histoire = p.get("chap").and_then(|c| c.pointer("/0/b")).and_then(Value::as_str).unwrap_or("");
            let titre = [texte(p, "t").to_string(), premiers_mots(texte(p, "b")), premiers_mots(histoire), texte(p, "s").to_string()].into_iter().find(|t| !t.is_empty()).unwrap_or_default();
            let nom = libre(&mut pris, &nom_de_fichier(&titre));
            poser(&la.join(format!("{nom}.txt")), &en_mots(p))?;
            if let Some(i) = p.get("photo").and_then(|f| f["id"].as_str()).and_then(|i| Depot::images_de(&images, i).into_iter().next()) {
                fs::copy(&i, la.join(format!("{nom}.{}", i.extension().unwrap_or_default().to_string_lossy()))).context("une image n'a pas pu être copiée")?;
            }
        }
    }
    for (genre, fichier) in [("citation", "Citations.txt"), ("idee", "Idées.txt"), ("note", "Notes.txt")] {
        let t: Vec<String> = vivantes.iter().filter(|p| texte(p, "k") == genre).map(|p| en_mots(p)).collect();
        if !t.is_empty() {
            poser(&dossier.join(fichier), &t.join("\n\n\n* * *\n\n\n"))?;
        }
    }

    // Et le carnet tel quel, pour le reprendre ici ou sur un autre PC.
    let entier = dossier.join(ENTIER);
    fs::create_dir_all(entier.join("images"))?;
    let mut tout = d.entete.clone();
    tout.insert("souvenirs".into(), Value::Array(d.souvenirs.iter().cloned().map(Value::Object).collect()));
    ecrire(&entier.join("carnet.json"), &serde_json::to_vec_pretty(&tout)?)?;
    let utiles: HashSet<&str> = d.souvenirs.iter().filter_map(|p| p.get("photo")?.get("id")?.as_str()).collect();
    for f in fs::read_dir(&images)?.flatten().map(|f| f.path()).filter(|f| image_de(f).is_some_and(|i| utiles.contains(i.as_str()))) {
        fs::copy(&f, entier.join("images").join(f.file_name().unwrap())).context("une image n'a pas pu être copiée")?;
    }
    Ok(dossier)
}

/// Le carnet d'une copie, où qu'on ait cliqué : dans la copie, dans son dossier « Le carnet entier », ou sur le fichier lui-même.
fn trouver(de: &Path) -> Option<PathBuf> {
    if de.is_file() {
        return Some(de.into());
    }
    [de.join("carnet.json"), de.join(ENTIER).join("carnet.json")].into_iter().find(|p| p.is_file()).or_else(|| {
        let mut c: Vec<PathBuf> = fs::read_dir(de).ok()?.flatten().flat_map(|f| [f.path().join("carnet.json"), f.path().join(ENTIER).join("carnet.json")]).filter(|p| p.is_file()).collect();
        c.sort_by_key(|p| fs::metadata(p).and_then(|m| m.modified()).ok());
        c.pop()
    })
}

/// Ce qui se lit dans une page, sans sa place sur le tableau.
fn contenu(p: &Page) -> Value {
    let mut c = p.clone();
    for k in ["p", "x", "y", "w", "z", "rot", "orn", "nf", "arrache"] {
        c.shift_remove(k);
    }
    json!(c.into_iter().collect::<std::collections::BTreeMap<_, _>>())
}

/// Reprend une copie. Rien n'est écrasé : une page inconnue s'ajoute ; une page qui a changé depuis revient à côté, telle qu'elle était. Rend le nombre de pages revenues.
pub fn reprendre(d: &mut Depot, de: &Path) -> Result<usize> {
    let fichier = trouver(de).context("aucun carnet dans ce dossier")?;
    let (entete, pages) = lire(&fichier)?;
    if fichier.canonicalize().ok() == d.dossier.join("carnet.json").canonicalize().ok() {
        bail!("c'est déjà ce carnet");
    }
    let vide = d.souvenirs.is_empty();
    if !vide {
        ecrire(&d.dossier.join("copies").join("avant-reprise.json"), &serde_json::to_vec(&d.tout())?)?;
    }
    let mut par_id: HashMap<String, usize> = d.souvenirs.iter().enumerate().map(|(i, p)| (id(p).to_string(), i)).collect();
    let (mut neuves, mut remises) = (vec![], 0);
    for mut p in pages {
        if !texte(&p, "arrache").is_empty() && !vide {
            continue;
        }
        if let Some(&i) = par_id.get(id(&p)) {
            // Arrachée depuis ? Elle revient.
            if d.souvenirs[i].shift_remove("arrache").is_some() {
                remises += 1;
            }
            if contenu(&p) == contenu(&d.souvenirs[i]) {
                continue;
            }
            let marque: String = Sha256::digest(contenu(&p).to_string()).iter().take(4).map(|b| format!("{b:02x}")).collect();
            let nom = format!("{}{marque}", id(&p));
            if par_id.contains_key(&nom) {
                continue;
            }
            p.insert("id".into(), json!(nom));
        }
        par_id.insert(id(&p).to_string(), usize::MAX);
        neuves.push(p);
    }

    // Les images d'abord : une page ne doit jamais arriver sans la sienne.
    let (ici, la) = (d.dossier.join("images"), fichier.parent().unwrap_or(Path::new(".")));
    let sources = [la.join("images"), la.join("..").join("images")];
    for i in neuves.iter().filter_map(|p| p.get("photo")?.get("id")?.as_str()) {
        for f in sources.iter().flat_map(|s| Depot::images_de(s, i)) {
            let vers = ici.join(f.file_name().unwrap());
            if !vers.exists() {
                ecrire(&vers, &fs::read(&f)?)?;
            }
        }
    }

    if vide {
        for k in ["cree", "a", "noms"] {
            if let Some(v) = entete.get(k) {
                d.entete.insert(k.into(), v.clone());
            }
        }
    } else if neuves.len() <= 3 {
        // Quelques pages se glissent là où il reste de la place.
        for p in &mut neuves {
            for k in ["p", "x", "y", "w", "z"] {
                p.shift_remove(k);
            }
        }
    } else {
        // Un carnet entier vient à la suite, double page par double page, avec ses noms.
        let double = |p: &Page| p.get("p").and_then(Value::as_i64).map(|p| p >> 1);
        let suite = d.souvenirs.iter().filter_map(double).max().map_or(0, |n| n + 1);
        let doubles: BTreeSet<i64> = neuves.iter().filter_map(double).collect();
        let range: HashMap<i64, i64> = doubles.into_iter().zip(suite..).collect();
        let mut noms = d.entete.get("noms").and_then(Value::as_object).cloned().unwrap_or_default();
        for (de, vers) in &range {
            if let Some(n) = entete.get("noms").and_then(|n| n.get(de.to_string())) {
                noms.insert(vers.to_string(), n.clone());
            }
        }
        if !noms.is_empty() {
            d.entete.insert("noms".into(), Value::Object(noms));
        }
        for p in &mut neuves {
            if let (Some(n), Some(q)) = (double(p), p.get("p").and_then(Value::as_i64)) {
                p.insert("p".into(), json!(range[&n] * 2 + (q & 1)));
            }
        }
    }
    let n = neuves.len() + remises;
    d.poser(neuves)?;
    Ok(n)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn page(v: Value) -> Page {
        v.as_object().unwrap().clone()
    }
    fn carnet(d: &Path) -> Depot {
        let mut d = Depot::ouvrir(d).unwrap();
        d.changer_entete(page(json!({ "a": "Camille", "noms": { "0": "L'été", "2": "L'hiver" } }))).unwrap();
        for (s, b) in [("grand", &b"grand"[..]), ("petit", b"petit"), ("original", b"\xff\xd8\xff photo")] {
            d.garder_image("photo01", s, b).unwrap();
        }
        d.poser(vec![
            page(json!({ "id": "lac", "k": "moment", "t": "Le lac : dernier soir ?", "b": "On avait dit cinq minutes.\nOn est restés.", "s": "le bois mouillé.", "d": "fin août", "quand": "2026-08-30T18:00:00Z", "p": 0, "x": 8, "y": 8, "w": 20, "photo": { "id": "photo01", "r": 1.2 }, "plus": [{ "t": "et la radio" }] })),
            page(json!({ "id": "lac2", "k": "moment", "t": "Le lac  dernier soir", "b": "", "quand": "2026-07-01T12:00:00Z", "p": 1, "x": 8, "y": 8, "w": 20 })),
            page(json!({ "id": "cit", "k": "citation", "t": "", "b": "Ô temps !\n    suspends ton vol", "auteur": "Lamartine", "source": "Le Lac", "quand": "2026-07-01T12:00:00Z", "p": 4, "x": 8, "y": 8, "w": 20 })),
            page(json!({ "id": "his", "k": "histoire", "t": "La clef", "b": "", "chap": [{ "t": "", "b": "La clef était là." }, { "t": "Le retour", "b": "Fin." }], "quand": "2026-07-01T12:00:00Z", "p": 5, "x": 6, "y": 8, "w": 60 })),
            page(json!({ "id": "vieux", "k": "note", "t": "", "b": "jetée", "arrache": "2026-12-30T12:00:00Z", "p": 0 })),
            page(json!({ "id": "not", "k": "note", "t": "", "b": "le pain", "quand": "2026-07-01T12:00:00Z", "p": 0, "x": 8, "y": 60, "w": 20 })),
        ])
        .unwrap();
        d
    }
    fn lis(p: PathBuf) -> String {
        let t = fs::read_to_string(&p).unwrap_or_else(|e| panic!("{} : {e}", p.display()));
        assert!(t.starts_with('\u{feff}') && !t.replace("\r\n", "").contains('\n'));
        t.trim_start_matches('\u{feff}').replace("\r\n", "\n")
    }

    #[test]
    fn tout_ressort_en_simples_fichiers() {
        let (t, v) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let d = carnet(t.path());
        let j = NaiveDate::from_ymd_opt(2026, 12, 31).unwrap();
        let c = copier(&d, v.path(), j).unwrap();
        assert_eq!(c.file_name().unwrap(), "Carnet, 31 décembre 2026");
        assert_eq!(lis(c.join("Moments/Le lac dernier soir.txt")), "Le lac : dernier soir ?\n\nfin août\n\nÇa sentait le bois mouillé.\n\nOn avait dit cinq minutes.\nOn est restés.\n\n— et la radio\n");
        assert_eq!(fs::read(c.join("Moments/Le lac dernier soir.jpg")).unwrap(), b"\xff\xd8\xff photo");
        assert_eq!(lis(c.join("Moments/Le lac dernier soir (2).txt")), "Le lac  dernier soir\n\n1er juillet 2026\n");
        assert_eq!(lis(c.join("Citations.txt")), "Ô temps !\n    suspends ton vol\n\nLamartine, Le Lac\n\n1er juillet 2026\n");
        assert_eq!(lis(c.join("Histoires/La clef.txt")), "La clef\n\n1er juillet 2026\n\nChapitre 1\n\nLa clef était là.\n\nChapitre 2. Le retour\n\nFin.\n");
        assert_eq!(lis(c.join("Notes.txt")), "1er juillet 2026\n\nle pain\n");
        assert!(!c.join("Idées.txt").exists());
        assert_eq!(copier(&d, v.path(), j).unwrap().file_name().unwrap(), "Carnet, 31 décembre 2026 (2)");
    }

    #[test]
    fn un_autre_pc_reprend_tout() {
        let (t, v, n) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let d = carnet(t.path());
        let c = copier(&d, v.path(), NaiveDate::from_ymd_opt(2026, 12, 31).unwrap()).unwrap();
        // Le dossier de la copie, celui d'au-dessus, celui d'en dessous, ou le fichier : tout marche.
        for de in [c.clone(), v.path().into(), c.join(ENTIER), c.join(ENTIER).join("carnet.json")] {
            let ici = n.path().join(format!("{}", fs::read_dir(n.path()).unwrap().count()));
            let mut e = Depot::ouvrir(&ici).unwrap();
            assert_eq!(reprendre(&mut e, &de).unwrap(), 6);
            assert_eq!((e.entete["a"].as_str(), &e.souvenirs), (Some("Camille"), &d.souvenirs));
            assert_eq!(e.entete["cree"], d.entete["cree"]);
            assert_eq!(Depot::images_de(&ici.join("images"), "photo01").len(), 3);
            assert_eq!(reprendre(&mut e, &de).unwrap(), 0, "deux fois la même copie ne double rien");
        }
        let mut e = Depot::ouvrir(&n.path().join("rien")).unwrap();
        assert!(reprendre(&mut e, &t.path().join("images")).is_err());
        assert!(reprendre(&mut Depot::ouvrir(t.path()).unwrap(), t.path()).is_err(), "lui-même");
    }

    #[test]
    fn reprendre_n_ecrase_rien() {
        let (t, v) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let mut d = carnet(t.path());
        let c = copier(&d, v.path(), NaiveDate::from_ymd_opt(2026, 12, 31).unwrap()).unwrap();
        let mut lac = d.souvenirs[0].clone();
        lac["b"] = json!("Changé depuis.");
        let mut his = d.souvenirs[3].clone();
        his["x"] = json!(12);
        let mut not = d.souvenirs[5].clone();
        not.insert("arrache".into(), json!("2026-12-31T12:00:00Z"));
        d.poser(vec![lac, his, not, page(json!({ "id": "neuf", "k": "note", "b": "après la copie" }))]).unwrap();
        assert_eq!(reprendre(&mut d, &c).unwrap(), 2, "l'ancien lac revient à côté, la note arrachée est remise");
        assert_eq!(d.souvenirs.len(), 8);
        assert_eq!(texte(&d.souvenirs[0], "b"), "Changé depuis.");
        assert_eq!(d.souvenirs[3]["x"], 12, "ce qui a bougé reste où on l'a mis");
        assert_eq!(texte(&d.souvenirs[5], "arrache"), "");
        assert!(!texte(&d.souvenirs[4], "arrache").is_empty());
        let retrouve = &d.souvenirs[7];
        assert!(id(retrouve).starts_with("lac") && id(retrouve) != "lac" && texte(retrouve, "b").starts_with("On avait dit") && retrouve.get("p").is_none());
        assert_eq!(reprendre(&mut d, &c).unwrap(), 0);
        assert!(t.path().join("copies/avant-reprise.json").exists());
    }

    #[test]
    fn deux_carnets_se_suivent() {
        let (t, v, u) = (tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap(), tempfile::tempdir().unwrap());
        let c = copier(&carnet(t.path()), v.path(), NaiveDate::from_ymd_opt(2026, 12, 31).unwrap()).unwrap();
        let mut e = Depot::ouvrir(u.path()).unwrap();
        e.poser(vec![page(json!({ "id": "ici", "k": "note", "b": "à moi", "p": 3 }))]).unwrap();
        e.changer_entete(page(json!({ "a": "Nour", "noms": { "1": "Ici" } }))).unwrap();
        assert_eq!(reprendre(&mut e, &c).unwrap(), 5);
        let p: Vec<_> = e.souvenirs.iter().map(|p| (id(p), p["p"].as_i64().unwrap())).collect();
        assert_eq!(p, [("ici", 3), ("lac", 4), ("lac2", 5), ("cit", 6), ("his", 7), ("not", 4)]);
        assert_eq!((&e.entete["a"], &e.entete["noms"]), (&json!("Nour"), &json!({ "1": "Ici", "2": "L'été", "3": "L'hiver" })));
    }
}
