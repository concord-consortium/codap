// PROTOTYPE (never merged): content for the CODAP intro dialog.
//
// Source: the "Things to include on the opening modal/dialog for CODAP" tab of the intro-screens Google Doc.
// Every item the doc lists is here, in the doc's order. Items the doc marks "??" (not yet decided) have
// `proposed: true`. Slots with nothing chosen yet are `kind: "coming-soon"`: they look and act exactly like the
// other cards (enabled, hover, focus, click) -- clicking one just doesn't go anywhere (Mike, 12/18).
//
// Descriptions: where the content designer wrote one (in the ChatGPT tab of the same doc) it is used as is.
// The rest are drafted from the example document itself or from the plugin's own Plugins-menu description,
// and are marked `draftDescription: true` so content design can find them.

export type IntroCategoryId =
  "getting-started" | "data-on-maps" | "statistics-math" | "science-simulations" | "extending-codap"

export type IntroItemKind = "document" | "plugin" | "coming-soon"

export interface IIntroItem {
  title: string
  description?: string
  kind: IntroItemKind
  // document: file name under codap-resources/example-documents/documents/
  file?: string
  // plugin: the plugin's title in the Plugins menu (src/components/tool-shelf/standard-plugins.json)
  plugin?: string
  // marked "??" in the doc: someone suggested it, but it isn't decided. Kept as a record only -- the dialog no
  // longer shows a "Proposed" chip (Mike, 12/18), nor a "Plugin" chip.
  proposed?: boolean
  draftDescription?: boolean
}

export interface IIntroCategory {
  id: IntroCategoryId
  title: string
  description: string
  items: IIntroItem[]
  // Getting Started only: the doc's "Go to help!"
  helpLink?: boolean
  // the "See more" card's search on the CODAP Resource Database (Mike chose keywords, 12/20). Counts are that
  // page's matches on 12/20. Getting Started and Extending CODAP have none (the page has no tutorials and no
  // plugins), so their card opens the full, unfiltered database (Mike, 12/20).
  seeMoreKeyword?: string
}

export const kIntroCategories: IIntroCategory[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    description: "New to CODAP? Start here.",
    helpLink: true,
    items: [
      { title: "Getting started with CODAP", description: "Learn to do basic CODAP tasks",
        kind: "document", file: "get_started.codap" },
      { title: "Getting started with CODAP 2", description: "Make graphs in CODAP",
        kind: "document", file: "get_started_2.codap" },
      { title: "Mammals", description: "Dataset of 27 mammals, including lifespan, mass, habitat, and more",
        kind: "document", file: "mammals.codap" },
      { title: "Roller Coasters", description: "Dataset of 157 roller coasters in the U.S.",
        kind: "document", file: "rollercoasters.codap" },
      // combined title, no Proposed tag (Mike, 12/18)
      { title: "Importing data: Bring your own data into CODAP", description: "A short description is coming soon",
        kind: "coming-soon" }
    ]
  },
  {
    id: "data-on-maps",
    title: "Data on Maps",
    description: "Data you can see on a map.",
    seeMoreKeyword: "map maps", // 4 documents
    items: [
      { title: "Four Seals", description: "Track four elephant seals as they travel through the ocean",
        kind: "document", file: "four-seals.codap", draftDescription: true },
      // the doc: "Map Data (needs a better name)"
      { title: "Map Data", description: "Population and education data for each U.S. state, on a map",
        kind: "document", file: "statesneducation.codap", draftDescription: true },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" }
    ]
  },
  {
    id: "statistics-math",
    title: "Statistics/Math",
    description: "Sampling, randomness, and testing ideas with data.",
    seeMoreKeyword: "math", // 33 documents: the Math subject
    items: [
      { title: "Duck Pond", description: "Run sampling experiments and graph how many prizes players win",
        kind: "document", file: "duckpond.codap", draftDescription: true },
      // the doc: "?? Something with scrambler (hypothesis testing)" -- no such document yet, so it opens the plugin
      { title: "Scrambler", description: "Test hypotheses by randomly varying an attribute.",
        kind: "plugin", plugin: "Scrambler", proposed: true, draftDescription: true },
      { title: "Testimate", description: "Test hypotheses using classical inferential methods.",
        kind: "plugin", plugin: "Testimate", proposed: true, draftDescription: true },
      { title: "Transformers", description: "Transform datasets with a collection of powerful tools",
        kind: "plugin", plugin: "Transformers", proposed: true, draftDescription: true }
    ]
  },
  {
    id: "science-simulations",
    title: "Science Simulations",
    description: "Explore data that comes from a model.",
    seeMoreKeyword: "science", // 60 documents: the Science subject
    items: [
      { title: "Parachute Model",
        description: "Explore factors that affect terminal velocity by exploring data from a simulation of a " +
          "parachute jumper",
        kind: "document", file: "parachute.codap" },
      { title: "PhET Projectile Data Lab",
        description: "Design experiments using a PhET simulation to launch projectiles, then explore the data",
        kind: "document", file: "phet-projectile-data-lab.codap" },
      // no documents or plugins exist for these yet (Mike, 12/20), so they go nowhere when clicked
      { title: "NetLogoWeb", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Biology Lab", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Chemistry Lab", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Earth Science Lab", description: "A short description is coming soon", kind: "coming-soon" }
    ]
  },
  {
    id: "extending-codap",
    title: "Extending CODAP",
    description: "Add-ons that bring in data or new tools.",
    items: [
      { title: "Microdata Portal", description: "Investigate populations from the US census at the individual level.",
        kind: "plugin", plugin: "Microdata Portal", proposed: true, draftDescription: true },
      // the doc: "?? NASA Weather" -- CODAP has "NASA: Earth, Air, and Water" and "NOAA Weather"; the NASA one for now
      { title: "NASA: Earth, Air, and Water", description: "Get global data from NASA",
        kind: "plugin", plugin: "NASA: Earth, Air, and Water", proposed: true, draftDescription: true },
      { title: "Story Builder", description: "Create a narrative of your investigation",
        kind: "plugin", plugin: "Story Builder", proposed: true, draftDescription: true },
      { title: "Choosy", description: "Organize and simplify datasets, especially those with many attributes.",
        kind: "plugin", plugin: "Choosy", proposed: true, draftDescription: true },
      { title: "Simmer", description: "Create block programmed simulations that generate data.",
        kind: "plugin", plugin: "Simmer", draftDescription: true },
      // added by Mike, 12/20; description is CODAP's own Plugins-menu text
      { title: "Sonify", description: "Listen to your data",
        kind: "plugin", plugin: "Sonify", draftDescription: true }
    ]
  }
]

export const kIntroHelpUrl = "https://codap.concord.org/help"

// "See more" card (story description, Mike 12/20): opens the CODAP Resource Database (so named on the card,
// Mike 12/21) in a new tab. That page reads nothing from its URL today, so ?keyword= does nothing until someone
// adds that to its listing.js (repo concord-consortium/codap-data): on load, put the param in #keyword and run
// its search.
// Its search is an OR of whole words over each document's title, description, tags and subject category.
export const kIntroResourceDatabaseUrl = "https://concord-consortium.github.io/codap-data/"
export function introSeeMoreUrl(keyword?: string) {
  return keyword ? `${kIntroResourceDatabaseUrl}?keyword=${encodeURIComponent(keyword)}` : kIntroResourceDatabaseUrl
}
// shown on two lines in the prototype panel (top right of the window)
export const kIntroPrototypeVersion = "Intro Screens v0.1"
export const kIntroPrototypeUpdated = "12/21/26"
