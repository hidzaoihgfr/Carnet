//! La petite icône près de l'heure : ouvrir, noter, quitter.
use crate::{fenetres, pc};
use anyhow::Result;
use tauri::image::Image;
use tauri::include_image;
use tauri::menu::{Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::AppHandle;

/// Dessinée pour chaque taille d'écran : Windows n'a pas à la réduire, elle reste nette.
fn icone() -> Image<'static> {
    let toutes = [include_image!("icons/heure-16.png"), include_image!("icons/heure-20.png"), include_image!("icons/heure-24.png"), include_image!("icons/heure-32.png"), include_image!("icons/heure-48.png")];
    let [.., grande] = toutes.clone();
    toutes.into_iter().find(|i| i.width() >= pc::petite_icone()).unwrap_or(grande)
}

pub fn poser(app: &AppHandle) -> Result<()> {
    let mot = |id: &str, t: &str| MenuItem::with_id(app, id, t, true, None::<&str>);
    let menu = Menu::with_items(app, &[&mot("ouvrir", "Ouvrir le carnet")?, &mot("note", "Écrire une note")?, &PredefinedMenuItem::separator(app)?, &mot("quitter", "Quitter")?])?;
    TrayIconBuilder::with_id("carnet")
        .tooltip("Carnet")
        .icon(icone())
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "ouvrir" => fenetres::livre(app),
            "note" => fenetres::note(app),
            _ => fenetres::quitter(app),
        })
        .on_tray_icon_event(|t, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                fenetres::livre(t.app_handle());
            }
        })
        .build(app)?;
    Ok(())
}
