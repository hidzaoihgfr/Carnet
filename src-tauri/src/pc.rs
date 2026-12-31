//! Ce qui se demande à Windows directement.
#[cfg(windows)]
pub use self::vrai::*;

#[cfg(windows)]
mod vrai {
    use crate::fenetres::CUIR;
    use crate::DISCRET;
    use anyhow::{bail, Context, Result};
    use std::path::Path;
    use tauri::WebviewWindow;
    use webview2_com::Microsoft::Web::WebView2::Win32::{ICoreWebView2Settings3, ICoreWebView2Settings5, ICoreWebView2Settings6, ICoreWebView2_3};
    use webview2_com::TrySuspendCompletedHandler;
    use windows::core::{w, Interface, HSTRING, PCWSTR};
    use windows::Graphics::Imaging::{BitmapAlphaMode, BitmapDecoder, BitmapEncoder, BitmapInterpolationMode, BitmapPixelFormat, BitmapTransform, ColorManagementMode, ExifOrientationMode};
    use windows::Storage::Streams::{DataReader, DataWriter, InMemoryRandomAccessStream};
    use windows::Win32::Foundation::{HWND, LPARAM, WPARAM};
    use windows::Win32::Graphics::Dwm::{DwmSetWindowAttribute, DWMWA_BORDER_COLOR, DWMWA_CAPTION_COLOR, DWMWA_TEXT_COLOR, DWMWINDOWATTRIBUTE};
    use windows::Win32::Networking::WinHttp::*;
    use windows::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows::Win32::UI::HiDpi::{GetDpiForSystem, GetDpiForWindow, GetSystemMetricsForDpi};
    use windows::Win32::UI::WindowsAndMessaging::*;
    use windows_registry::CURRENT_USER;

    const DEMARRAGE: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
    const PERMIS: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
    const NOM: &str = "Carnet";

    /// Le bord de la fenêtre prend la couleur du cuir, et la page se comporte comme un livre, pas comme un site.
    pub fn habiller(w: &WebviewWindow) {
        if let Ok(h) = w.hwnd() {
            let h = HWND(h.0 as _);
            let pose = |a: DWMWINDOWATTRIBUTE, (r, v, b): (u8, u8, u8)| unsafe {
                let c = u32::from_le_bytes([r, v, b, 0]);
                let _ = DwmSetWindowAttribute(h, a, &c as *const _ as *const _, 4);
            };
            pose(DWMWA_CAPTION_COLOR, CUIR);
            pose(DWMWA_BORDER_COLOR, CUIR);
            pose(DWMWA_TEXT_COLOR, (0xb8, 0xa8, 0x86));
            icones(h);
        }
        let _ = w.with_webview(|v| unsafe {
            let Ok(s) = v.controller().CoreWebView2().and_then(|v| v.Settings()) else { return };
            let _ = s.SetIsStatusBarEnabled(false);
            let _ = s.SetIsZoomControlEnabled(false);
            if let Ok(s) = s.cast::<ICoreWebView2Settings3>() {
                let _ = s.SetAreBrowserAcceleratorKeysEnabled(false);
            }
            if let Ok(s) = s.cast::<ICoreWebView2Settings5>() {
                let _ = s.SetIsPinchZoomEnabled(false);
            }
            if let Ok(s) = s.cast::<ICoreWebView2Settings6>() {
                let _ = s.SetIsSwipeNavigationEnabled(false);
            }
        });
    }

    /// L'icône du programme, dessinée pour chaque taille : celle du bord de la fenêtre, celle de la barre des tâches.
    fn icones(h: HWND) {
        const DU_PROGRAMME: PCWSTR = PCWSTR(32512 as _);
        unsafe {
            let Ok(m) = GetModuleHandleW(None) else { return };
            for (sorte, mesure) in [(ICON_SMALL, SM_CXSMICON), (ICON_BIG, SM_CXICON)] {
                let t = GetSystemMetricsForDpi(mesure, GetDpiForWindow(h));
                if let Ok(i) = LoadImageW(Some(m.into()), DU_PROGRAMME, IMAGE_ICON, t, t, LR_SHARED) {
                    SendMessageW(h, WM_SETICON, Some(WPARAM(sorte as usize)), Some(LPARAM(i.0 as isize)));
                }
            }
        }
    }

    /// La taille des petites icônes sur cet écran : 16 points, plus quand Windows agrandit tout.
    pub fn petite_icone() -> u32 {
        16 * unsafe { GetDpiForSystem() }.max(96) / 96
    }

    /// Montre une fenêtre du carnet pendant que Tauri la prépare encore : lui ne répond pas avant d'avoir fini.
    pub fn montrer_tot(titre: &str) {
        let (titre, mut h, mut a_qui) = (HSTRING::from(titre), None, 0);
        unsafe {
            while let Ok(f) = FindWindowExW(None, h, None, &titre) {
                h = Some(f);
                GetWindowThreadProcessId(f, Some(&mut a_qui));
                if a_qui == std::process::id() {
                    let _ = ShowWindowAsync(f, SW_SHOW);
                    let _ = SetForegroundWindow(f);
                }
            }
        }
    }

    /// Endort une fenêtre cachée, ou la réveille.
    pub fn eveiller(w: &WebviewWindow, oui: bool) {
        let _ = w.with_webview(move |v| unsafe {
            let c = v.controller();
            let _ = c.SetIsVisible(oui);
            let Ok(v) = c.CoreWebView2().and_then(|v| v.cast::<ICoreWebView2_3>()) else { return };
            if oui {
                let _ = v.Resume();
            } else {
                let _ = v.TrySuspend(&TrySuspendCompletedHandler::create(Box::new(|_, _| Ok(()))));
            }
        });
    }

    /// Le programme a-t-il été installé ? Sinon c'est un essai, qui ne touche pas à Windows.
    pub fn installe() -> bool {
        std::env::current_exe().is_ok_and(|e| e.with_file_name("uninstall.exe").exists())
    }

    pub fn demarrer_avec_windows(oui: bool) -> Result<()> {
        let k = CURRENT_USER.create(DEMARRAGE)?;
        if !oui {
            return k.remove_value(NOM).or_else(|e| if k.get_value(NOM).is_err() { Ok(()) } else { Err(e) }).context("Windows n'a pas voulu");
        }
        // Si Windows l'avait mis de côté (Gestionnaire des tâches), c'est oublié : on vient de dire oui.
        if let Ok(p) = CURRENT_USER.create(PERMIS) {
            let _ = p.remove_value(NOM);
        }
        k.set_string(NOM, format!("\"{}\" {DISCRET}", std::env::current_exe()?.display())).context("Windows n'a pas voulu")
    }

    pub fn demarre_avec_windows() -> bool {
        let la = CURRENT_USER.open(DEMARRAGE).and_then(|k| k.get_string(NOM)).is_ok();
        // Un premier octet impair : coupé dans le Gestionnaire des tâches.
        let coupe = CURRENT_USER.open(PERMIS).and_then(|k| k.get_value(NOM)).is_ok_and(|v| v.first().is_some_and(|o| o & 1 == 1));
        la && !coupe
    }

    pub fn montrer(dossier: &Path) -> Result<()> {
        std::process::Command::new("explorer.exe").arg(dossier).spawn()?;
        Ok(())
    }

    pub fn prevenir(message: &str) {
        unsafe {
            MessageBoxW(None, &HSTRING::from(message), w!("Carnet"), MB_OK | MB_ICONERROR);
        }
    }

    /// Une image que le livre ne sait pas lire devient une image ordinaire, dans le bon sens et avec ses vraies couleurs.
    pub fn convertir(image: &[u8]) -> Result<Vec<u8>> {
        const PLUS_GRAND: u32 = 4096;
        let flux = InMemoryRandomAccessStream::new()?;
        let e = DataWriter::CreateDataWriter(&flux)?;
        e.WriteBytes(image)?;
        e.StoreAsync()?.join()?;
        e.DetachStream()?;
        flux.Seek(0)?;
        let d = BitmapDecoder::CreateAsync(&flux)?.join().context("image inconnue")?;
        let (l, h) = (d.PixelWidth()?, d.PixelHeight()?);
        let t = BitmapTransform::new()?;
        let k = PLUS_GRAND as f64 / l.max(h).max(1) as f64;
        if k < 1. {
            t.SetScaledWidth((l as f64 * k).round() as u32)?;
            t.SetScaledHeight((h as f64 * k).round() as u32)?;
            t.SetInterpolationMode(BitmapInterpolationMode::Fant)?;
        }
        let b = d.GetSoftwareBitmapTransformedAsync(BitmapPixelFormat::Bgra8, BitmapAlphaMode::Straight, &t, ExifOrientationMode::RespectExifOrientation, ColorManagementMode::ColorManageToSRgb)?.join().context("image illisible")?;
        let sortie = InMemoryRandomAccessStream::new()?;
        let e = BitmapEncoder::CreateAsync(BitmapEncoder::PngEncoderId()?, &sortie)?.join()?;
        e.SetSoftwareBitmap(&b)?;
        e.FlushAsync()?.join()?;
        let n = sortie.Size()? as u32;
        let r = DataReader::CreateDataReader(&sortie.GetInputStreamAt(0)?)?;
        r.LoadAsync(n)?.join()?;
        let mut v = vec![0; n as usize];
        r.ReadBytes(&mut v)?;
        Ok(v)
    }

    /* ---- Internet, seulement pour les mises à jour ---- */

    struct Prise(*mut core::ffi::c_void);
    impl Drop for Prise {
        fn drop(&mut self) {
            unsafe {
                let _ = WinHttpCloseHandle(self.0);
            }
        }
    }
    fn prise(h: *mut core::ffi::c_void) -> Result<Prise> {
        if h.is_null() {
            return Err(windows::core::Error::from_thread()).context("internet est injoignable");
        }
        Ok(Prise(h))
    }

    /// Lit une adresse en « https ». Rien n'est envoyé d'autre que la demande.
    pub fn lire_adresse(url: &str, au_plus: usize) -> Result<Vec<u8>> {
        let (hote, chemin) = url.strip_prefix("https://").and_then(|u| u.split_once('/')).context("adresse inattendue")?;
        let (hote, chemin) = (HSTRING::from(hote), HSTRING::from(format!("/{chemin}")));
        unsafe {
            let s = prise(WinHttpOpen(w!("Carnet"), WINHTTP_ACCESS_TYPE_AUTOMATIC_PROXY, PCWSTR::null(), PCWSTR::null(), 0))?;
            WinHttpSetTimeouts(s.0, 10_000, 10_000, 15_000, 30_000)?;
            let c = prise(WinHttpConnect(s.0, &hote, 443, 0))?;
            let r = prise(WinHttpOpenRequest(c.0, w!("GET"), &chemin, PCWSTR::null(), PCWSTR::null(), std::ptr::null(), WINHTTP_FLAG_SECURE))?;
            WinHttpSendRequest(r.0, None, None, 0, 0, 0)?;
            WinHttpReceiveResponse(r.0, std::ptr::null_mut())?;
            let (mut code, mut n) = (0u32, 4u32);
            WinHttpQueryHeaders(r.0, WINHTTP_QUERY_STATUS_CODE | WINHTTP_QUERY_FLAG_NUMBER, PCWSTR::null(), Some(&mut code as *mut _ as *mut _), &mut n, std::ptr::null_mut())?;
            if code != 200 {
                bail!("réponse {code}");
            }
            let (mut tout, mut b) = (vec![], vec![0u8; 64 * 1024]);
            loop {
                let mut lu = 0u32;
                WinHttpReadData(r.0, b.as_mut_ptr() as *mut _, b.len() as u32, &mut lu)?;
                if lu == 0 {
                    return Ok(tout);
                }
                tout.extend_from_slice(&b[..lu as usize]);
                if tout.len() > au_plus {
                    bail!("fichier trop gros");
                }
            }
        }
    }
}
