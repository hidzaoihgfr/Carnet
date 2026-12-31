//! Ce que le programme sait pendant qu'il tourne : le carnet ouvert, les réglages.
use crate::{fenetres, pc};
use anyhow::Result;
use fond::Depot;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use std::io::Write;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{Mutex, MutexGuard};
use std::time::Instant;
use tauri::{AppHandle, Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt, ShortcutState};

#[derive(Serialize, Deserialize, Clone, Copy, Debug, PartialEq)]
pub struct Cadre {
    pub x: i32,
    pub y: i32,
    pub l: u32,
    pub h: u32,
    pub plein: bool,
}

#[derive(Serialize, Deserialize, Clone, Debug)]
#[serde(default)]
pub struct Reglages {
    /// « Alt+N », ou vide.
    pub raccourci: String,
    /// Le démarrage avec Windows a été proposé une fois ; après, c'est Windows qui sait.
    pub demarrage_pose: bool,
    pub cadre: Option<Cadre>,
}
impl Default for Reglages {
    fn default() -> Self {
        Reglages { raccourci: "Alt+N".into(), demarrage_pose: false, cadre: None }
    }
}

#[derive(Default)]
pub struct Etat {
    depot: Mutex<Option<Depot>>,
    pub reglages: Mutex<Reglages>,
    pub repond: AtomicBool,
    pub note_prete: AtomicBool,
    pub note_voulue: AtomicBool,
    pub note_visible: AtomicBool,
    /// On quitte pour de bon : une fois le livre refermé, tout s'arrête.
    pub quitte: AtomicBool,
    /// Change à chaque fois que le livre se ferme : celui qu'on rouvre aussitôt n'est pas emporté.
    pub fermetures: AtomicU32,
    pub geste: Mutex<Option<Instant>>,
    /// Une seule fenêtre se crée à la fois : Tauri ne connaît la nouvelle qu'une fois finie, parfois des secondes plus tard.
    pub creation: Mutex<()>,
    /// Quand on a demandé le livre, tant qu'il n'est pas là.
    pub ouverture: Mutex<Option<Instant>>,
}

/// Un verrou, même si une tâche s'est arrêtée en le tenant.
pub fn prends<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(|e| e.into_inner())
}

pub fn dossier(app: &AppHandle) -> Result<PathBuf> {
    Ok(app.path().app_data_dir()?)
}

/// Le carnet, ouvert la première fois qu'on en a besoin.
pub fn depot<T>(app: &AppHandle, f: impl FnOnce(&mut Depot) -> Result<T>) -> Result<T> {
    let etat = app.state::<Etat>();
    *prends(&etat.geste) = Some(Instant::now());
    let mut g = prends(&etat.depot);
    if g.is_none() {
        let d = Depot::ouvrir(&dossier(app)?)?;
        if let Some(s) = &d.secours {
            journal(app, &format!("carnet illisible, repris de « {s} »"));
        }
        *g = Some(d);
    }
    f(g.as_mut().unwrap())
}

/// Quelques mots pour comprendre une panne : jamais rien de ce qui est écrit dans le carnet.
pub fn journal(app: &AppHandle, mot: &str) {
    let Ok(d) = dossier(app) else { return };
    let f = d.join("journal.txt");
    if std::fs::metadata(&f).is_ok_and(|m| m.len() > 100_000) {
        let _ = std::fs::rename(&f, d.join("journal.ancien.txt"));
    }
    if let Ok(mut f) = std::fs::OpenOptions::new().create(true).append(true).open(f) {
        let _ = writeln!(f, "{} | {} | {mot}", chrono::Local::now().format("%Y-%m-%d %H:%M:%S"), env!("CARGO_PKG_VERSION"));
    }
}

fn enregistrer(app: &AppHandle) {
    let r = prends(&app.state::<Etat>().reglages).clone();
    let fait = dossier(app).and_then(|d| fond::depot::ecrire(&d.join("reglages.json"), &serde_json::to_vec_pretty(&r)?));
    if let Err(e) = fait {
        journal(app, &format!("réglages : {e:#}"));
    }
}

pub fn garder_cadre(app: &AppHandle, c: Cadre) {
    prends(&app.state::<Etat>().reglages).cadre = Some(c);
    enregistrer(app);
}

/// Au lancement : les réglages, le raccourci, le démarrage avec Windows.
pub fn preparer(app: &AppHandle) -> Result<()> {
    let d = dossier(app)?;
    std::fs::create_dir_all(&d)?;
    journal(app, "lancé");
    if let Some(r) = std::fs::read(d.join("reglages.json")).ok().and_then(|b| serde_json::from_slice(&b).ok()) {
        *prends(&app.state::<Etat>().reglages) = r;
    }
    let r = prends(&app.state::<Etat>().reglages).clone();
    ecouter(app, &r.raccourci);
    if !r.demarrage_pose && pc::installe() {
        let _ = pc::demarrer_avec_windows(true);
        prends(&app.state::<Etat>().reglages).demarrage_pose = true;
        enregistrer(app);
    }
    // Le ménage se fait quand le carnet a déjà servi, jamais pendant qu'on l'ouvre.
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(std::time::Duration::from_secs(90));
        if let Err(e) = depot(&app, |d| d.ranger()) {
            journal(&app, &format!("ménage : {e:#}"));
        }
    });
    Ok(())
}

/// Le raccourci qui fait venir la petite feuille, où qu'on soit.
fn ecouter(app: &AppHandle, raccourci: &str) {
    let g = app.global_shortcut();
    let _ = g.unregister_all();
    let pris = raccourci.is_empty()
        || g.on_shortcut(raccourci, |app, _, e| {
            if e.state() == ShortcutState::Pressed {
                fenetres::basculer_note(app);
            }
        })
        .is_err();
    if pris && !raccourci.is_empty() {
        journal(app, &format!("le raccourci {raccourci} est déjà pris"));
    }
    app.state::<Etat>().repond.store(!pris, Ordering::Relaxed);
}

pub fn regler(app: &AppHandle, raccourci: Option<String>, demarrage: Option<bool>) -> Result<()> {
    if let Some(r) = raccourci {
        ecouter(app, &r);
        prends(&app.state::<Etat>().reglages).raccourci = r;
        enregistrer(app);
    }
    if let Some(d) = demarrage {
        pc::demarrer_avec_windows(d)?;
    }
    Ok(())
}

/// Les réglages, comme le livre les montre.
pub fn montrer(app: &AppHandle) -> Value {
    let e = app.state::<Etat>();
    let raccourci = prends(&e.reglages).raccourci.clone();
    json!({ "raccourci": raccourci, "repond": e.repond.load(Ordering::Relaxed), "demarrage": pc::demarre_avec_windows(), "version": env!("CARGO_PKG_VERSION") })
}
