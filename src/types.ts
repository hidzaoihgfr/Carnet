export type Genre = 'moment' | 'citation' | 'histoire' | 'idee' | 'note';
export type Heure = 'aube' | 'jour' | 'orage' | 'couchant' | 'nuit';

export interface Photo {
  /** Nom des fichiers dans le dossier « images ». */
  id: string;
  /** Hauteur divisée par largeur. */
  r: number;
}

export interface Ajout { t: string; quand: string }
export interface Chapitre { t: string; b: string }

/** Une page du carnet. Les champs absents ne sont pas écrits. */
export interface Souvenir {
  id: string;
  k: Genre;
  /** Titre, tel qu'il a été écrit (souvent vide : les premiers mots le remplacent). */
  t: string;
  /** Le texte, une ligne par paragraphe. Une histoire a ses chapitres à la place. */
  b: string;
  chap?: Chapitre[];
  /** Quand il a été gardé. */
  quand: string;
  /** « fin août », « un dimanche » : quand c'était, si ce n'est pas ce jour-là. */
  d?: string;
  /** Ce que ça sentait. */
  s?: string;
  auteur?: string;
  source?: string;
  /** Une gravure du livre, ou une image à soi. */
  img?: string;
  photo?: Photo;
  /** Le ciel de l'heure, pour une note. */
  ciel?: Heure;
  plus?: Ajout[];
  /** Sa place sur le tableau : page, puis position et largeur en rem. */
  p?: number;
  x?: number;
  y?: number;
  w?: number;
  z?: number;
  rot?: number;
  /** L'ornement d'une idée : l'encrier, une fois par double page, sinon un simple filet. */
  orn?: 'encrier' | 'filet';
  /** Nombre de feuillets de sa page ouverte. */
  nf?: number;
  /** Jour où la page a été arrachée. */
  arrache?: string;
}

export interface Carnet {
  version: 1;
  /** Jour où le carnet a été commencé. */
  cree: string;
  /** « Ce carnet appartient à… » */
  a?: string;
  /** Les noms donnés aux pages du tableau. */
  noms?: Record<string, string>;
  souvenirs: Souvenir[];
}

export interface Brouillon {
  k: Genre;
  t: string;
  d: string;
  s: string;
  b: string;
  auteur: string;
  source: string;
  img: string;
  photo?: Photo;
}

export interface Reglages {
  /** « Alt+N », ou vide. */
  raccourci: string;
  /** Vrai si le raccourci répond. */
  repond: boolean;
  demarrage: boolean;
  version: string;
}

/** Ce que montre une double page. */
export type Vue =
  | { k: 'titre' }
  | { k: 'table'; f: number; cherche?: boolean }
  | { k: 'mur'; n: number; neuf?: string }
  | { k: 'ouvert'; id: string; f: number; ecrire?: boolean }
  | { k: 'neuf'; id?: string };
