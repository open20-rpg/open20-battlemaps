import { useEffect, useState } from "react"
import { type GeneratorKit } from "./canvas"
import { generateMap, type GeneratedMap } from "./generate"
import { type Resolved } from "./options"
import { prepareKit } from "./prepare"

export interface Generated {
  map: GeneratedMap
  kit: GeneratorKit
  /** What it was made from: while it isn't what's asked for now, a new one is on its way. */
  from: Resolved
}

/** The map `options` give, made again whenever they change (the last one stays meanwhile). */
export function useGeneratedMap(options: Resolved | null): {
  made: Generated | null
  failed: boolean
} {
  const [made, setMade] = useState<Generated | null>(null)
  const [failure, setFailure] = useState<Resolved | null>(null)
  useEffect(() => {
    if (!options) return
    let alive = true
    const make = async () => {
      const kit = await prepareKit(options.kind)
      if (alive) setMade({ map: generateMap(options, kit), kit, from: options })
    }
    make().catch(() => {
      if (alive) setFailure(options)
    })
    return () => {
      alive = false
    }
  }, [options])
  return { made, failed: options !== null && failure === options }
}
