//! Le dossier du carnet. Une page n'est jamais écrite par-dessus une autre : le nouveau fichier est fini avant que l'ancien s'en aille.
use anyhow::{bail, Context, Result};
use chrono::{DateTime, Duration, Local, NaiveDate, Utc};
use serde_json::{json, Map, Value};
use std::collections::HashSet;
use std::fs::{self, File};
use std::io::{ErrorKind, Write};
use std::path::{Path, PathBuf};
use std::time::{Duration as Duree, Instant, SystemTime};

/// Une page du carnet, telle que le livre l'écrit. Ce qu'on ne connaît pas est gardé tel quel.
pub type Page = Map<String, Value>;

const CARNET: &str = "carnet.json";
const AVANT: &str = "carnet.avant.json";
const BROUILLONS: &str = "brouillons.json";
/// Une copie par jour où l'on a écrit.
const COPIES: usize = 30;
/// Une page arrachée peut être remise pendant ce temps-là.
pub const ARRACHEE: i64 = 30;

pub struct Depot {
    pub dossier: PathBuf,
    pub entete: Page,
    pub souvenirs: Vec<Page>,
    pub brouillons: Value,
    /// Le carnet n'a pas pu être relu : le nom de la copie qui a pris sa place.
    pub secours: Option<String>,
    avant: Option<Instant>,
}

pub fn id(p: &Page) -> &str {
    p.get("id").and_then(Value::as_str).unwrap_or("")
}
pub fn texte<'a>(p: &'a Page, champ: &str) -> &'a str {
    p.get(champ).and_then(Value::as_str).unwrap_or("").trim()
}

/// Un carnet lu : son en-tête, ses pages.
pub fn lire(chemin: &Path) -> Result<(Page, Vec<Page>)> {
    let Value::Object(mut tout) = serde_json::from_slice(&fs::read(chemin)?).with_context(|| format!("{} illisible", chemin.display()))? else { bail!("ce n'est pas un carnet") };
    let Some(Value::Array(pages)) = tout.shift_remove("souvenirs") else { bail!("ce n'est pas un carnet") };
    let pages = pages.into_iter().filter_map(|p| match p {
        Value::Object(p) if !id(&p).is_empty() => Some(p),
        _ => None,
    });
    Ok((tout, pages.collect()))
}

/// Un antivirus ou une sauvegarde peut tenir un fichier un instant : on insiste un peu avant de renoncer.
fn insiste<T>(mut f: impl FnMut() -> std::io::Result<T>) -> std::io::Result<T> {
    let mut n = 0;
    loop {
        match f() {
            Err(e) if n < 12 && !matches!(e.kind(), ErrorKind::NotFound | ErrorKind::StorageFull) => {
                n += 1;
                std::thread::sleep(Duree::from_millis(20 * n));
            }
            r => return r,
        }
    }
}

/// Écrit un fichier en entier, ou pas du tout.
pub fn ecrire(chemin: &Path, contenu: &[u8]) -> Result<()> {
    let tmp = chemin.with_extension("tmp");
    let r = insiste(|| {
        let mut f = File::create(&tmp)?;
        f.write_all(contenu)?;
        f.sync_all()
    })
    .and_then(|_| insiste(|| fs::rename(&tmp, chemin)));
    if r.is_err() {
        let _ = fs::remove_file(&tmp);
    }
    r.with_context(|| format!("{} n'a pas pu être écrit", chemin.display()))
}

/// « grand » et « petit » sont les tirages qu'on voit ; l'original est gardé avec son vrai genre.
fn genre(image: &[u8]) -> &'static str {
    let vers = |a: usize, b: &[u8]| image.get(a..a + b.len()) == Some(b);
    if vers(0, b"\xff\xd8\xff") {
        "jpg"
    } else if vers(0, b"\x89PNG") {
        "png"
    } else if vers(0, b"GIF8") {
        "gif"
    } else if vers(0, b"RIFF") && vers(8, b"WEBP") {
        "webp"
    } else if vers(4, b"ftypavif") {
        "avif"
    } else if vers(4, b"ftyp") {
        "heic"
    } else if vers(0, b"BM") {
        "bmp"
    } else if vers(0, b"II*\0") || vers(0, b"MM\0*") {
        "tif"
    } else if image.iter().take(400).any(|c| *c == b'<') {
        "svg"
    } else {
        "image"
    }
}

fn nom_sur(id: &str) -> bool {
    (6..=60).contains(&id.len()) && id.bytes().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit())
}

impl Depot {
    /// Ouvre le carnet d'un dossier, ou en commence un. S'il est abîmé, la dernière bonne copie prend sa place et l'abîmé est gardé à côté.
    pub fn ouvrir(dossier: &Path) -> Result<Depot> {
        fs::create_dir_all(dossier.join("images"))?;
        fs::create_dir_all(dossier.join("copies"))?;
        let neuf = json!({ "version": 1, "cree": Utc::now().to_rfc3339_opts(chrono::SecondsFormat::Millis, true) });
        let mut d = Depot { dossier: dossier.into(), entete: neuf.as_object().unwrap().clone(), souvenirs: vec![], brouillons: json!({}), secours: None, avant: None };
        let chemin = dossier.join(CARNET);
        // Présent mais impossible à lire pour l'instant : mieux vaut le dire que d'en commencer un autre.
        let la = match insiste(|| fs::read(&chemin)) {
            Ok(_) => true,
            Err(e) if e.kind() == ErrorKind::NotFound => false,
            Err(e) => return Err(e).context("le carnet est là, mais Windows ne le laisse pas s'ouvrir"),
        };
        let lu = if la { lire(&chemin).ok() } else { None };
        if let Some((entete, pages)) = lu {
            d.entete = entete;
            d.souvenirs = pages;
        } else {
            let copies = std::iter::once(dossier.join(AVANT)).chain(d.copies().into_iter().rev());
            let bonne = copies.filter_map(|c| lire(&c).ok().map(|l| (c, l))).next();
            if la {
                fs::rename(&chemin, dossier.join(format!("carnet illisible, {}.json", Local::now().format("%Y-%m-%d %Hh%M"))))?;
            }
            if la || bonne.is_some() {
                d.secours = Some(bonne.as_ref().and_then(|(c, _)| c.file_stem()).map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
            }
            if let Some((_, (entete, pages))) = bonne {
                d.entete = entete;
                d.souvenirs = pages;
                d.enregistrer()?;
            }
        }
        if let Some(b) = fs::read(dossier.join(BROUILLONS)).ok().and_then(|b| serde_json::from_slice::<Value>(&b).ok()).filter(Value::is_object) {
            d.brouillons = b;
        }
        Ok(d)
    }

    /// Le carnet entier, comme le livre le lit.
    pub fn tout(&self) -> Value {
        let mut t = self.entete.clone();
        t.insert("souvenirs".into(), Value::Array(self.souvenirs.iter().cloned().map(Value::Object).collect()));
        Value::Object(t)
    }

    /// Une page par ligne : lisible, et facile à réparer à la main.
    fn en_lignes(&self) -> Result<String> {
        let mut s = String::from("{\n");
        for (k, v) in &self.entete {
            s += &format!("{}: {},\n", serde_json::to_string(k)?, serde_json::to_string(v)?);
        }
        s += "\"souvenirs\": [\n";
        for (i, p) in self.souvenirs.iter().enumerate() {
            s += &serde_json::to_string(p)?;
            s += if i + 1 < self.souvenirs.len() { ",\n" } else { "\n" };
        }
        Ok(s + "]\n}\n")
    }

    /// Les copies d'un jour, de la plus ancienne à la plus récente.
    fn copies(&self) -> Vec<PathBuf> {
        let mut c: Vec<PathBuf> = fs::read_dir(self.dossier.join("copies")).into_iter().flatten().flatten().map(|f| f.path())
            .filter(|f| f.file_stem().and_then(|n| NaiveDate::parse_from_str(&n.to_string_lossy(), "%Y-%m-%d").ok()).is_some() && f.extension().is_some_and(|e| e == "json")).collect();
        c.sort();
        c
    }

    fn enregistrer(&mut self) -> Result<()> {
        let chemin = self.dossier.join(CARNET);
        if chemin.exists() {
            // Avant le premier mot du jour, le carnet d'hier est mis de côté.
            let copie = self.dossier.join("copies").join(format!("{}.json", Local::now().format("%Y-%m-%d")));
            if !copie.exists() {
                ecrire(&copie, &fs::read(&chemin)?)?;
                let c = self.copies();
                for vieille in &c[..c.len().saturating_sub(COPIES)] {
                    let _ = fs::remove_file(vieille);
                }
            }
            if self.avant.is_none_or(|a| a.elapsed() > Duree::from_secs(600)) {
                ecrire(&self.dossier.join(AVANT), &fs::read(&chemin)?)?;
                self.avant = Some(Instant::now());
            }
        }
        ecrire(&chemin, self.en_lignes()?.as_bytes())
    }

    /// Garde des pages, nouvelles ou changées.
    pub fn poser(&mut self, pages: Vec<Page>) -> Result<()> {
        for p in pages {
            if id(&p).is_empty() {
                continue;
            }
            match self.souvenirs.iter_mut().find(|q| id(q) == id(&p)) {
                Some(q) => *q = p,
                None => self.souvenirs.push(p),
            }
        }
        self.enregistrer()
    }

    /// À qui est le carnet, et les noms de ses pages.
    pub fn changer_entete(&mut self, champs: Page) -> Result<()> {
        for (k, v) in champs {
            if matches!(k.as_str(), "a" | "noms") {
                self.entete.insert(k, v);
            }
        }
        self.enregistrer()
    }

    /// Ce qui est commencé et pas encore gardé.
    pub fn changer_brouillons(&mut self, b: Value) -> Result<()> {
        self.brouillons = b;
        ecrire(&self.dossier.join(BROUILLONS), &serde_json::to_vec(&self.brouillons)?)
    }

    pub fn garder_image(&self, id: &str, sorte: &str, image: &[u8]) -> Result<()> {
        if !nom_sur(id) || image.is_empty() {
            bail!("image refusée");
        }
        let nom = match sorte {
            "grand" | "petit" => format!("{id}-{sorte}.webp"),
            "original" => format!("{id}.{}", genre(image)),
            _ => bail!("image refusée"),
        };
        ecrire(&self.dossier.join("images").join(nom), image)
    }

    /// L'image demandée par le livre, si c'en est bien une.
    pub fn tirage(dossier: &Path, nom: &str) -> Option<PathBuf> {
        let (id, taille) = nom.strip_suffix(".webp")?.rsplit_once('-')?;
        (nom_sur(id) && matches!(taille, "grand" | "petit")).then(|| dossier.join("images").join(nom))
    }

    /// Les fichiers d'une image : l'original d'abord.
    pub fn images_de(dossier: &Path, id: &str) -> Vec<PathBuf> {
        if !nom_sur(id) {
            return vec![];
        }
        let mut v: Vec<PathBuf> = fs::read_dir(dossier).into_iter().flatten().flatten().map(|f| f.path()).filter(|f| image_de(f).as_deref() == Some(id)).collect();
        v.sort_by_key(|f| f.file_stem().is_some_and(|n| n.to_string_lossy().contains('-')));
        v
    }

    /// Les pages arrachées depuis longtemps s'en vont, et les images dont plus rien ne parle : ni le carnet, ni un brouillon, ni une copie.
    pub fn ranger(&mut self) -> Result<()> {
        let limite = Utc::now() - Duration::days(ARRACHEE);
        let n = self.souvenirs.len();
        self.souvenirs.retain(|p| DateTime::parse_from_rfc3339(texte(p, "arrache")).map_or(true, |d| d > limite));
        if self.souvenirs.len() != n {
            self.enregistrer()?;
        }
        let photo = |v: &Value| v.pointer("/photo/id").and_then(Value::as_str).map(String::from);
        let mut utiles: HashSet<String> = self.souvenirs.iter().filter_map(|p| photo(&Value::Object(p.clone()))).collect();
        utiles.extend(self.brouillons.as_object().into_iter().flat_map(|b| b.values()).filter_map(photo));
        let copies = fs::read_dir(self.dossier.join("copies"))?.flatten().map(|f| f.path()).chain([self.dossier.join(AVANT)]);
        for c in copies.filter(|c| c.exists()) {
            // Une copie qu'on ne sait pas lire parle peut-être d'une image : dans le doute, on ne jette rien.
            let Ok((_, pages)) = lire(&c) else { return Ok(()) };
            utiles.extend(pages.into_iter().filter_map(|p| photo(&Value::Object(p))));
        }
        for f in fs::read_dir(self.dossier.join("images"))?.flatten() {
            let vieille = f.metadata().and_then(|m| m.modified()).is_ok_and(|m| SystemTime::now().duration_since(m).is_ok_and(|a| a > Duree::from_secs(86400)));
            if vieille && image_de(&f.path()).is_some_and(|i| !utiles.contains(&i)) {
                let _ = fs::remove_file(f.path());
            }
        }
        Ok(())
    }
}

/// De quelle image est ce fichier ? Rien d'autre que ce que le carnet y a mis ne compte.
pub fn image_de(f: &Path) -> Option<String> {
    let nom = f.file_stem()?.to_str()?;
    let id = nom.strip_suffix("-grand").or_else(|| nom.strip_suffix("-petit")).unwrap_or(nom);
    nom_sur(id).then(|| id.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs::FileTimes;

    pub fn page(v: Value) -> Page {
        v.as_object().unwrap().clone()
    }
    fn vieillir(f: &Path) {
        File::options().write(true).open(f).unwrap().set_times(FileTimes::new().set_modified(SystemTime::now() - Duree::from_secs(3 * 86400))).unwrap();
    }

    #[test]
    fn garde_et_relit() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        assert!(d.souvenirs.is_empty() && d.secours.is_none() && d.entete["cree"].is_string());
        assert!(!t.path().join(CARNET).exists(), "un carnet jamais commencé n'écrit rien");
        d.poser(vec![page(json!({ "id": "a", "t": "Un « titre »\n", "p": 1, "futur": [1, 2] })), page(json!({ "id": "b", "t": "Deux" })), page(json!({ "t": "sans nom" }))]).unwrap();
        d.poser(vec![page(json!({ "id": "a", "t": "Changé", "futur": [1, 2] }))]).unwrap();
        d.changer_entete(page(json!({ "a": "Camille", "noms": { "0": "L'été" }, "version": 99 }))).unwrap();
        d.changer_brouillons(json!({ "neuf": { "t": "commencé" } })).unwrap();
        let e = Depot::ouvrir(t.path()).unwrap();
        assert_eq!(e.souvenirs.len(), 2);
        assert_eq!((texte(&e.souvenirs[0], "t"), &e.souvenirs[0]["futur"], e.souvenirs[0].get("p")), ("Changé", &json!([1, 2]), None));
        assert_eq!((&e.entete["a"], &e.entete["version"], &e.entete["noms"]["0"]), (&json!("Camille"), &json!(1), &json!("L'été")));
        assert_eq!(e.brouillons["neuf"]["t"], "commencé");
        assert_eq!(e.tout()["souvenirs"][1]["id"], "b");
        let lignes = fs::read_to_string(t.path().join(CARNET)).unwrap();
        assert_eq!(lignes.lines().filter(|l| l.starts_with("{\"id\"")).count(), 2, "une page par ligne");
        assert!(fs::read_dir(t.path()).unwrap().flatten().all(|f| f.path().extension().is_some_and(|e| e != "tmp") || f.path().is_dir()));
    }

    #[test]
    fn un_carnet_abime_ne_se_perd_pas() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        d.poser(vec![page(json!({ "id": "a", "t": "Un" }))]).unwrap();
        d.poser(vec![page(json!({ "id": "b", "t": "Deux" }))]).unwrap();
        fs::write(t.path().join(CARNET), b"{\"version\": 1, \"souv").unwrap();
        let mut e = Depot::ouvrir(t.path()).unwrap();
        assert_eq!((e.souvenirs.len(), e.secours.as_deref()), (1, Some("carnet.avant")));
        assert_eq!(fs::read_dir(t.path()).unwrap().flatten().filter(|f| f.file_name().to_string_lossy().starts_with("carnet illisible")).count(), 1);
        // Réparé, il se rouvre sans rien dire.
        e.poser(vec![page(json!({ "id": "c" }))]).unwrap();
        let f = Depot::ouvrir(t.path()).unwrap();
        assert_eq!((f.souvenirs.len(), f.secours), (2, None));
        // Ni lui ni sa version d'avant : la copie du jour.
        fs::write(t.path().join(CARNET), b"").unwrap();
        fs::write(t.path().join(AVANT), b"\0\0\0").unwrap();
        let g = Depot::ouvrir(t.path()).unwrap();
        assert_eq!(g.secours.as_deref(), Some(Local::now().format("%Y-%m-%d").to_string().as_str()));
        assert_eq!(g.souvenirs.len(), 1);
    }

    #[test]
    fn disparu_mais_retrouve() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        d.poser(vec![page(json!({ "id": "a" }))]).unwrap();
        d.poser(vec![page(json!({ "id": "b" }))]).unwrap();
        fs::remove_file(t.path().join(CARNET)).unwrap();
        let e = Depot::ouvrir(t.path()).unwrap();
        assert!(e.secours.is_some() && e.souvenirs.len() == 1);
    }

    #[test]
    fn trente_copies_pas_plus() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        for i in 0..40 {
            let j = NaiveDate::from_ymd_opt(2020, 1, 1).unwrap() + Duration::days(i);
            fs::write(t.path().join("copies").join(format!("{j}.json")), b"{\"souvenirs\":[]}").unwrap();
        }
        fs::write(t.path().join("copies/avant-reprise.json"), b"{\"souvenirs\":[]}").unwrap();
        d.poser(vec![page(json!({ "id": "a" }))]).unwrap();
        d.poser(vec![page(json!({ "id": "a" }))]).unwrap();
        assert_eq!(d.copies().len(), COPIES);
        assert!(d.copies()[0].ends_with("2020-01-12.json") && t.path().join("copies/avant-reprise.json").exists());
    }

    #[test]
    fn images() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        d.garder_image("abcdef1", "grand", b"g").unwrap();
        d.garder_image("abcdef1", "petit", b"p").unwrap();
        d.garder_image("abcdef1", "original", b"\xff\xd8\xff\xe0 photo").unwrap();
        for (i, s) in [("../dehors", "grand"), ("abcdef1", "autre"), ("", "grand"), ("abc/def", "petit")] {
            assert!(d.garder_image(i, s, b"x").is_err());
        }
        assert!(Depot::tirage(t.path(), "abcdef1-grand.webp").unwrap().exists());
        for n in ["../carnet.json", "abcdef1.jpg", "..%2fcarnet-grand.webp", "a/b-grand.webp", "abcdef1-original.webp", "ABCDEF1-grand.webp"] {
            assert_eq!(Depot::tirage(t.path(), n), None, "{n}");
        }
        assert_eq!(Depot::images_de(&t.path().join("images"), "abcdef1")[0].file_name().unwrap(), "abcdef1.jpg");

        // Une image dont plus rien ne parle s'en va, mais pas tout de suite, et jamais celle d'une copie ou d'un brouillon.
        for i in ["brouillon1", "copie11", "perdue1"] {
            d.garder_image(i, "grand", b"x").unwrap();
        }
        d.poser(vec![page(json!({ "id": "a", "photo": { "id": "abcdef1", "r": 1 } }))]).unwrap();
        d.changer_brouillons(json!({ "neuf": { "photo": { "id": "brouillon1" } } })).unwrap();
        fs::write(t.path().join("copies/2020-01-01.json"), br#"{"souvenirs":[{"id":"z","photo":{"id":"copie11"}}]}"#).unwrap();
        fs::write(t.path().join("images/à moi.txt"), b"x").unwrap();
        d.ranger().unwrap();
        assert!(t.path().join("images/perdue1-grand.webp").exists());
        for f in fs::read_dir(t.path().join("images")).unwrap().flatten() {
            vieillir(&f.path());
        }
        d.ranger().unwrap();
        let mut reste: Vec<String> = fs::read_dir(t.path().join("images")).unwrap().flatten().map(|f| f.file_name().to_string_lossy().into_owned()).collect();
        reste.sort();
        assert_eq!(reste, ["abcdef1-grand.webp", "abcdef1-petit.webp", "abcdef1.jpg", "brouillon1-grand.webp", "copie11-grand.webp", "à moi.txt"]);
    }

    #[test]
    fn une_page_arrachee_attend_un_mois() {
        let t = tempfile::tempdir().unwrap();
        let mut d = Depot::ouvrir(t.path()).unwrap();
        let il_y_a = |j| (Utc::now() - Duration::days(j)).to_rfc3339();
        d.poser(vec![page(json!({ "id": "a", "arrache": il_y_a(29) })), page(json!({ "id": "b", "arrache": il_y_a(31) })), page(json!({ "id": "c" })), page(json!({ "id": "d", "arrache": "n'importe quoi" }))]).unwrap();
        d.ranger().unwrap();
        assert_eq!(Depot::ouvrir(t.path()).unwrap().souvenirs.iter().map(id).collect::<Vec<_>>(), ["a", "c", "d"]);
    }

    #[test]
    fn genres() {
        for (d, g) in [(&b"\xff\xd8\xff\xe1"[..], "jpg"), (b"\x89PNG\r\n", "png"), (b"RIFF\0\0\0\0WEBPVP8 ", "webp"), (b"\0\0\0\x18ftypheic", "heic"), (b"\0\0\0\x18ftypavif", "avif"), (b"<svg xmlns", "svg"), (b"??", "image")] {
            assert_eq!(genre(d), g);
        }
    }
}
