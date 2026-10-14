/** Every source book the app draws content from; ids are used in each entry's `source.book`. */
export const BOOKS = {
  core: "The One Ring Core Rules",
  "loremaster-screen": "Loremaster Screen",
  strider: "Strider Mode",
  errata: "Errata and FAQ",
  rivendell: "Rivendell",
  moria: "Moria: Through the Doors of Durin",
  "three-rings": "Realms of the Three Rings",
  wilderland: "Peoples of Wilderland",
  "white-wizard": "Hands of the White Wizard",
  ruins: "Ruins of the Lost Realm",
  "lone-lands": "Tales from the Lone-Lands",
  "hobbit-tales": "Hobbit Tales",
  lifepath: "Character Lifepaths",
  "treasure-index": "Magical Treasure Index",
  "starter-set": "Starter Set",
} as const;

export type BookId = keyof typeof BOOKS;
export const BOOK_IDS = Object.keys(BOOKS) as BookId[];
