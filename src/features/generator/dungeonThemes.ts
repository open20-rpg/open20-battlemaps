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
