import { type LocalText } from "../rooms/recipe"

/**
 * Kinds of maps: JSON files inside a pack (`data/maps/*.json`) that say what a
 * kind is made with (themes, assets, rooms, sizes) and what can be asked of
 * it. The app only has the engines that lay them out. Dungeondraft ignores
 * them. Their format is documented in open20-essentials (`maps/README.md`).
 */

export interface MapValue {
  id: string
  name: LocalText
  /** How often the dice come to it (1 by default); 0: only when it's asked for. */
  weight?: number
}

export interface MapOption {
  id: string
  name: LocalText
  values: MapValue[]
  /** Hidden among the advanced ones. */
  advanced?: boolean
}

/** What several kinds share: another file of the pack, without an engine. */
interface SharedFile {
  id: string
  data: Record<string, unknown>
}

export interface MapKind extends SharedFile {
  name: LocalText
  /** Where it goes in the list. */
  order: number
  /** Which of the app's engines lays it out. */
  engine: string
  /** The option every kind has comes first or second: its size. */
  options: MapOption[]
}

export interface LoadedKind {
  /** "{packId}|{id}". */
  key: string
  packId: string
  kind: MapKind
  /** Its picture's path. */
  preview: string | null
}

export interface MapFile {
  packId: string
  name: string
  json: string
  preview: string | null
}

export const MAPS_FORMAT = 1

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v)
const isText = (v: unknown): v is LocalText => typeof v === "string" || isObject(v)
const isId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9-]+$/.test(v)

const isValue = (v: unknown): v is MapValue =>
  isObject(v) && isId(v.id) && isText(v.name) && ["undefined", "number"].includes(typeof v.weight)

const isOption = (v: unknown): v is MapOption =>
  isObject(v) &&
  isId(v.id) &&
  isText(v.name) &&
  Array.isArray(v.values) &&
  v.values.every(isValue) &&
  v.values.some((value) => value.weight !== 0)

/** A file's contents, or null if it isn't one the app can read. */
function parse(json: string): Record<string, unknown> | null {
  try {
    const file: unknown = JSON.parse(json)
    const ok = isObject(file) && file.format === MAPS_FORMAT && isId(file.id) && isObject(file.data)
    return ok ? file : null
  } catch {
    return null
  }
}

/**
 * The kinds of maps in the packs' files, each with what it shares already in,
 * in their order. Those for an engine that isn't in `engines` (the pack is
 * newer than the app) are left out.
 */
export function readKinds(files: readonly MapFile[], engines: readonly string[]): LoadedKind[] {
  const makes = new Set(engines)
  const parsed = files.flatMap((file) => {
    const json = parse(file.json)
    if (!json) console.warn(`${file.packId}: can't read the map ${file.name}`)
    return json ? [{ file, json }] : []
  })
  const shared = new Map(parsed.map(({ file, json }) => [`${file.packId}|${json.id}`, json.data]))
  return parsed
    .flatMap(({ file: { packId, preview }, json }): LoadedKind[] => {
      const { id, name, engine, options, order, uses, data } = json
      if (typeof engine !== "string" || !makes.has(engine)) return []
      if (!isId(id) || !isText(name) || !Array.isArray(options) || !options.every(isOption))
        return []
      const common = (Array.isArray(uses) ? uses : []).map((u) => shared.get(`${packId}|${u}`))
      const kind = {
        id,
        name,
        engine,
        options,
        order: typeof order === "number" ? order : Infinity,
        data: Object.assign({}, ...common, data) as Record<string, unknown>,
      }
      return [{ key: `${packId}|${id}`, packId, kind, preview }]
    })
    .sort((a, b) => a.kind.order - b.kind.order || a.key.localeCompare(b.key))
}
