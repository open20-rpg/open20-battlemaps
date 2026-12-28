import { type MapEntity, type MapLevel, type Vec2 } from "../map/model/types"
import { type GeneratorKit } from "./canvas"
import { type MapDraft } from "./dungeon"
import { type Resolved } from "./options"
import { Rng } from "./rng"
import { makeArena } from "./arena"
import { makeCamp } from "./camp"
import { makeCastle } from "./castle"
import { makeCavern } from "./cavern"
import { makeCity } from "./city"
import { makeCoast } from "./coast"
import { makeDungeon } from "./dungeon"
import { makeFarm } from "./farm"
import { makeHarbor } from "./harbor"
import { makeIslands } from "./islands"
import { makeMansion } from "./mansion"
import { makeMaze } from "./maze"
import { makeMonastery } from "./monastery"
import { makeSewer } from "./sewer"
import { makeShip } from "./ship"
import { makeTavern } from "./tavern"
import { makeTower } from "./tower"
import { makeVillage } from "./village"
import { makeRoad, makeWilderness } from "./wilderness"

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

/** The layouts there are, by the name a pack's file asks for them with. */
const MAKERS: Record<string, Maker> = {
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

export const ENGINES = Object.keys(MAKERS)

export function generateMap(o: Resolved, kit: GeneratorKit, within?: Vec2[]): GeneratedMap {
  const { id, engine } = o.kind.kind
  const { canvas, below, ambient } = MAKERS[engine](o, kit, new Rng(o.seed).fork(id), within)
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
export function needsOf(data: unknown): { sprites: string[]; recipes: string[] } {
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
  walk(data)
  return { sprites: [...sprites], recipes: [...recipes] }
}
