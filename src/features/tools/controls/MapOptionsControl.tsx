import { Box } from "@chakra-ui/react"
import type { ReactNode } from "react"
import { dungeonKind, useMapKindsStore } from "../../../stores/mapKindsStore"
import { type MapOption } from "../../generator/kinds"
import { RANDOM } from "../../generator/options"
import { useMapKinds } from "../../generator/useMapKinds"
import { recipeLabel } from "../../rooms/labels"
import { type ToolParamSpec } from "../params"

/** What the outline drawn and the map around it already settle. */
const SETTLED = ["size", "light"]

const specOf = (option: MapOption): ToolParamSpec => ({
  kind: "choice",
  paramKey: option.id,
  labelKey: recipeLabel(option.name),
  options: [
    { value: RANDOM, labelKey: "generator.random" },
    ...option.values.map((v) => ({ value: v.id, labelKey: recipeLabel(v.name) })),
  ],
  default: RANDOM,
})

/** Dungeon tool: what its pack lets a dungeon be asked for, each random until it's set. */
export function MapOptionsControl({
  value,
  onChange,
  renderControl,
}: {
  value: Record<string, string>
  onChange: (value: Record<string, string>) => void
  renderControl: (spec: ToolParamSpec, value: unknown, onChange: (v: unknown) => void) => ReactNode
}) {
  useMapKinds()
  const loaded = useMapKindsStore(dungeonKind)
  const options = loaded?.kind.options.filter((o) => !SETTLED.includes(o.id)) ?? []
  return options.map((option) => (
    <Box key={option.id}>
      {renderControl(specOf(option), value[option.id] ?? RANDOM, (v) =>
        onChange({ ...value, [option.id]: String(v) }),
      )}
    </Box>
  ))
}
