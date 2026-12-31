//! Les dates en français, et des noms de fichiers que Windows accepte.
use chrono::{DateTime, Datelike, Local, NaiveDate};

const MOIS: [&str; 12] = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/// « 1er juillet 2026 ».
pub fn jour(d: NaiveDate) -> String {
    format!("{}{} {} {}", d.day(), if d.day() == 1 { "er" } else { "" }, MOIS[d.month0() as usize], d.year())
}

/// Le jour d'une date écrite par le livre (« 2026-07-01T18:12:00.000Z »), à l'heure d'ici.
pub fn date(iso: &str) -> Option<NaiveDate> {
    DateTime::parse_from_rfc3339(iso).ok().map(|d| d.with_timezone(&Local).date_naive())
}

/// Un nom de fichier lisible, que Windows accepte partout.
pub fn nom_de_fichier(titre: &str) -> String {
    let propre: String = titre.chars().map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { ' ' } else { c }).collect();
    let mut s = String::new();
    for m in propre.split_whitespace() {
        if s.chars().count() + m.chars().count() > 69 {
            if s.is_empty() {
                s = m.chars().take(70).collect();
            }
            break;
        }
        if !s.is_empty() {
            s.push(' ');
        }
        s.push_str(m);
    }
    let s = s.trim_matches(|c: char| c == '.' || c.is_whitespace()).to_string();
    let base = s.split('.').next().unwrap_or("").trim().to_uppercase();
    let reserve = matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL") || (base.len() == 4 && (base.starts_with("COM") || base.starts_with("LPT")) && base.ends_with(|c: char| c.is_ascii_digit()));
    match s.is_empty() {
        true => "Sans titre".into(),
        false if reserve => format!("{s} -"),
        false => s,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dates() {
        assert_eq!(jour(NaiveDate::from_ymd_opt(2026, 7, 1).unwrap()), "1er juillet 2026");
        assert_eq!(jour(NaiveDate::from_ymd_opt(2026, 12, 31).unwrap()), "31 décembre 2026");
        assert!(date("2026-07-01T12:12:00.000Z").is_some() && date("hier").is_none());
    }

    #[test]
    fn noms() {
        assert_eq!(nom_de_fichier("Et si… ? « un / deux »"), "Et si… « un deux »");
        assert_eq!(nom_de_fichier("  ...  "), "Sans titre");
        assert_eq!(nom_de_fichier("nul"), "nul -");
        assert_eq!(nom_de_fichier("com1.txt"), "com1.txt -");
        assert_eq!(nom_de_fichier("Fin."), "Fin");
        assert!(nom_de_fichier(&"mot ".repeat(60)).chars().count() <= 70);
        assert_eq!(nom_de_fichier(&"a".repeat(200)).chars().count(), 70);
    }
}
