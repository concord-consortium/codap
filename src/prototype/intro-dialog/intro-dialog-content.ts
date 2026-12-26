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
  "getting-started" | "data-on-maps" | "statistics-math" | "science-simulations" | "extending-codap" |
  "partner-1" | "partner-2"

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
  // the "See more" card's search on the CODAP Resource Database (Mike chose keywords, 12/20). Counts are that
  // page's matches on 12/20. Getting Started and Extending CODAP have none (the page has no tutorials and no
  // plugins), so their card opens the full, unfiltered database (Mike, 12/20).
  seeMoreKeyword?: string
  // PROTOTYPE (partner tabs): the cards' stand-in image colors, one per card
  standInColors?: string[]
}

export const kIntroCategories: IIntroCategory[] = [
  {
    id: "getting-started",
    title: "Getting Started",
    description: "New to CODAP? Start here",
    items: [
      // description: the tutorial's own tasks (Mike, 12/23; was "Learn to do basic CODAP tasks")
      { title: "Getting started tutorial 1",
        description: "Learn basic tasks like dragging in data, making a graph, and adding attributes",
        kind: "document", file: "get_started.codap" },
      // description: the tutorial's own tasks, 3 lines on the card (Mike, 12/23; was "Make graphs in CODAP")
      { title: "Getting started tutorial 2",
        description: "Learn to make a scatterplot, select and hide points, rescale it, and add a legend",
        kind: "document", file: "get_started_2.codap" },
      // the document opens with a table, three graphs and a guide; 3 lines on the card (Mike, 12/23; was "Dataset of
      // 27 mammals, including lifespan, mass, habitat, and more")
      { title: "Mammals",
        description: "Take a look at data on 27 mammals and see what you can learn from the graphs",
        kind: "document", file: "mammals.codap" },
      // 157 coasters across 32 states, with speed, height, drop, inversions and more; 3 lines on the card (Mike, 12/23;
      // was "Dataset of 157 roller coasters in the U.S.")
      { title: "Roller Coasters",
        description: "Explore data on 157 U.S. roller coasters to find out which are fastest and tallest",
        kind: "document", file: "rollercoasters.codap" },
      // was "Importing data: Bring your own data into CODAP" (Mike, 12/18); split into a title and a 3-line
      // description (Mike, 12/23)
      { title: "Importing data",
        description: "Bring your own data into CODAP and discover the stories your data has to tell",
        kind: "coming-soon" },
      // every tab has 6 cards before "See more" (Mike, 12/23): placeholders fill the rest
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" }
    ]
  },
  {
    id: "data-on-maps",
    title: "Data on Maps",
    description: "Data you can see on a map",
    seeMoreKeyword: "map maps", // 4 documents
    items: [
      // the seals' tracks run across the North Pacific (longitude -165 to -115) with dives to ~900 m; the document
      // opens with a table, map, graph and guide text; 3 lines on the card (Mike, 12/23; was "Track four elephant
      // seals as they travel through the ocean")
      { title: "Four Seals",
        description: "Follow four elephant seals across the Pacific and see how deep they dive and how far they swim",
        kind: "document", file: "four-seals.codap", draftDescription: true },
      // the doc: "Map Data (needs a better name)"
      // 49 states: years of schooling, education levels, population by sex; opens with a table, map and guide;
      // 3 lines on the card (Mike, 12/23; was "Population and education data for each U.S. state, on a map")
      { title: "Map Data",
        description: "Color a map of U.S. states by education and population and discover how the states compare",
        kind: "document", file: "statesneducation.codap", draftDescription: true },
      // every tab has 6 cards before "See more" (Mike, 12/23): placeholders fill the rest
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" }
    ]
  },
  {
    id: "statistics-math",
    title: "Statistics/Math",
    description: "Sampling, randomness, and testing ideas with data",
    seeMoreKeyword: "math", // 33 documents: the Math subject
    items: [
      // a Sampler models a carnival game: 100 ducks, 20 winners, each player picks 3 (the guide, ESTEEM); 3 lines
      // on the card (Mike, 12/23; was "Run sampling experiments and graph how many prizes players win")
      { title: "Duck Pond",
        description: "Run a carnival duck pond game over and over and discover how likely players will win a prize",
        kind: "document", file: "duckpond.codap", draftDescription: true },
      // the doc: "?? Something with scrambler (hypothesis testing)" -- no such document yet, so it opens the plugin
      { title: "Scrambler", description: "Test hypotheses by randomly varying an attribute",
        kind: "plugin", plugin: "Scrambler", proposed: true, draftDescription: true },
      { title: "Testimate", description: "Test hypotheses using classical inferential methods",
        kind: "plugin", plugin: "Testimate", proposed: true, draftDescription: true },
      { title: "Transformers", description: "Transform datasets with a collection of powerful tools",
        kind: "plugin", plugin: "Transformers", proposed: true, draftDescription: true },
      // every tab has 6 cards before "See more" (Mike, 12/23): placeholders fill the rest
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" },
      { title: "Example to be determined", description: "A short description is coming soon", kind: "coming-soon" }
    ]
  },
  {
    id: "science-simulations",
    title: "Science Simulations",
    description: "Explore data that comes from a model",
    seeMoreKeyword: "science", // 60 documents: the Science subject
    items: [
      // the simulation varies the jumper's mass and the parachute's size and records time, distance and velocity;
      // 3 lines on the card (Mike, 12/23; was the content designer's "Explore factors that affect terminal velocity
      // by exploring data from a simulation of a parachuter")
      { title: "Parachute Model",
        description: "Drop a simulated parachuter with different masses and parachute sizes and see how fast they fall",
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
    description: "Plugins that bring in data or new tools", // CODAP's term (Mike, 12/23; was "Add-ons")
    items: [
      { title: "Microdata Portal", description: "Investigate populations from the US census at the individual level",
        kind: "plugin", plugin: "Microdata Portal", proposed: true, draftDescription: true },
      // the doc: "?? NASA Weather" -- CODAP has "NASA: Earth, Air, and Water" and "NOAA Weather"; the NASA one for now
      { title: "NASA: Earth, Air, and Water", description: "Get global data from NASA",
        kind: "plugin", plugin: "NASA: Earth, Air, and Water", proposed: true, draftDescription: true },
      { title: "Story Builder", description: "Create a narrative of your investigation",
        kind: "plugin", plugin: "Story Builder", proposed: true, draftDescription: true },
      { title: "Choosy", description: "Organize and simplify datasets, especially those with many attributes",
        kind: "plugin", plugin: "Choosy", proposed: true, draftDescription: true },
      { title: "Simmer", description: "Create block programmed simulations that generate data",
        kind: "plugin", plugin: "Simmer", draftDescription: true },
      // added by Mike, 12/20; description is CODAP's own Plugins-menu text
      { title: "Sonify", description: "Listen to your data",
        kind: "plugin", plugin: "Sonify", draftDescription: true }
    ]
  }
]

// PROTOTYPE (Mike, 12/25): a partner's own tabs, below ours, shown only with the prototype panel's "Partner logo and
// examples" switch on. Placeholder cards; each tab's stand-in images are one color family (cool, then warm), a
// different hue per card.
// Card titles: "Partner Example 1: A" to "Partner Example 1: F", the tab's number and a letter (Mike, 12/25).
// count: how many cards the tab shows, A onward (Partner Examples 2 shows 3, Mike 12/26, to see a short tab)
function partnerItems(tab: number, count = 6): IIntroItem[] {
  return ["A", "B", "C", "D", "E", "F"].slice(0, count).map(letter =>
    ({ title: `Partner Example ${tab}: ${letter}`, description: "A short description is coming soon",
      kind: "coming-soon" }))
}
export const kIntroPartnerCategories: IIntroCategory[] = [
  {
    id: "partner-1",
    title: "Partner Examples 1",
    description: "Examples from our partner",
    items: partnerItems(1),
    standInColors: [150, 175, 195, 215, 235, 260].map(h => `hsl(${h} 55% 78%)`)
  },
  {
    id: "partner-2",
    title: "Partner Examples 2",
    description: "More examples from our partner",
    items: partnerItems(2, 3),
    standInColors: [5, 25, 45, 290, 315, 340].map(h => `hsl(${h} 60% 80%)`)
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
export const kIntroPrototypeVersion = "Intro Screens v0.6"
export const kIntroPrototypeUpdated = "12/26/26"
