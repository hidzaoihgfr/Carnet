//! Ce que le carnet garde, et comment : les pages, les images, les copies de secours, et de quoi tout ressortir en simples fichiers.
pub mod copie;
pub mod depot;
pub mod maj;
pub mod texte;

pub use depot::{Depot, Page};
