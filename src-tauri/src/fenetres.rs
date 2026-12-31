//! Les deux fenêtres : le livre, et la petite feuille qui flotte sur le bureau.
use crate::etat::{garder_cadre, journal, prends, Cadre, Etat};
use crate::pc;
use std::sync::atomic::Ordering;
use std::time::{Duration, Instant};
use tauri::utils::config::Color;
use tauri::{AppHandle, Emitter, Manager, PhysicalPosition, PhysicalSize, Theme, WebviewUrl, WebviewWindow, WebviewWindowBuilder};

pub const LIVRE: &str = "livre";
pub const NOTE: &str = "note";
/// La couleur du cuir, autour du papier.
pub const CUIR: (u8, u8, u8) = (0x12, 0x10, 0x0e);
/// La feuille et l'air qu'il lui faut autour, en points d'écran.
const FEUILLE: (f64, f64) = (700., 560.);

/// Au-delà, la fenêtre se montre sans attendre sa page.
const PATIENCE: Duration = Duration::from_millis(1200);

fn devant(w: &WebviewWindow) {
    let _ = w.show();
    let _ = w.set_focus();
}

/// Ouvre le livre, ou le fait revenir devant.
pub fn livre(app: &AppHandle) {
    let app = app.clone();
    // Créer une fenêtre depuis un geste de Windows le bloquerait : on passe par une autre tâche.
    std::thread::spawn(move || {
        let etat = app.state::<Etat>();
        // Un second clic pendant qu'elle se prépare n'en fait pas une deuxième.
        let _seul = prends(&etat.creation);
        if let Some(w) = app.get_webview_window(LIVRE) {
            let _ = w.unminimize();
            return devant(&w);
        }
        *prends(&etat.ouverture) = Some(Instant::now());
        patienter(&app);
        match creer_livre(&app) {
            // Déjà montrée par Windows : Tauri doit le savoir, il la cacherait au premier changement.
            Ok(w) if prends(&etat.ouverture).is_some_and(|t| t.elapsed() > PATIENCE) => devant(&w),
            Ok(_) => {}
            Err(e) => journal(&app, &format!("le livre ne s'ouvre pas : {e}")),
        }
    });
}

/// Un PC qui rame, comme au tout premier lancement, met des secondes à préparer la page : mieux vaut un cuir encore nu que rien du tout.
fn patienter(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(PATIENCE);
        if prends(&app.state::<Etat>().ouverture).is_none() {
            return;
        }
        match app.get_webview_window(LIVRE) {
            Some(w) => devant(&w),
            None => pc::montrer_tot("Carnet"),
        }
    });
}

fn creer_livre(app: &AppHandle) -> tauri::Result<WebviewWindow> {
    let ecrans = app.available_monitors().unwrap_or_default();
    let echelle = |c: &Cadre| ecrans.iter().find(|m| {
        let (p, t) = (m.position(), m.size());
        c.x + 200 < p.x + t.width as i32 && c.x + c.l as i32 > p.x + 200 && c.y + 20 >= p.y && c.y + 100 < p.y + t.height as i32
    }).map(|m| m.scale_factor());
    let garde = prends(&app.state::<Etat>().reglages).cadre;
    let garde = garde.and_then(|c| Some((c, echelle(&c)?)));
    let b = WebviewWindowBuilder::new(app, LIVRE, WebviewUrl::App("index.html".into()))
        .title("Carnet")
        .min_inner_size(1024., 700.)
        .visible(false)
        .theme(Some(Theme::Dark))
        .background_color(Color(CUIR.0, CUIR.1, CUIR.2, 255))
        // Une image déposée va au livre, pas à la fenêtre.
        .disable_drag_drop_handler();
    let b = match garde {
        Some((c, k)) => b.inner_size(c.l as f64 / k, c.h as f64 / k).position(c.x as f64 / k, c.y as f64 / k).maximized(c.plein),
        // La première fois : toute la place, si l'écran est à peine plus grand que le livre.
        None => b.inner_size(1440., 900.).center().maximized(app.primary_monitor().ok().flatten().is_none_or(|m| {
            (m.size().width as f64) < 1700. * m.scale_factor() || (m.size().height as f64) < 1040. * m.scale_factor()
        })),
    };
    let w = b.build()?;
    pc::habiller(&w);
    if let Some((c, _)) = garde.filter(|(c, _)| !c.plein) {
        // Entre deux écrans aux échelles différentes, seuls les points exacts comptent.
        let _ = w.set_size(PhysicalSize::new(c.l, c.h));
        let _ = w.set_position(PhysicalPosition::new(c.x, c.y));
    }
    Ok(w)
}

pub fn montrer_livre(app: &AppHandle) {
    if let Some(t) = prends(&app.state::<Etat>().ouverture).take() {
        journal(app, &format!("livre ouvert en {} ms", t.elapsed().as_millis()));
    }
    if let Some(w) = app.get_webview_window(LIVRE) {
        devant(&w);
    }
}

/// Le livre finit ses phrases avant de se fermer ; s'il tarde trop, on n'attend plus.
pub fn fermer_livre(app: &AppHandle) {
    let n = app.state::<Etat>().fermetures.fetch_add(1, Ordering::SeqCst) + 1;
    if let Some(w) = app.get_webview_window(LIVRE) {
        let _ = w.emit_to(LIVRE, "fermeture", ());
    }
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_millis(3500));
        if app.state::<Etat>().fermetures.load(Ordering::SeqCst) == n {
            detruire_livre(&app);
        }
    });
}

pub fn detruire_livre(app: &AppHandle) {
    app.state::<Etat>().fermetures.fetch_add(1, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(LIVRE) {
        if let Some(c) = cadre(&w) {
            garder_cadre(app, c);
        }
        let _ = w.destroy();
    }
    if app.state::<Etat>().quitte.load(Ordering::SeqCst) {
        app.exit(0);
    }
}

/// Où était le livre, pour le rouvrir au même endroit.
fn cadre(w: &WebviewWindow) -> Option<Cadre> {
    if w.is_minimized().ok()? || w.is_fullscreen().ok()? {
        return None;
    }
    let plein = w.is_maximized().ok()?;
    let avant = prends(&w.state::<Etat>().reglages).cadre;
    // Agrandi, on se souvient de sa taille d'avant.
    if let (true, Some(c)) = (plein, avant) {
        return Some(Cadre { plein, ..c });
    }
    let (p, t) = (w.outer_position().ok()?, w.inner_size().ok()?);
    Some(Cadre { x: p.x, y: p.y, l: t.width, h: t.height, plein })
}

/// Quitte pour de bon.
pub fn quitter(app: &AppHandle) {
    app.state::<Etat>().quitte.store(true, Ordering::SeqCst);
    match app.get_webview_window(LIVRE) {
        Some(_) => fermer_livre(app),
        None => app.exit(0),
    }
}

/* ---- La petite feuille ---- */

/// Elle est prête d'avance, cachée, pour venir à l'instant où on l'appelle.
pub fn preparer_note(app: &AppHandle, dans: u64) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(dans));
        creer_note(&app);
    });
}

fn creer_note(app: &AppHandle) {
    let etat = app.state::<Etat>();
    let _seule = prends(&etat.creation);
    if app.get_webview_window(NOTE).is_some() {
        return;
    }
    let w = WebviewWindowBuilder::new(app, NOTE, WebviewUrl::App("note.html".into()))
        .title("Note")
        .inner_size(FEUILLE.0, FEUILLE.1)
        .visible(false)
        .decorations(false)
        .transparent(true)
        .shadow(false)
        .resizable(false)
        .maximizable(false)
        .minimizable(false)
        .always_on_top(true)
        .skip_taskbar(true)
        .disable_drag_drop_handler()
        .build();
    match w {
        Ok(w) => pc::habiller(&w),
        Err(e) => journal(app, &format!("la petite feuille ne s'ouvre pas : {e}")),
    }
}

pub fn basculer_note(app: &AppHandle) {
    if app.state::<Etat>().note_visible.load(Ordering::SeqCst) {
        // Elle s'en va d'elle-même, en gardant ce qui est commencé.
        let _ = app.emit_to(NOTE, "cache", ());
    } else {
        note(app);
    }
}

pub fn note(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        let e = app.state::<Etat>();
        if !e.note_prete.load(Ordering::SeqCst) {
            e.note_voulue.store(true, Ordering::SeqCst);
            creer_note(&app);
            // Prête à l'instant même ? On continue ; sinon elle viendra d'elle-même.
            if !e.note_prete.load(Ordering::SeqCst) || !e.note_voulue.swap(false, Ordering::SeqCst) {
                return;
            }
        }
        let Some(w) = app.get_webview_window(NOTE) else { return };
        pc::eveiller(&w, true);
        if !e.note_visible.swap(true, Ordering::SeqCst) {
            placer(&w);
            let _ = w.emit_to(NOTE, "montre", ());
        }
        devant(&w);
    });
}

/// Sur l'écran où se trouve la souris, un peu au-dessus du milieu.
fn placer(w: &WebviewWindow) {
    let souris = w.cursor_position().ok();
    let ecrans = w.available_monitors().unwrap_or_default();
    let sous = souris.and_then(|s| ecrans.iter().find(|m| {
        let (p, t) = (m.position(), m.size());
        s.x >= p.x as f64 && s.y >= p.y as f64 && s.x < p.x as f64 + t.width as f64 && s.y < p.y as f64 + t.height as f64
    }).cloned());
    let Some(m) = sous.or_else(|| w.primary_monitor().ok().flatten()) else { return };
    let (p, t, k) = (m.position(), m.size(), m.scale_factor());
    let (l, h) = (FEUILLE.0 * k, FEUILLE.1 * k);
    let _ = w.set_size(PhysicalSize::new(l as u32, h as u32));
    let _ = w.set_position(PhysicalPosition::new(p.x + ((t.width as f64 - l) / 2.) as i32, p.y + ((t.height as f64 - h) * 0.36).max(0.) as i32));
    // D'un écran à l'autre, Windows peut l'avoir remise à son échelle.
    let _ = w.set_size(PhysicalSize::new(l as u32, h as u32));
}

pub fn ranger_note(app: &AppHandle) {
    app.state::<Etat>().note_visible.store(false, Ordering::SeqCst);
    if let Some(w) = app.get_webview_window(NOTE) {
        let _ = w.hide();
    }
    endormir_note(app);
}

/// Cachée, elle dort : elle ne coûte plus rien au PC.
pub fn endormir_note(app: &AppHandle) {
    let app = app.clone();
    std::thread::spawn(move || {
        std::thread::sleep(Duration::from_secs(2));
        if app.state::<Etat>().note_visible.load(Ordering::SeqCst) {
            return;
        }
        if let Some(w) = app.get_webview_window(NOTE) {
            pc::eveiller(&w, false);
        }
    });
}
