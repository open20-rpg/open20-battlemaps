import { useEffect } from "react"
import { useMapKindsStore } from "../../stores/mapKindsStore"
import { usePacksStore } from "../../stores/packsStore"
import { type LoadedKind } from "./kinds"

/** The packs' kinds of maps; null until they're listed. */
export function useMapKinds(): readonly LoadedKind[] | null {
  const libraryRev = usePacksStore((s) => s.libraryRev)
  useEffect(() => {
    void useMapKindsStore.getState().ensureLoaded()
  }, [libraryRev])
  return useMapKindsStore((s) => (s.loaded ? s.kinds : null))
}
