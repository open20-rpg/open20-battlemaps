import { type MapEntity, type MapLevel, type Vec2 } from "../map/model/types"
import { type GeneratorKit } from "./canvas"
import { CAVERN_THEMES, makeCavern, SHADES, SLABS, STONES } from "./cavern"
import { COAST_PLACES, COAST_SPRITES, makeCoast, SHORES } from "./coast"
import { makeDungeon, type MapDraft } from "./dungeon"
import { DUNGEON_THEMES } from "./dungeonThemes"
import { resolveOptions, type GeneratorOptions, type MapKind, type Resolved } from "./options"
import { BIOMES, LAND_SPRITES } from "./outdoors"
import { Rng } from "./rng"
import { CASTLE_SPRITES, CASTLE_THEMES, KEEP_ROOMS, makeCastle, OPEN_YARD, YARD } from "./castle"
import { ARENA_LAND, ARENA_SPRITES, makeArena, PIT_ROOMS, RINGS, SAND_SPRITES } from "./arena"
import { CAMP_SPRITES, CAMP_THEMES, makeCamp } from "./camp"
import { CANAL_SPRITES, CITY_SPRITES, makeCity, QUARTERS } from "./city"
import {
  FARM_BARNS,
  FARM_FIELDS,
  FARM_HOUSES,
  FARM_SHEDS,
  FARM_SPRITES,
  makeFarm,
  YARD_STUFF,
} from "./farm"
import { BACK_HOUSES, HARBOR_DECK, makeHarbor, QUAY_HOUSES, QUAY_SPRITES, SHIPS } from "./harbor"
import { makeIslands, REALMS } from "./islands"
import {
  BACK_ROOMS,
  CELLAR_ROOMS,
  FOYER,
  FRONT_ROOMS,
  GARDENS,
  makeMansion,
  MANSION_SPRITES,
  MANSION_STYLES,
  WING_ROOMS,
} from "./mansion"
import {
  ABBEY_LAND,
  ABBEY_ROOMS,
  ABBEY_SPRITES,
  HARSH_LAND,
  makeMonastery,
  ORDERS,
} from "./monastery"
import { HOLD_ROOMS, makeShip, SEA_SPRITES, SHIP_ROOMS } from "./ship"
import { HEARTS, makeTower, STUDIES, TOWER_SPRITES, VAULTS } from "./tower"
import { makeMaze, MAZE_THEMES } from "./maze"
import { makeSewer, SEWER_THEMES } from "./sewer"
import { makeTavern, TAVERN_ROOMS, YARD_SPRITES } from "./tavern"
import { FIELDS, HOUSES, makeVillage, MARKET_STALLS, STREET_SPRITES, TRADES } from "./village"
import { makeRoad, makeWilderness, PLACES, ROAD_PLACES, ROAD_SPRITES } from "./wilderness"

/** Maps from a handful of options and a seed: the same ones always give the same map. */

export interface GeneratedMap {
  width: number
  height: number
  entities: MapEntity[]
  levels: MapLevel[]
  ambient: string
  options: Resolved
}

type Maker = (o: Resolved, kit: GeneratorKit, rng: Rng, within?: Vec2[]) => MapDraft

const MAKERS: Record<MapKind, Maker> = {
  dungeon: makeDungeon,
  cavern: makeCavern,
  wilderness: makeWilderness,
  road: makeRoad,
  coast: makeCoast,
  tavern: makeTavern,
  village: makeVillage,
  castle: makeCastle,
  sewer: makeSewer,
  maze: makeMaze,
  farm: makeFarm,
  city: makeCity,
  harbor: makeHarbor,
  ship: makeShip,
  arena: makeArena,
  monastery: makeMonastery,
  mansion: makeMansion,
  tower: makeTower,
  camp: makeCamp,
  islands: makeIslands,
}

/** What each kind of map draws from: every name in there may be a sprite or a recipe. */
const SOURCES: Record<MapKind, unknown[]> = {
  dungeon: [DUNGEON_THEMES],
  cavern: [CAVERN_THEMES, SHADES, SLABS, STONES],
  tavern: [BIOMES, TAVERN_ROOMS, YARD_SPRITES],
  village: [BIOMES, LAND_SPRITES, HOUSES, TRADES, FIELDS, STREET_SPRITES, MARKET_STALLS],
  castle: [BIOMES, LAND_SPRITES, CASTLE_THEMES, KEEP_ROOMS, CASTLE_SPRITES, YARD, OPEN_YARD],
  sewer: [SEWER_THEMES],
  maze: [MAZE_THEMES],
  coast: [SHORES, COAST_SPRITES, COAST_PLACES, LAND_SPRITES],
  wilderness: [BIOMES, LAND_SPRITES, PLACES],
  road: [
    BIOMES,
    LAND_SPRITES,
    ROAD_SPRITES,
    ROAD_PLACES,
    "Town/Hitching Post",
    "Cave and Ruins/Blood Splatter Large",
  ],
  farm: [
    BIOMES,
    LAND_SPRITES,
    FARM_HOUSES,
    FARM_BARNS,
    FARM_SHEDS,
    FARM_FIELDS,
    FARM_SPRITES,
    YARD_STUFF,
  ],
  city: [BIOMES, LAND_SPRITES, QUARTERS, CITY_SPRITES, CANAL_SPRITES],
  harbor: [
    SHORES,
    COAST_SPRITES,
    LAND_SPRITES,
    QUAY_HOUSES,
    BACK_HOUSES,
    HARBOR_DECK,
    SHIPS,
    QUAY_SPRITES,
  ],
  ship: [COAST_SPRITES, SHIP_ROOMS, HOLD_ROOMS, SEA_SPRITES],
  arena: [BIOMES, LAND_SPRITES, RINGS, PIT_ROOMS, ARENA_LAND, ARENA_SPRITES, SAND_SPRITES],
  monastery: [BIOMES, LAND_SPRITES, ORDERS, ABBEY_ROOMS, ABBEY_LAND, HARSH_LAND, ABBEY_SPRITES],
  mansion: [
    BIOMES,
    LAND_SPRITES,
    MANSION_STYLES,
    FOYER,
    FRONT_ROOMS,
    BACK_ROOMS,
    WING_ROOMS,
    CELLAR_ROOMS,
    GARDENS,
    MANSION_SPRITES,
  ],
  tower: [BIOMES, LAND_SPRITES, HEARTS, STUDIES, VAULTS, TOWER_SPRITES],
  camp: [BIOMES, LAND_SPRITES, CAMP_THEMES, CAMP_SPRITES],
  islands: [BIOMES, LAND_SPRITES, REALMS],
}

export function generateMap(
  options: GeneratorOptions,
  kit: GeneratorKit,
  within?: Vec2[],
): GeneratedMap {
  const o = resolveOptions(options)
  const make = MAKERS[o.kind]
  const { canvas, below, ambient } = make(o, kit, new Rng(o.seed).fork(o.kind), within)
  return {
    width: canvas.width,
    height: canvas.height,
    entities: [...canvas.finish(), ...(below?.finish() ?? [])],
    levels: [canvas, ...(below ? [below] : [])].map((c) => ({ id: c.level, name: "" })),
    ambient,
    options: o,
  }
}

/** The sprites and recipes a kind of map may use, to have them ready beforehand. */
export function needsOf(kind: MapKind): { sprites: string[]; recipes: string[] } {
  const sprites = new Set<string>()
  const recipes = new Set<string>()
  const walk = (v: unknown): void => {
    if (typeof v === "string") {
      if (/^[A-Z][^/]*\/[^/]+$/.test(v)) sprites.add(v)
    } else if (Array.isArray(v)) v.forEach(walk)
    else if (v && typeof v === "object") {
      const { id } = v as { id?: unknown }
      if (typeof id === "string") recipes.add(id)
      Object.values(v).forEach(walk)
    }
  }
  SOURCES[kind].forEach(walk)
  return { sprites: [...sprites], recipes: [...recipes] }
}
