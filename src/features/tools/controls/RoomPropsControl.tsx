import { Box } from "@chakra-ui/react"
import type { ReactNode } from "react"
import { useRoomsStore } from "../../../stores/roomsStore"
import { useToolsStore } from "../../../stores/toolsStore"
import { recipeSpecs } from "../../rooms/properties"
import { resolveProps, type PropValues } from "../../rooms/recipe"
import { type ToolParamSpec } from "../params"

/**
 * Rooms tool: the picked recipe's own properties (its variant, how many
 * tables, whether it has a roof…), each with its kind's usual control.
 */
export function RoomPropsControl({
  toolId,
  value,
  onChange,
  renderControl,
}: {
  toolId: string
  value: Record<string, unknown>
  onChange: (value: Record<string, unknown>) => void
  renderControl: (spec: ToolParamSpec, value: unknown, onChange: (v: unknown) => void) => ReactNode
}) {
  const key = useToolsStore((s) => s.paramsByTool[toolId]?.recipe)
  const loaded = useRoomsStore((s) => (typeof key === "string" ? s.recipes.get(key) : undefined))
  if (!loaded) return null
  const values = resolveProps(loaded.recipe, value as PropValues)
  return recipeSpecs(loaded.recipe).map((spec) => (
    <Box key={`${loaded.key}.${spec.paramKey}`}>
      {renderControl(spec, values[spec.paramKey], (v) =>
        onChange({ ...value, [spec.paramKey]: v }),
      )}
    </Box>
  ))
}
