import { invoke } from "@tauri-apps/api/core"
import { ENGINES } from "./generate"
import { readKinds, type LoadedKind, type MapFile } from "./kinds"

/** Kinds of maps in the enabled packs (src-tauri/src/pack/recipes.rs). */
export const listKinds = async (): Promise<LoadedKind[]> =>
  readKinds(await invoke<MapFile[]>("list_maps"), ENGINES)
