import type { ReactNode } from "react"
import { useEditorStore } from "../../../stores/editorStore"
import { useMapStore } from "../../../stores/mapStore"
import { useToolsStore } from "../../../stores/toolsStore"
import { LevelsPanel } from "../../map/LevelsPanel"
import { isToolActionDisabled, notifyParamsChange, runToolAction } from "../behaviors"
import { type ParamKind, type ParamValueByKind, type ToolParamSpec } from "../params"
import { CustomColorControl } from "./CustomColorControl"
import { LayerControl } from "./LayerControl"
import { SortingControl } from "./SortingControl"
import { SegmentedParamControl } from "./SegmentedParamControl"
import { RangeSliderControl } from "./RangeSliderControl"
import { SwitchParamControl } from "./SwitchParamControl"
import { ShapeControl } from "./ShapeControl"
import { EditPointsControl } from "./EditPointsControl"
import { SliderControl } from "./SliderControl"
import { AssetPickerControl } from "./AssetPickerControl"
import { BiomeControl } from "./biome/BiomeControl"
import { ButtonControl } from "./ButtonControl"
import { FontControl } from "./FontControl"
import { PrefabsControl } from "./PrefabsControl"
import { ACTION_BY_ID } from "../../shortcuts/actions"
import { useActionBinding } from "../../shortcuts/bindings"
import { SelectionPropertiesControl } from "./SelectionPropertiesControl"
import { IconTogglesControl } from "./IconTogglesControl"
import { MissingAssetsControl } from "./MissingAssetsControl"
import { ChoiceControl } from "./ChoiceControl"
import { MapOptionsControl } from "./MapOptionsControl"
import { RoomPropsControl } from "./RoomPropsControl"
import { RoomRecipeControl } from "./RoomRecipeControl"
import { LibrarySelectionControl } from "./LibrarySelectionControl"

interface RenderArgs<K extends ParamKind> {
  toolId: string
  spec: Extract<ToolParamSpec, { kind: K }>
  value: ParamValueByKind[K]
  /** Asset pickers recolored by a sibling param: that param's color. */
  recolorColor?: string
  /** Sets that sibling param (a picked asset brings its default color into it). */
  onRecolor?: (color: string) => void
  onChange: (value: unknown) => void
  /** A button packed in a row with others (just its icon). */
  compact?: boolean
}

/**
 * One renderer per param kind. A mapped type (not a `switch`) so that adding a
 * kind to `ParamValueByKind` without its control is a compile error, while each
 * entry stays a flat, independently readable branch.
 */
const RENDERERS: { [K in ParamKind]: (args: RenderArgs<K>) => ReactNode } = {
  customColor: ({ spec, value, onChange }) => (
    <CustomColorControl
      value={value}
      labelKey={spec.labelKey}
      presets={spec.presets}
      onChange={onChange}
    />
  ),
  layer: ({ spec, value, onChange }) => (
    <LayerControl value={value} allowed={spec.allowed} onChange={onChange} />
  ),
  sorting: ({ value, onChange }) => <SortingControl value={value} onChange={onChange} />,
  segmented: ({ spec, value, onChange }) => (
    <SegmentedParamControl
      value={value}
      labelKey={spec.labelKey}
      options={spec.options}
      onChange={onChange}
    />
  ),
  switch: ({ spec, value, onChange }) => (
    <SwitchParamControl
      value={value}
      labelKey={spec.labelKey}
      tooltipKey={spec.tooltipKey}
      onChange={onChange}
    />
  ),
  slider: ({ spec, value, onChange }) => (
    <SliderControl
      value={value}
      labelKey={spec.labelKey}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      onChange={onChange}
    />
  ),
  shape: ({ spec, value, onChange }) => (
    <ShapeControl value={value} allowBrush={spec.allowBrush} onChange={onChange} />
  ),
  range: ({ spec, value, onChange }) => (
    <RangeSliderControl
      value={value}
      labelKey={spec.labelKey}
      min={spec.min}
      max={spec.max}
      step={spec.step}
      onChange={onChange}
    />
  ),
  brushSize: ({ spec, value, onChange }) => (
    <SliderControl
      value={value}
      labelKey="tools.brushSize"
      min={spec.min}
      max={spec.max}
      step={spec.step}
      onChange={onChange}
    />
  ),
  editPoints: ({ spec, value, onChange }) => (
    <EditPointsControl value={value} labelKey={spec.labelKey} onChange={onChange} />
  ),
  assetPicker: ({ toolId, spec, value, recolorColor, onRecolor, onChange }) => {
    const recolor = spec.recolor ?? "own"
    return (
      <AssetPickerControl
        value={value}
        browserKey={`param:${toolId}:${spec.paramKey}`}
        labelKey={spec.labelKey}
        category={spec.category}
        select={spec.select}
        allowNull={spec.allowNull}
        showColorSwatch={recolor === "own"}
        recolorColor={recolorColor}
        onDefaultColor={onRecolor}
        onChange={onChange}
      />
    )
  },
  biome: ({ toolId, spec, value, onChange }) => (
    <BiomeControl
      value={value}
      labelKey={spec.labelKey}
      onChange={onChange}
      onFill={() => runToolAction(toolId, "fill")}
    />
  ),
  button: ({ toolId, spec, compact }) => (
    <ActionButton toolId={toolId} spec={spec} compact={compact} />
  ),
  font: ({ spec, value, onChange }) => (
    <FontControl value={value} labelKey={spec.labelKey} onChange={onChange} />
  ),
  levels: () => <LevelsPanel />,
  librarySelection: ({ toolId, spec, value, onChange }) => (
    <LibrarySelectionControl
      toolId={toolId}
      value={value}
      labelKey={spec.labelKey}
      category={spec.category}
      onChange={onChange}
    />
  ),
  prefabs: ({ spec, value, onChange }) => (
    <PrefabsControl value={value} labelKey={spec.labelKey} onChange={onChange} />
  ),
  roomRecipe: ({ value, onChange }) => <RoomRecipeControl value={value} onChange={onChange} />,
  // A recipe's properties reuse their kinds' controls too.
  roomProps: ({ toolId, value, onChange }) => (
    <RoomPropsControl
      toolId={toolId}
      value={value}
      onChange={onChange}
      renderControl={(spec, v, set) =>
        renderParam({ toolId, spec, value: v as ParamValueByKind[ParamKind], onChange: set })
      }
    />
  ),
  mapOptions: ({ toolId, value, onChange }) => (
    <MapOptionsControl
      value={value}
      onChange={onChange}
      renderControl={(spec, v, set) =>
        renderParam({ toolId, spec, value: v as ParamValueByKind[ParamKind], onChange: set })
      }
    />
  ),
  choice: ({ spec, value, onChange }) => (
    <ChoiceControl
      value={value}
      labelKey={spec.labelKey}
      options={spec.options}
      onChange={onChange}
    />
  ),
  iconToggles: ({ spec, value, onChange }) => (
    <IconTogglesControl
      value={value}
      labelKey={spec.labelKey}
      options={spec.options}
      defaultValue={spec.default}
      onChange={onChange}
    />
  ),
  missingAssets: ({ value, onChange }) => (
    <MissingAssetsControl value={value} onChange={onChange} />
  ),
  // Each property reuses its kind's control, so it's rendered through here too.
  properties: ({ toolId }) => (
    <SelectionPropertiesControl
      renderControl={(spec, value, onChange) =>
        renderParam({
          toolId,
          spec,
          value: value as ParamValueByKind[ParamKind],
          onChange,
        })
      }
    />
  ),
}

/**
 * A button param bound to its tool's action. Whether it's enabled usually
 * depends on the document/selection (e.g. Delete needs a selected text), so
 * it re-evaluates whenever those change.
 */
function ActionButton({
  toolId,
  spec,
  compact,
}: {
  toolId: string
  spec: Extract<ToolParamSpec, { kind: "button" }>
  compact?: boolean
}) {
  useEditorStore((s) => s.selection)
  useMapStore((s) => s.map)
  const disabled = spec.disabled || isToolActionDisabled(toolId, spec.paramKey)
  // A button whose action is also a shortcut shows its current binding.
  const binding = useActionBinding(spec.paramKey)
  return (
    <ButtonControl
      binding={ACTION_BY_ID.has(spec.paramKey) ? binding : undefined}
      labelKey={spec.labelKey}
      shortLabelKey={spec.shortLabelKey}
      icon={spec.icon}
      colorPalette={spec.colorPalette}
      disabled={disabled}
      compact={compact}
      onClick={() => runToolAction(toolId, spec.paramKey)}
    />
  )
}

// TS can't correlate `spec.kind` with the renderer picked by it (the union
// isn't distributed over the lookup), so the pairing is asserted once here.
function renderParam<K extends ParamKind>(args: RenderArgs<K>): ReactNode {
  return (RENDERERS[args.spec.kind] as (a: RenderArgs<K>) => ReactNode)(args)
}

/**
 * The single wiring point between param specs and the tools store: reads
 * the spec's current value out of the (already materialized) param bag and
 * renders the matching presentational control. Controls know nothing about
 * tools or the store — they get `value` + `onChange`. Each control
 * subscribes to its own value only, so changing one param (e.g. the brush
 * size, many times a second with the wheel) doesn't re-render the others.
 */
export function ToolParamControl({
  toolId,
  spec,
  compact,
}: {
  toolId: string
  spec: ToolParamSpec
  compact?: boolean
}) {
  const setToolParams = useToolsStore((s) => s.setToolParams)
  const value = useToolsStore((s) => s.paramsByTool[toolId]?.[spec.paramKey] ?? spec.default)
  const recolor = spec.kind === "assetPicker" ? spec.recolor : undefined
  const recolorColor = useToolsStore((s) =>
    typeof recolor === "object"
      ? (s.paramsByTool[toolId]?.[recolor.fromParam] as string)
      : undefined,
  )
  const set = (patch: Record<string, unknown>) => {
    setToolParams(toolId, patch)
    notifyParamsChange(toolId, patch)
  }
  return renderParam({
    toolId,
    spec,
    value: value as ParamValueByKind[ParamKind],
    recolorColor,
    compact,
    onRecolor: typeof recolor === "object" ? (c) => set({ [recolor.fromParam]: c }) : undefined,
    onChange: (next) => set({ [spec.paramKey]: next }),
  })
}
