import { parseRecipe, type Recipe } from "./recipe"
import { type RoomKit } from "./room"
import { type BoxOf } from "./sprites"

/** A small recipe, and made-up sprite sizes, for the tests in this folder. */

const SIZES: Record<string, [number, number]> = {
  "objects/Furniture/Bed": [1, 2],
  "objects/Furniture/Table": [2, 1],
  "objects/Furniture/Chair": [0.5, 0.5],
  "objects/Furniture/Shelf": [1, 0.5],
  "objects/Furniture/Candle": [0.2, 0.2],
  "portals/Door": [1, 0.25],
  "portals/Window": [1, 0.25],
}

export const boxOf: BoxOf = (id) => {
  const size = SIZES[id.replace(/^.*?\|textures\//, "").replace(/\.webp$/, "")]
  return size && { w: size[0], h: size[1], x: 0, y: 0, bw: size[0], bh: size[1] }
}

export function recipeWith(patch: Partial<Recipe> = {}): Recipe {
  const recipe = parseRecipe({
    format: 1,
    id: "test-room",
    name: { es: "Prueba", en: "Test" },
    size: { default: [6, 5], min: [3, 3], max: [20, 20] },
    props: [
      { id: "shelves", type: "number", name: "Shelves", min: 0, max: 10, default: 2 },
      { id: "roof", type: "toggle", name: "Roof", default: false },
      {
        id: "variant",
        type: "choice",
        name: "Variant",
        default: "plain",
        options: [
          { id: "plain", name: "Plain" },
          { id: "dark", name: "Dark" },
        ],
      },
    ],
    shape: { type: "rect" },
    floor: { by: "variant", cases: { dark: "Slate" }, else: "Planks" },
    wall: "Stone",
    openings: [{ item: "Door", side: "s" }],
    roof: { when: "roof", style: "Thatch" },
    place: [
      { id: "bed", where: "wall", side: "n", item: "Furniture/Bed" },
      {
        id: "shelf",
        where: "wall",
        side: "any",
        item: "Furniture/Shelf",
        count: "shelves",
        light: { range: 3 },
      },
    ],
    ...patch,
  })
  if (!recipe) throw new Error("bad test recipe")
  return recipe
}

export const kitWith = (patch: Partial<Recipe> = {}): RoomKit => ({
  loaded: { key: "pack|test-room", packId: "pack", recipe: recipeWith(patch), preview: null },
  boxOf,
})
