#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
//! Carnet : un livre qu'on ouvre, et une petite feuille qui vient partout dans Windows.
mod commandes;
mod etat;
mod fenetres;
mod maj;
mod pc;
mod plateau;

use etat::Etat;
use tauri::{Manager, RunEvent, WindowEvent};

/// Lancé avec Windows : sans ouvrir le livre, seulement prêt.
pub const DISCRET: &str = "--discret";
pub const NOTE: &str = "--note";

fn main() {
    #[cfg(feature = "essai")]
    if let [_, mot, url, vers] = &std::env::args().collect::<Vec<_>>()[..] {
        // Essais : lire une vraie adresse, comme pour une mise à jour.
        if mot == "--lire" {
            let lu = pc::lire_adresse(url, 60 << 20).unwrap_or_else(|e| format!("{e:#}").into_bytes());
            return std::fs::write(vers, lu).unwrap();
        }
    }
    let app = tauri::Builder::default()
        // Un seul carnet à la fois : le relancer, c'est l'ouvrir.
        .plugin(tauri_plugin_single_instance::init(|app, mots, _| {
            if mots.iter().any(|m| m == NOTE) {
                fenetres::note(app);
            } else if !mots.iter().any(|m| m == DISCRET) {
                fenetres::livre(app);
            }
        }))
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(Etat::default())
        .register_asynchronous_uri_scheme_protocol("images", |ctx, demande, reponse| {
            let app = ctx.app_handle().clone();
            std::thread::spawn(move || reponse.respond(commandes::servir_image(&app, demande.uri().path())));
        })
        .invoke_handler(tauri::generate_handler![
            commandes::ouvrir,
            commandes::poser,
            commandes::entete,
            commandes::brouillons,
            commandes::image,
            commandes::convertir,
            commandes::regler,
            commandes::dossier,
            commandes::copier,
            commandes::reprendre,
            commandes::pret,
            commandes::fermer,
            commandes::plein_ecran,
            commandes::noter,
            commandes::note_prete,
            commandes::note_fermer,
        ])
        .on_window_event(|w, e| {
            if let WindowEvent::CloseRequested { api, .. } = e {
                api.prevent_close();
                match w.label() {
                    fenetres::LIVRE => fenetres::fermer_livre(w.app_handle()),
                    _ => fenetres::ranger_note(w.app_handle()),
                }
            }
        })
        .setup(|app| {
            let app = app.handle();
            etat::preparer(app)?;
            plateau::poser(app)?;
            let mots: Vec<String> = std::env::args().collect();
            let discret = mots.iter().any(|m| m == DISCRET);
            if mots.iter().any(|m| m == NOTE) {
                fenetres::note(app);
            } else if !discret {
                fenetres::livre(app);
            }
            // Au démarrage de Windows, tout le monde se presse : la petite feuille attend son tour.
            fenetres::preparer_note(app, if discret { 12 } else { 3 });
            maj::surveiller(app);
            Ok(())
        })
        .build(tauri::generate_context!());
    match app {
        Ok(app) => app.run(|_, e| {
            // Le livre fermé, le carnet reste prêt dans la barre des tâches.
            if let RunEvent::ExitRequested { code: None, api, .. } = e {
                api.prevent_exit();
            }
        }),
        Err(e) => pc::prevenir(&format!("Le carnet n'a pas pu s'ouvrir.\n\n{e}")),
    }
}
