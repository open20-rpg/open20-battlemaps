import { roomKit, spriteBox, useRoomsStore } from "../../stores/roomsStore"
import { assetIdOf } from "../rooms/recipe"
import { type GeneratorKit } from "./canvas"
import { needsOf } from "./generate"
import { type LoadedKind } from "./kinds"

/** Everything a kind of map is made with, measured and ready. */
export async function prepareKit({ packId, kind }: LoadedKind): Promise<GeneratorKit> {
  const { sprites, recipes } = needsOf(kind.data)
  const rooms = useRoomsStore.getState()
  await rooms.ensureLoaded()
  await Promise.all([
    rooms.measure(sprites.map((name) => assetIdOf(packId, "object", name))),
    ...recipes.map((id) => rooms.prepare(`${packId}|${id}`)),
  ])
  return {
    packId,
    data: kind.data,
    recipe: (id) => roomKit(`${packId}|${id}`),
    box: (name) => spriteBox(assetIdOf(packId, "object", name)),
  }
}
