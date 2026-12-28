import { useSettingsStore } from "../../stores/settingsStore"
import { startMap } from "../map/commands"
import { createDocument, DEFAULT_BUILDING_WEAR } from "../map/model/types"
import { type GeneratedMap } from "./generate"

/** Opens a generated map as a new one. */
export function openGenerated(map: GeneratedMap): void {
  const wear = useSettingsStore.getState().disableBuildingWear ? "none" : DEFAULT_BUILDING_WEAR
  startMap({
    ...createDocument(map.width, map.height, wear),
    entities: map.entities,
    levels: map.levels,
    environment: { ambientLight: map.ambient },
  })
}
