//! Les mises à jour : un petit fichier en ligne annonce la dernière édition. Rien n'est envoyé.
use anyhow::{bail, Context, Result};
use serde::Deserialize;
use sha2::{Digest, Sha256};

pub const ANNONCE: &str = "https://github.com/hidzaoihgfr/Carnet/releases/latest/download/version.json";
const PAGE: &str = "https://github.com/hidzaoihgfr/Carnet/releases/download/";

#[derive(Deserialize, Clone, Debug, PartialEq)]
pub struct Annonce {
    pub version: String,
    pub url: String,
    pub sha256: String,
}

/// « 1.10.0 » est plus récente que « 1.9.2 ».
pub fn plus_recente(a: &str, b: &str) -> bool {
    let n = |s: &str| s.split('.').map(|x| x.trim().parse::<u32>().unwrap_or(0)).chain([0, 0, 0]).take(3).collect::<Vec<_>>();
    n(a) > n(b)
}

/// Lit l'annonce. `None` : rien de plus récent.
pub fn lire(annonce: &[u8], la_mienne: &str) -> Result<Option<Annonce>> {
    let a: Annonce = serde_json::from_slice(annonce).context("annonce illisible")?;
    if !plus_recente(&a.version, la_mienne) {
        return Ok(None);
    }
    // Seulement depuis la page du carnet : une annonce trafiquée ne peut pas envoyer ailleurs.
    if !a.url.starts_with(PAGE) || a.sha256.len() != 64 || !a.version.chars().all(|c| c.is_ascii_digit() || c == '.') {
        bail!("annonce inattendue : {}", a.url);
    }
    Ok(Some(a))
}

/// Le programme reçu est bien celui qui était annoncé.
pub fn verifier(programme: &[u8], a: &Annonce) -> Result<()> {
    let empreinte: String = Sha256::digest(programme).iter().map(|b| format!("{b:02x}")).collect();
    if empreinte != a.sha256.to_lowercase() {
        bail!("le fichier reçu n'est pas celui annoncé");
    }
    if !programme.starts_with(b"MZ") {
        bail!("le fichier reçu n'est pas un programme");
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compare() {
        assert!(plus_recente("0.10.0", "0.9.2") && plus_recente("1.0.1", "1.0") && !plus_recente("1.0.0", "1.0.0") && !plus_recente("", "0.1.0"));
    }

    #[test]
    fn ne_croit_que_sa_page() {
        let somme: String = Sha256::digest(b"MZ programme").iter().map(|b| format!("{b:02x}")).collect();
        let annonce = |v: &str, u: &str| format!(r#"{{"version":"{v}","url":"{u}","sha256":"{somme}"}}"#).into_bytes();
        let bon = "https://github.com/hidzaoihgfr/Carnet/releases/download/v1.1.0/Carnet.exe";
        assert_eq!(lire(&annonce("1.0.0", bon), "1.0.0").unwrap(), None);
        let a = lire(&annonce("1.1.0", bon), "1.0.0").unwrap().unwrap();
        assert!(verifier(b"MZ programme", &a).is_ok() && verifier(b"MZ autre", &a).is_err());
        for u in ["http://github.com/hidzaoihgfr/Carnet/releases/download/v1.1.0/Carnet.exe", "https://exemple.fr/Carnet.exe"] {
            assert!(lire(&annonce("1.1.0", u), "1.0.0").is_err());
        }
        assert!(lire(&annonce("1.1.0/../..", bon), "1.0.0").is_err() && lire(b"<html>", "1.0.0").is_err());
    }
}
