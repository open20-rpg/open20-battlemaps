import { type PropValues } from "../rooms/recipe"

/** What dungeons are made of. Names are the pack's; anything it lacks is left out. */

/** A recipe that may come up, with the properties that suit the place. */
export interface RoomChoice {
  id: string
  props?: PropValues[]
  /** Keeps the floor of its recipe (wood in a barracks) instead of the dungeon's. */
  ownFloor?: boolean
  weight?: number
}

export interface DungeonTheme {
  wall: string
  floor: string
  /** The floor of the rooms that matter. */
  fineFloor: string
  hallFloor: string
  stairs: string
  doors: { single: string[]; double: string[]; arch: string; wideArch: string; secret: string }
  rock: { far: string; mid: string; near: string }
  ambient: string
  torch: { item: string; color: string }
  /** Small things found along corridors. */
  litter: string[]
  /** On the rock outside. */
  rubble: string[]
  /** What grows further out, for places that aren't underground. */
  trees?: string[]
  /** At dead ends. */
  finds: string[]
  entrance: RoomChoice[]
  common: RoomChoice[]
  treasure: RoomChoice[]
  boss: RoomChoice[]
}

const variants = (...ids: string[]): PropValues[] => ids.map((variant) => ({ variant }))

const FINDS = [
  "Dungeon/Skeleton",
  "Essentials/Chest",
  "Tavern and Treasure/Iron-bound Chest",
  "Dungeon/Pit Trap",
  "Cave and Ruins/Large Collapsed Wall",
  "Stone and Fountains/Statue",
]
const ROCKS = [
  "Cave and Ruins/Large Rock Formation",
  "Cave and Ruins/Rock Formation",
  "Cave and Ruins/Stalagmite Cluster",
  "Variants/Rock Cluster",
]
const LITTER = [
  "Cave and Ruins/Rubble Small",
  "Dungeon/Skull Pile",
  "Cave and Ruins/Cracked Tiles",
  "Magic and Alchemy/Bones",
  "Cave and Ruins/Broken Pottery",
  "Shading and Foliage/Ground Cracks 2",
  "Cave and Ruins/Debris Puddle",
  "Essentials/Crate",
  "Essentials/Barrel",
]

const TORCH = { item: "Cave and Ruins/Wall Torch", color: "#ffb060" }

export const DUNGEON_THEMES: Record<string, DungeonTheme> = {
  classic: {
    wall: "Grey Stone Wall",
    floor: "Dungeon Stone",
    fineFloor: "Grey Flagstones",
    hallFloor: "Rough Stone",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Banded Door", "Studded Door", "Dark Wooden Door"],
      double: ["Studded Double Door", "Oak Double Door"],
      arch: "Stone Arch",
      wideArch: "Wide Stone Arch",
      secret: "Secret Door",
    },
    rock: { far: "Shadow Ground", mid: "Granite Ground", near: "Rocky Ground" },
    ambient: "#8f8c99",
    torch: TORCH,
    litter: LITTER,
    rubble: ROCKS,
    finds: FINDS,
    entrance: [{ id: "guard-post", props: [{ variant: "red", roof: false }] }],
    common: [
      { id: "barracks", props: [{ variant: "red", roof: false, windows: false }] },
      { id: "armory", props: variants("red") },
      { id: "dungeon-storage", props: variants("cellar", "store"), weight: 1.3 },
      { id: "torture-chamber", props: variants("stone", "dark") },
      { id: "castle-kitchen", props: variants("stone") },
      { id: "puzzle-room", props: variants("stone") },
      { id: "alchemy-lab", props: variants("green", "crimson") },
      { id: "wine-cellar", props: variants("stone", "vault") },
      { id: "crypt", props: variants("stone") },
      { id: "war-room", props: [{ variant: "red", windows: false }] },
      { id: "library", props: [{ variant: "dark", windows: false }] },
      { id: "ritual-chamber", props: [{ variant: "blood", round: false }] },
      { id: "bandit-hideout", props: variants("cellar") },
    ],
    treasure: [{ id: "treasury", props: variants("royal") }],
    boss: [
      { id: "throne-room", props: [{ variant: "red", windows: false }] },
      { id: "necromancer-lair", props: variants("violet", "green") },
      { id: "arena", props: [{ variant: "beast" }], weight: 0.6 },
    ],
  },
  tomb: {
    wall: "Dark Ashlar Wall",
    floor: "Granite Slabs",
    fineFloor: "Slate Slabs",
    hallFloor: "Granite Slabs",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Pivot Stone Door", "Bronze Rivet Door"],
      double: ["Bronze Double Door", "Temple Double Door"],
      arch: "Pointed Stone Arch",
      wideArch: "Wide Stone Arch",
      secret: "Dark Secret Door",
    },
    rock: { far: "Shadow Ground", mid: "Basalt Ground", near: "Cave Dirt" },
    ambient: "#848598",
    torch: { item: "Stone and Fountains/Stone Brazier", color: "#ffbe78" },
    litter: [
      "Dungeon/Skull Pile",
      "Magic and Alchemy/Bones",
      "Pots and Vases/Broken Pot",
      "Cave and Ruins/Cracked Tiles",
      "Shops and Graveyard/Bone Scatter",
      "Cave and Ruins/Melted Candles",
      "Storage and Kitchen/Urn",
      "Shops and Graveyard/Bone Scatter 2",
    ],
    rubble: ROCKS,
    finds: [
      "Stone and Fountains/Sarcophagus",
      "Shops and Graveyard/Open Coffin",
      "Dungeon/Skeleton",
      "Stone and Fountains/Statue",
      "Dungeon/Spike Trap",
    ],
    entrance: [
      { id: "chapel", props: [{ variant: "dark", roof: false, windows: false }] },
      { id: "crypt", props: variants("stone") },
    ],
    common: [
      { id: "crypt", props: variants("stone", "noble"), weight: 2 },
      { id: "ossuary", props: variants("old", "sacred"), weight: 1.4 },
      { id: "ritual-chamber", props: [{ variant: "blood", round: false }] },
      { id: "puzzle-room", props: variants("stone") },
      { id: "chapel", props: [{ variant: "dark", roof: false, windows: false }] },
      { id: "dungeon-storage", props: variants("ruined") },
      { id: "trap-corridor", props: variants("dark") },
    ],
    treasure: [{ id: "treasury", props: variants("cursed", "royal") }],
    boss: [
      { id: "necromancer-lair", props: variants("green", "violet") },
      { id: "sun-temple", props: [{ variant: "moon", roof: false }] },
    ],
  },
  ruins: {
    wall: "Mossy Stone Wall",
    floor: "Mossy Flagstones",
    fineFloor: "Mossy Flagstones",
    hallFloor: "Broken Mossy Flagstones",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Weathered Plank Door", "Broken Door"],
      double: ["Wide Stone Arch"],
      arch: "Broken Arch",
      wideArch: "Wide Stone Arch",
      secret: "Secret Door",
    },
    rock: { far: "Forest Floor", mid: "Deep Green Grass", near: "Mossy Stones Ground" },
    ambient: "#b9bdb4",
    torch: { item: "Cave and Ruins/Glowing Moss", color: "#bfe08a" },
    litter: [
      "Cave and Ruins/Overgrown Rubble",
      "Nature/Fern",
      "Nature/Grass Tuft",
      "Cave and Ruins/Rubble Small",
      "Nature/Brown Mushrooms",
      "Nature/Dry Leaves",
      "Cave and Ruins/Root Tangle",
      "Variants/Clover 2",
      "Stone and Fountains/Mossy Boulder",
    ],
    rubble: [
      "Essentials/Bush",
      "Variants/Dark Bush",
      "Stone and Fountains/Mossy Boulder",
      "Nature/Fern",
      "Variants/Oak Sapling",
    ],
    trees: [
      "Trees/Oak Tree",
      "Trees/Forest Tree",
      "Variants/Oak Tree (Large)",
      "Trees/Wide Oak",
      "Variants/Oak Tree (Small)",
      "Variants/Forest Tree (Large)",
    ],
    finds: [
      "Cave and Ruins/Large Collapsed Wall",
      "Stone and Fountains/Broken Pillar",
      "Dungeon/Skeleton",
      "Essentials/Chest",
      "Stone and Fountains/Statue",
    ],
    entrance: [{ id: "ruins", props: [{ variant: "forest", decay: 1 }] }],
    common: [
      { id: "ruins", props: [{ variant: "forest" }], weight: 1.6 },
      { id: "crypt", props: variants("ruined") },
      { id: "dungeon-storage", props: variants("ruined") },
      { id: "puzzle-room", props: variants("moss") },
      { id: "ritual-chamber", props: [{ variant: "nature", round: false }] },
      { id: "bandit-hideout", props: variants("ruin") },
      { id: "torture-chamber", props: variants("mossy") },
      { id: "alchemy-lab", props: variants("green") },
    ],
    treasure: [{ id: "treasury", props: variants("cursed") }],
    boss: [
      { id: "portal-chamber", props: variants("green") },
      { id: "ritual-chamber", props: [{ variant: "nature", round: false }] },
    ],
  },
  prison: {
    wall: "Large Grey Blocks",
    floor: "Large Flagstones",
    fineFloor: "Grey Flagstones",
    hallFloor: "Large Flagstones",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Iron Door", "Cell Door", "Iron Rivet Door"],
      double: ["Iron Double Door", "Portcullis"],
      arch: "Stone Arch",
      wideArch: "Raised Portcullis",
      secret: "Secret Door",
    },
    rock: { far: "Shadow Ground", mid: "Granite Ground", near: "Gravel" },
    ambient: "#8a8d99",
    torch: TORCH,
    litter: [
      "Dungeon/Straw Pile",
      "Dungeon/Ball and Chain",
      "Dungeon/Prisoner Bucket",
      "Dungeon/Blood Stain",
      "Cave and Ruins/Rubble Small",
      "Farm and Harbor/Rat",
      "Dungeon/Floor Grate",
      "Cave and Ruins/Cracked Tiles",
    ],
    rubble: ROCKS,
    finds: ["Dungeon/Skeleton", "Dungeon/Hanging Cage", "Dungeon/Prison Cot", "Dungeon/Pit Trap"],
    entrance: [{ id: "guard-post", props: [{ variant: "blue", roof: false }] }],
    common: [
      { id: "prison", props: variants("stone"), weight: 2.4 },
      { id: "torture-chamber", props: variants("stone") },
      { id: "guard-post", props: [{ variant: "blue", roof: false }] },
      { id: "barracks", props: [{ variant: "blue", roof: false, windows: false }] },
      { id: "dungeon-storage", props: variants("store") },
      { id: "armory", props: variants("blue") },
      { id: "castle-kitchen", props: variants("stone") },
    ],
    treasure: [{ id: "armory", props: variants("blue") }],
    boss: [
      { id: "arena", props: [{ variant: "blood" }] },
      { id: "torture-chamber", props: variants("dark") },
    ],
  },
  temple: {
    wall: "Sandstone Ashlar Wall",
    floor: "Sandstone Flagstones",
    fineFloor: "Sandstone Blocks",
    hallFloor: "Sandstone Flagstones",
    stairs: "Sandstone Blocks",
    doors: {
      single: ["Temple Gold Door", "Pivot Stone Door"],
      double: ["Temple Double Door", "Gilded Spear Gate"],
      arch: "Sandstone Arch",
      wideArch: "Wide Brick Arch",
      secret: "Sandstone Secret Door",
    },
    rock: { far: "Desert Dunes", mid: "Sand", near: "Sandstone Ground" },
    ambient: "#b3a593",
    torch: { item: "Stone and Fountains/Stone Brazier", color: "#ffc070" },
    litter: [
      "Pots and Vases/Broken Pot",
      "Storage and Kitchen/Amphora",
      "Storage and Kitchen/Urn",
      "Variants/Sandstone Cluster",
      "Cave and Ruins/Cracked Tiles",
      "Shops and Graveyard/Bone Scatter",
      "Temple/Offering Bowl",
    ],
    rubble: ["Variants/Sandstone Boulder", "Variants/Sandstone Cluster", "Variants/Flat Sandstone"],
    finds: [
      "Stone and Fountains/Sarcophagus",
      "Temple/Goddess Statue",
      "Dungeon/Spike Trap",
      "Tavern and Treasure/Ornate Chest",
    ],
    entrance: [{ id: "chapel", props: [{ variant: "light", roof: false, windows: false }] }],
    common: [
      { id: "crypt", props: variants("noble") },
      { id: "scriptorium", props: [{ variant: "monastic", windows: false }] },
      { id: "puzzle-room", props: variants("gold"), weight: 1.4 },
      { id: "infirmary", props: [{ variant: "temple", windows: false }] },
      { id: "chapel", props: [{ variant: "light", roof: false, windows: false }] },
      { id: "ossuary", props: variants("sacred") },
      { id: "dungeon-storage", props: variants("cellar") },
      { id: "bathroom", props: variants("marble") },
    ],
    treasure: [{ id: "treasury", props: variants("royal") }],
    boss: [{ id: "sun-temple", props: [{ variant: "sun", roof: false }] }],
  },
  dwarven: {
    wall: "Basalt Wall",
    floor: "Basalt Ashlar",
    fineFloor: "Granite Ashlar",
    hallFloor: "Basalt Ashlar",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Dwarven Stone Door", "Bronze Rivet Door"],
      double: ["Dwarven Double Door", "Bronze Double Door"],
      arch: "Dark Stone Arch",
      wideArch: "Wide Stone Arch",
      secret: "Dark Secret Door",
    },
    rock: { far: "Shadow Ground", mid: "Basalt Ground", near: "Slate Shards" },
    ambient: "#aaa4a8",
    torch: { item: "Cave and Ruins/Square Brazier", color: "#ffa850" },
    litter: [
      "Storage and Kitchen/Keg",
      "Cave and Ruins/Iron Ore Pile",
      "Cave and Ruins/Gold Ore Pile",
      "Workshop/Ingots",
      "Cave and Ruins/Rubble Small",
      "Essentials/Barrel",
      "Workshop/Pickaxe",
    ],
    rubble: ["Variants/Basalt Boulder", "Variants/Basalt Cluster", "Variants/Slate Cluster"],
    finds: [
      "Cave and Ruins/Minecart with Gold",
      "Stone and Fountains/Statue",
      "Essentials/Chest",
      "Cave and Ruins/Large Collapsed Wall",
    ],
    entrance: [{ id: "guard-post", props: [{ variant: "red", roof: false }] }],
    common: [
      { id: "smithy", props: [{ variant: "dwarven", roof: false }], weight: 1.5 },
      { id: "brewery", props: [{ variant: "dwarven", roof: false }], weight: 1.3 },
      { id: "barracks", props: [{ variant: "red", roof: false, windows: false }] },
      { id: "armory", props: variants("red") },
      { id: "banquet-hall", props: [{ variant: "red", windows: false }] },
      { id: "golem-workshop", props: variants("steel", "stone") },
      { id: "dungeon-storage", props: variants("store") },
      { id: "castle-kitchen", props: variants("stone") },
      { id: "crypt", props: variants("noble") },
    ],
    treasure: [{ id: "treasury", props: variants("dwarven") }],
    boss: [{ id: "throne-room", props: [{ variant: "red", windows: false }] }],
  },
  arcane: {
    wall: "Blue Stone Wall",
    floor: "Blue-Grey Flagstones",
    fineFloor: "Slate Slabs",
    hallFloor: "Blue-Grey Flagstones",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Ebony Panel Door", "Blue Painted Door"],
      double: ["Ebony Double Door", "Blue Double Door"],
      arch: "Blue Magic Doorway",
      wideArch: "Wide Stone Arch",
      secret: "Bookshelf Secret Door",
    },
    rock: { far: "Shadow Ground", mid: "Obsidian Field", near: "Slate Shards" },
    ambient: "#8c8fa8",
    torch: { item: "Cave and Ruins/Blue Orb Lamp", color: "#8fc4ff" },
    litter: [
      "Magic and Alchemy/Blue Crystals",
      "Tavern and Treasure/Book Pile",
      "Magic and Alchemy/Scroll Pile",
      "Cave and Ruins/Broken Pottery",
      "Tavern and Treasure/Scattered Books",
      "Magic and Alchemy/Candle Cluster",
    ],
    rubble: ["Cave and Ruins/Blue Crystal Formation", "Variants/Slate Cluster", ...ROCKS],
    finds: [
      "Magic and Alchemy/Teleport Circle",
      "Magic and Alchemy/Orb on Pedestal",
      "Stone and Fountains/Statue",
      "Tavern and Treasure/Mimic",
    ],
    entrance: [{ id: "study", props: [{ variant: "scholar", windows: false }] }],
    common: [
      { id: "wizard-lab", props: [{ variant: "blue", round: false }], weight: 1.3 },
      { id: "library", props: [{ variant: "dark", windows: false }], weight: 1.3 },
      { id: "alchemy-lab", props: variants("blue") },
      { id: "golem-workshop", props: variants("arcane") },
      { id: "scriptorium", props: [{ variant: "royal", windows: false }] },
      { id: "classroom", props: [{ variant: "magic", windows: false }] },
      { id: "study", props: [{ variant: "scholar", windows: false }] },
      { id: "observatory", props: [{ variant: "night", roof: false }] },
      { id: "ritual-chamber", props: [{ variant: "void", round: false }] },
    ],
    treasure: [{ id: "treasury", props: variants("cursed") }],
    boss: [{ id: "portal-chamber", props: variants("blue", "purple") }],
  },
  infernal: {
    wall: "Obsidian Wall",
    floor: "Basalt Ashlar",
    fineFloor: "Basalt Ashlar",
    hallFloor: "Basalt Ashlar",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Iron Rivet Door", "Ebony Plank Door"],
      double: ["Dark Portcullis", "Ebony Double Door"],
      arch: "Fire Magic Doorway",
      wideArch: "Wide Stone Arch",
      secret: "Dark Secret Door",
    },
    rock: { far: "Obsidian Field", mid: "Cooled Lava", near: "Volcanic Ash" },
    ambient: "#b8a0a0",
    torch: { item: "Cave and Ruins/Brazier", color: "#ff8a4a" },
    litter: [
      "Dungeon/Skull Pile",
      "Cave and Ruins/Ash Pile",
      "Cave and Ruins/Scorch Mark",
      "Dungeon/Blood Stain",
      "Magic and Alchemy/Bones",
      "Dungeon/Floor Chains",
    ],
    rubble: ["Variants/Basalt Boulder", "Variants/Jagged Basalt", "Variants/Basalt Cluster"],
    finds: [
      "Magic and Alchemy/Chalk Pentagram",
      "Dungeon/Hanging Cage",
      "Stone and Fountains/Sacrificial Altar",
      "Shops and Graveyard/Giant Ribcage",
    ],
    entrance: [{ id: "ossuary", props: variants("cursed") }],
    common: [
      { id: "ritual-chamber", props: [{ variant: "blood", round: false }], weight: 1.4 },
      { id: "torture-chamber", props: variants("dark"), weight: 1.3 },
      { id: "ossuary", props: variants("cursed") },
      { id: "crypt", props: variants("stone") },
      { id: "alchemy-lab", props: variants("crimson") },
      { id: "prison", props: variants("dark") },
      { id: "chapel", props: [{ variant: "dark", roof: false, windows: false }] },
      { id: "armory", props: variants("red") },
    ],
    treasure: [{ id: "treasury", props: variants("cursed") }],
    boss: [
      { id: "necromancer-lair", props: variants("blood") },
      { id: "arena", props: [{ variant: "blood" }] },
    ],
  },
  frozen: {
    wall: "Blue Ice Wall",
    floor: "Ice Floor",
    fineFloor: "Granite Slabs",
    hallFloor: "Ice Floor",
    stairs: "Limestone Slabs",
    doors: {
      single: ["Weathered Plank Door", "Iron Door"],
      double: ["Iron Double Door", "Studded Double Door"],
      arch: "Stone Arch",
      wideArch: "Wide Stone Arch",
      secret: "Secret Door",
    },
    rock: { far: "Snow", mid: "Icy Snow", near: "Frost" },
    trees: [
      "Variants/Snowy Pine",
      "Variants/Snowy Pine",
      "Variants/Blue Spruce",
      "Trees/Dead Tree",
    ],
    ambient: "#8f9bb8",
    torch: { item: "Cave and Ruins/Blue Fire Brazier Iron", color: "#9fd0ff" },
    litter: [
      "Cave and Ruins/White Crystal Formation",
      "Dungeon/Skeleton",
      "Cave and Ruins/Rubble Small",
      "Magic and Alchemy/Bones",
      "Essentials/Crate",
      "Magic and Alchemy/Blue Crystals",
    ],
    rubble: [
      "Cave and Ruins/White Crystal Formation",
      "Cave and Ruins/Blue Crystal Formation",
      "Variants/Rock (Pale)",
    ],
    finds: ["Dungeon/Skeleton", "Essentials/Chest", "Stone and Fountains/Statue"],
    entrance: [{ id: "guard-post", props: [{ variant: "blue", roof: false }] }],
    common: [
      { id: "crypt", props: variants("noble"), weight: 1.4 },
      { id: "dungeon-storage", props: variants("ruined", "store") },
      { id: "barracks", props: [{ variant: "blue", roof: false, windows: false }] },
      { id: "armory", props: variants("blue") },
      { id: "chapel", props: [{ variant: "light", roof: false, windows: false }] },
      { id: "alchemy-lab", props: variants("blue") },
      { id: "prison", props: variants("stone") },
      { id: "banquet-hall", props: [{ variant: "blue", windows: false }] },
    ],
    treasure: [{ id: "treasury", props: variants("royal") }],
    boss: [
      { id: "throne-room", props: [{ variant: "blue", windows: false }] },
      { id: "necromancer-lair", props: variants("violet") },
    ],
  },
}
