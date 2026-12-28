import { roomKit, spriteBox, useRoomsStore } from "../../stores/roomsStore"
import { ESSENTIALS_PACK_ID } from "../packs/essentials"
import { assetIdOf } from "../rooms/recipe"
import { type GeneratorKit } from "./canvas"
import { needsOf } from "./generate"
import { type MapKind } from "./options"

/** Everything a kind of map is made with, measured and ready. */
export async function prepareKit(kind: MapKind): Promise<GeneratorKit> {
  const packId = ESSENTIALS_PACK_ID
  const { sprites, recipes } = needsOf(kind)
  const rooms = useRoomsStore.getState()
  await rooms.ensureLoaded()
  await Promise.all([
    rooms.measure(sprites.map((name) => assetIdOf(packId, "object", name))),
    ...recipes.map((id) => rooms.prepare(`${packId}|${id}`)),
  ])
  return {
    packId,
    recipe: (id) => roomKit(`${packId}|${id}`),
    box: (name) => spriteBox(assetIdOf(packId, "object", name)),
  }
}
