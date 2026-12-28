import { type GeneratorKit } from "./canvas"

/** What the pack's file says about the kind of map being made, as its engine reads it. */
export const dataOf = <T>(kit: GeneratorKit): T => kit.data as T

/** One of a table's entries; the first when it has none by that name. */
export const entryOf = <T>(table: Record<string, T>, id: string): T =>
  table[id] ?? Object.values(table)[0]
