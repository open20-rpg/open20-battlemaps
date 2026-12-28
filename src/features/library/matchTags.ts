import { type TagLabel } from "./api"

/** Lowercase and without accents, as the Library's searches compare. */
const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** The tags with every word of `query`, in any order, in their label or their own name. */
export function matchTags(tags: TagLabel[], query: string): TagLabel[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (words.length === 0) return tags
  return tags.filter(({ tag, label }) => {
    const text = fold(`${label} ${tag}`)
    return words.every((w) => text.includes(w))
  })
}
