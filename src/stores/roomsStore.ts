import { create } from "zustand"
import i18n from "../i18n"
import { listRecipes, measureAssets } from "../features/rooms/api"
import { recipeSpriteIds, type LoadedRecipe } from "../features/rooms/recipe"
import { type RoomKit } from "../features/rooms/room"
import { type SpriteBox } from "../features/rooms/sprites"
import { withLoading } from "./loadingStore"
import { usePacksStore } from "./packsStore"

interface RoomsState {
  /** The enabled packs' recipes, by key. */
  recipes: ReadonlyMap<string, LoadedRecipe>
  loaded: boolean
  /** Keys of the recipes whose sprites are measured: those a room can be laid out with. */
  ready: ReadonlySet<string>
  /** List the recipes (again, if the packs changed since). */
  ensureLoaded: () => Promise<void>
  /** Measure what a recipe places, so {@link roomKit} can give it out. */
  prepare: (key: string) => Promise<void>
  /** The same for sprites that aren't a recipe's, by asset id: {@link spriteBox} has them then. */
  measure: (ids: readonly string[]) => Promise<void>
}

/** Sprite sizes by asset id (null: it doesn't exist). */
const boxes = new Map<string, SpriteBox | null>()
const preparing = new Map<string, Promise<void>>()

/** The packs' revision the recipes were listed at. */
let listedRev = -1
let listing: Promise<void> | null = null

export const useRoomsStore = create<RoomsState>()((set, get) => ({
  recipes: new Map(),
  loaded: false,
  ready: new Set(),

  ensureLoaded: () => {
    const rev = usePacksStore.getState().libraryRev
    if (listing) return listing
    if (listedRev === rev) return Promise.resolve()
    listing = listRecipes()
      .then((list) => {
        listedRev = rev
        // Packs changed: their sprites may have too.
        boxes.clear()
        set({ recipes: new Map(list.map((r) => [r.key, r])), loaded: true, ready: new Set() })
      })
      .finally(() => {
        listing = null
      })
    return listing
  },

  prepare: async (key) => {
    await get().ensureLoaded()
    const loaded = get().recipes.get(key)
    if (!loaded || get().ready.has(key)) return
    const running = preparing.get(key)
    if (running) return running
    const work = get()
      .measure(recipeSpriteIds(loaded.recipe, loaded.packId))
      .then(() => set((s) => ({ ready: new Set(s.ready).add(key) })))
      .finally(() => preparing.delete(key))
    preparing.set(key, work)
    return work
  },

  measure: async (wanted) => {
    const ids = wanted.filter((id) => !boxes.has(id))
    if (ids.length === 0) return
    await withLoading(i18n.t("loading.loadingAssets"), async () => {
      const found = await measureAssets(ids)
      ids.forEach((id, i) => boxes.set(id, found[i]))
    })
  },
}))

const boxOf = (id: string) => boxes.get(id) ?? undefined

/** A sprite's size, once it's measured (undefined: it isn't, or there's no such sprite). */
export const spriteBox = boxOf

/** What a room of recipe `key` is laid out with; undefined until it's prepared (or if it's gone). */
export function roomKit(key: string): RoomKit | undefined {
  const { recipes, ready } = useRoomsStore.getState()
  const loaded = recipes.get(key)
  return loaded && ready.has(key) ? { loaded, boxOf } : undefined
}
