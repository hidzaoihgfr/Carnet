//! Les nouvelles éditions : téléchargées et vérifiées en silence, mises en place quand le carnet ne sert pas.
use crate::etat::{dossier, journal, prends, Etat};
use crate::{fenetres, pc, DISCRET};
use anyhow::{Context, Result};
use fond::maj::{lire, verifier, Annonce, ANNONCE};
use std::path::PathBuf;
use std::process::Command;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::{AppHandle, Manager};

const PREMIERE: Duration = Duration::from_secs(45);
const TOUTES_LES: Duration = Duration::from_secs(3 * 3600);
/// Sans un geste pendant ce temps-là, on ne dérange personne.
const REPOS: Duration = Duration::from_secs(60);
const MO: usize = 1 << 20;

#[cfg(not(feature = "essai"))]
fn chercher(url: &str, au_plus: usize) -> Result<Vec<u8>> {
    pc::lire_adresse(url, au_plus)
}
/// Essais : l'annonce et le programme viennent d'un dossier.
#[cfg(feature = "essai")]
fn chercher(url: &str, au_plus: usize) -> Result<Vec<u8>> {
    match std::env::var_os("CARNET_ANNONCE") {
        Some(d) => Ok(std::fs::read(PathBuf::from(d).join(url.rsplit('/').next().unwrap_or("")))?),
        None => pc::lire_adresse(url, au_plus),
    }
}
fn delai(d: Duration) -> Duration {
    if cfg!(feature = "essai") && std::env::var_os("CARNET_ANNONCE").is_some() { d / 15 } else { d }
}

/// Une édition essayée deux fois sans succès n'est plus redemandée.
fn essais(app: &AppHandle) -> Option<(PathBuf, String, u32)> {
    let f = dossier(app).ok()?.join("edition essayee.txt");
    let t = std::fs::read_to_string(&f).unwrap_or_default();
    let (v, n) = t.split_once(' ').unwrap_or(("", "0"));
    Some((f, v.into(), n.trim().parse().unwrap_or(0)))
}

fn telecharger(app: &AppHandle) -> Result<Option<(Annonce, PathBuf)>> {
    let Some(a) = lire(&chercher(ANNONCE, MO)?, env!("CARGO_PKG_VERSION"))? else { return Ok(None) };
    if essais(app).is_some_and(|(_, v, n)| v == a.version && n >= 2) {
        return Ok(None);
    }
    let programme = chercher(&a.url, 120 * MO)?;
    verifier(&programme, &a)?;
    let la = app.path().app_local_data_dir()?.join("edition");
    std::fs::create_dir_all(&la)?;
    let f = la.join(format!("Carnet {}.exe", a.version));
    fond::depot::ecrire(&f, &programme)?;
    Ok(Some((a, f)))
}

/// Le livre est fermé, la petite feuille rangée, et personne n'y a touché depuis un moment.
fn calme(app: &AppHandle) -> bool {
    let e = app.state::<Etat>();
    let repos = prends(&e.geste).is_none_or(|g| g.elapsed() > delai(REPOS));
    repos && app.get_webview_window(fenetres::LIVRE).is_none() && !e.note_visible.load(Ordering::SeqCst)
}

fn installer(app: &AppHandle, a: &Annonce, f: &PathBuf) -> Result<()> {
    // Le fichier a attendu sur le disque : c'est toujours le bon ?
    verifier(&std::fs::read(f)?, a)?;
    if let Some((fichier, v, n)) = essais(app) {
        std::fs::write(fichier, format!("{} {}", a.version, if v == a.version { n + 1 } else { 1 }))?;
    }
    journal(app, &format!("édition {} mise en place", a.version));
    let mut p = Command::new(f).args(["/S", "/UPDATE", "/R", "/ARGS", DISCRET]).spawn().context("l'installation n'a pas démarré")?;
    std::thread::sleep(Duration::from_millis(1500));
    match p.try_wait() {
        Ok(Some(c)) if !c.success() => anyhow::bail!("l'installation s'est arrêtée ({c})"),
        _ => app.exit(0),
    }
    Ok(())
}

pub fn surveiller(app: &AppHandle) {
    // L'installateur de la fois d'avant ne sert plus.
    if let Ok(d) = app.path().app_local_data_dir() {
        let _ = std::fs::remove_dir_all(d.join("edition"));
    }
    if !pc::installe() {
        return;
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(delai(PREMIERE));
        let (mut attend, mut prochaine, mut dit) = (None, Instant::now(), false);
        loop {
            if attend.is_none() && Instant::now() >= prochaine {
                match telecharger(&app) {
                    Ok(Some((a, f))) => {
                        journal(&app, &format!("édition {} téléchargée et vérifiée", a.version));
                        attend = Some((a, f));
                    }
                    Ok(None) => {}
                    // Une fois suffit : hors ligne, le journal se remplirait.
                    Err(e) if !std::mem::replace(&mut dit, true) => journal(&app, &format!("nouvelles éditions : {e:#}")),
                    Err(_) => {}
                }
                prochaine = Instant::now() + TOUTES_LES;
            }
            if let Some((a, f)) = attend.as_ref().filter(|_| calme(&app)) {
                if let Err(e) = installer(&app, a, f) {
                    journal(&app, &format!("édition {} : {e:#}", a.version));
                    attend = None;
                }
            }
            std::thread::sleep(delai(Duration::from_secs(15)));
        }
    });
}
