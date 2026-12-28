import { invoke } from "@tauri-apps/api/core"
import { TEXTURE_PX_PER_TILE } from "../map/render/assets"
import { parseRecipe, type LoadedRecipe } from "./recipe"
import { type SpriteBox } from "./sprites"

/** Room recipes in the enabled packs, and their sprites' sizes (src-tauri/src/pack/recipes.rs). */

interface RecipeFile {
  packId: string
  name: string
  json: string
  preview: string | null
}

/** In pixels: the texture, and the box of what's drawn in it. */
interface Measure {
  width: number
  height: number
  x: number
  y: number
  w: number
  h: number
}

function read(file: RecipeFile): LoadedRecipe[] {
  let recipe
  try {
    recipe = parseRecipe(JSON.parse(file.json))
  } catch {
    recipe = null
  }
  if (!recipe) {
    console.warn(`${file.packId}: can't read the recipe ${file.name}`)
    return []
  }
  const { packId, preview } = file
  return [{ key: `${packId}|${recipe.id}`, packId, recipe, preview }]
}

export async function listRecipes(): Promise<LoadedRecipe[]> {
  return (await invoke<RecipeFile[]>("list_recipes")).flatMap(read)
}

/** Measures sprites; null for those that don't exist. */
export async function measureAssets(ids: string[]): Promise<(SpriteBox | null)[]> {
  const px = TEXTURE_PX_PER_TILE
  const measures = await invoke<(Measure | null)[]>("measure_assets", { ids })
  return measures.map(
    (m) =>
      m && {
        w: m.width / px,
        h: m.height / px,
        x: m.x / px,
        y: m.y / px,
        bw: m.w / px,
        bh: m.h / px,
      },
  )
}
