import { ENGINES } from "./generate"
import { readKinds, type LoadedKind } from "./kinds"
import { resolveOptions, type GeneratorOptions, type Resolved } from "./options"
import files from "./testKinds.json"

/**
 * The kinds of maps Open20 Essentials has, for the tests in this folder: a
 * copy of its `data/maps/*.json` with their names left out.
 */
export const testKinds: LoadedKind[] = readKinds(
  files.map((file) => ({
    packId: "test",
    name: file.id,
    json: JSON.stringify(file),
    preview: null,
  })),
  ENGINES,
)

export const KIND_IDS = testKinds.map((k) => k.kind.id)

export function kindOf(id: string): LoadedKind {
  const found = testKinds.find((k) => k.kind.id === id)
  if (!found) throw new Error(`no kind ${id}`)
  return found
}

/** What a map of kind `id` comes to be. */
export function askFor(id: string, o: Partial<GeneratorOptions> = {}): Resolved {
  const resolved = resolveOptions({ seed: 1, picks: {}, ...o, kind: kindOf(id).key }, testKinds)
  if (!resolved) throw new Error(`no kind ${id}`)
  return resolved
}
