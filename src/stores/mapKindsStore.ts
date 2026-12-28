import { create } from "zustand"
import { listKinds } from "../features/generator/api"
import { type LoadedKind } from "../features/generator/kinds"
import { usePacksStore } from "./packsStore"

interface MapKindsState {
  /** The kinds of maps the enabled packs have, in their order. */
  kinds: readonly LoadedKind[]
  loaded: boolean
  /** List them (again, if the packs changed since). */
  ensureLoaded: () => Promise<void>
}

/** The packs' revision they were listed at. */
let listedRev = -1
let listing: Promise<void> | null = null

export const useMapKindsStore = create<MapKindsState>()((set) => ({
  kinds: [],
  loaded: false,

  ensureLoaded: () => {
    const rev = usePacksStore.getState().libraryRev
    if (listing) return listing
    if (listedRev === rev) return Promise.resolve()
    listing = listKinds()
      .then((kinds) => {
        listedRev = rev
        set({ kinds, loaded: true })
      })
      .finally(() => {
        listing = null
      })
    return listing
  },
}))

/** The kind of map the Dungeon tool makes, if some pack has it. */
export const dungeonKind = (s: Pick<MapKindsState, "kinds">): LoadedKind | undefined =>
  s.kinds.find((k) => k.kind.engine === "dungeon")
