//! Ce que le livre demande.
use crate::etat::{self, depot, journal, Etat};
use crate::{fenetres, pc};
use fond::{copie, Depot, Page};
use serde::Deserialize;
use serde_json::{json, Value};
use std::sync::atomic::Ordering;
use tauri::http::{header, Response as Reponse, StatusCode};
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Emitter, Manager, WebviewWindow};
use tauri_plugin_dialog::DialogExt;

type R<T> = Result<T, String>;

/// Une panne se dit au livre, et se note.
fn dit<T>(app: &AppHandle, quoi: &str, r: anyhow::Result<T>) -> R<T> {
    r.map_err(|e| {
        journal(app, &format!("{quoi} : {e:#}"));
        format!("{e}")
    })
}

#[tauri::command(async)]
pub fn ouvrir(app: AppHandle) -> R<Value> {
    let r = depot(&app, |d| Ok(json!({ "carnet": d.tout(), "brouillons": d.brouillons, "secours": d.secours.take() })));
    let mut v = dit(&app, "ouvrir", r)?;
    v["reglages"] = etat::montrer(&app);
    Ok(v)
}

#[tauri::command(async)]
pub fn poser(app: AppHandle, souvenirs: Vec<Page>) -> R<()> {
    dit(&app, "poser", depot(&app, |d| d.poser(souvenirs)))
}

#[tauri::command(async)]
pub fn entete(app: AppHandle, champs: Page) -> R<()> {
    dit(&app, "en-tête", depot(&app, |d| d.changer_entete(champs)))
}

#[tauri::command(async)]
pub fn brouillons(app: AppHandle, brouillons: Value) -> R<()> {
    dit(&app, "brouillons", depot(&app, |d| d.changer_brouillons(brouillons)))
}

fn brut<'a>(demande: &'a Request<'_>) -> R<&'a [u8]> {
    match demande.body() {
        InvokeBody::Raw(b) => Ok(b),
        _ => Err("image attendue".into()),
    }
}

#[tauri::command(async)]
pub fn image(app: AppHandle, demande: Request<'_>) -> R<()> {
    let mot = |k: &str| demande.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or("");
    let b = brut(&demande)?;
    dit(&app, "image", depot(&app, |d| d.garder_image(mot("nom"), mot("sorte"), b)))
}

/// Une image que le livre ne sait pas lire (celles d'un iPhone) : Windows, peut-être.
#[tauri::command(async)]
pub fn convertir(app: AppHandle, demande: Request<'_>) -> R<Response> {
    dit(&app, "convertir", pc::convertir(brut(&demande)?)).map(Response::new)
}

pub fn servir_image(app: &AppHandle, chemin: &str) -> Reponse<Vec<u8>> {
    let lue = etat::dossier(app).ok().and_then(|d| Depot::tirage(&d, chemin.trim_start_matches('/'))).and_then(|f| std::fs::read(f).ok());
    let r = Reponse::builder().header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*");
    match lue {
        // Une image gardée ne change jamais : inutile de la relire.
        Some(b) => r.header(header::CONTENT_TYPE, "image/webp").header(header::CACHE_CONTROL, "max-age=31536000, immutable").body(b),
        None => r.status(StatusCode::NOT_FOUND).body(vec![]),
    }
    .unwrap_or_default()
}

#[derive(Deserialize)]
pub struct Changement {
    raccourci: Option<String>,
    demarrage: Option<bool>,
}

#[tauri::command(async)]
pub fn regler(app: AppHandle, reglages: Changement) -> R<Value> {
    dit(&app, "réglages", etat::regler(&app, reglages.raccourci, reglages.demarrage))?;
    Ok(etat::montrer(&app))
}

#[tauri::command(async)]
pub fn dossier(app: AppHandle) -> R<()> {
    dit(&app, "dossier", etat::dossier(&app).and_then(|d| pc::montrer(&d)))
}

/// Demande un dossier. `None` : on a renoncé.
fn choisir(fenetre: &WebviewWindow, titre: &str) -> Option<std::path::PathBuf> {
    #[cfg(feature = "essai")]
    if let Some(d) = std::env::var_os("CARNET_CHOIX") {
        return Some(d.into());
    }
    fenetre.dialog().file().set_title(titre).set_parent(fenetre).blocking_pick_folder()?.into_path().ok()
}

#[tauri::command(async)]
pub fn copier(app: AppHandle, window: WebviewWindow) -> R<Option<String>> {
    let Some(vers) = choisir(&window, "Où ranger la copie du carnet ?") else { return Ok(None) };
    let fait = dit(&app, "copie", depot(&app, |d| copie::copier(d, &vers, chrono::Local::now().date_naive())))?;
    let _ = pc::montrer(&fait);
    Ok(fait.file_name().map(|n| n.to_string_lossy().into_owned()))
}

#[tauri::command(async)]
pub fn reprendre(app: AppHandle, window: WebviewWindow) -> R<Option<Value>> {
    let Some(de) = choisir(&window, "Quelle copie reprendre ?") else { return Ok(None) };
    let r = depot(&app, |d| copie::reprendre(d, &de).map(|n| json!({ "pages": n, "carnet": d.tout() })));
    dit(&app, "reprise", r).map(Some)
}

/// Le livre est peint : on peut le montrer.
#[tauri::command(async)]
pub fn pret(app: AppHandle) {
    fenetres::montrer_livre(&app);
}

/// Tout est écrit : la fenêtre peut partir.
#[tauri::command(async)]
pub fn fermer(app: AppHandle) {
    fenetres::detruire_livre(&app);
}

#[tauri::command(async)]
pub fn plein_ecran(window: WebviewWindow) {
    let _ = window.set_fullscreen(!window.is_fullscreen().unwrap_or(false));
}

/// Une note arrive de la petite feuille. Elle est gardée tout de suite ; le livre, s'il est ouvert, lui trouve sa place.
#[tauri::command(async)]
pub fn noter(app: AppHandle, souvenir: Page) -> R<()> {
    dit(&app, "note", depot(&app, |d| d.poser(vec![souvenir.clone()])))?;
    let _ = app.emit_to(fenetres::LIVRE, "note", souvenir);
    Ok(())
}

#[tauri::command(async)]
pub fn note_prete(app: AppHandle) {
    let e = app.state::<Etat>();
    e.note_prete.store(true, Ordering::SeqCst);
    if e.note_voulue.swap(false, Ordering::SeqCst) {
        fenetres::note(&app);
    } else {
        fenetres::endormir_note(&app);
    }
}

#[tauri::command(async)]
pub fn note_fermer(app: AppHandle) {
    fenetres::ranger_note(&app);
}
