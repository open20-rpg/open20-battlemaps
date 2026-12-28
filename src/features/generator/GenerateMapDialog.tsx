import { useEffect, useRef, useState } from "react"
import {
  Box,
  Button,
  Field,
  Flex,
  HStack,
  IconButton,
  Input,
  SimpleGrid,
  Spinner,
  Stack,
  Text,
} from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { LuChevronDown, LuChevronRight, LuDices, LuRotateCcw } from "react-icons/lu"
import { Modal } from "../../ui/Modal"
import { Select } from "../../ui/Select"
import { useIsPhone } from "../../ui/useIsPhone"
import { EssentialsPrompt } from "../packs/EssentialsPrompt"
import { useEssentialsMissing } from "../packs/useEssentials"
import { openGenerated } from "./open"
import {
  KIND_OPTIONS,
  MAP_KINDS,
  MAX_SIDE,
  MIN_SIDE,
  RANDOM,
  SIZE,
  randomSeed,
  resolveOptions,
  valuesOf,
  type GeneratorOptions,
  type OptionSpec,
  type Resolved,
} from "./options"
import { drawPreview } from "./preview"
import { useGeneratedMap, type Generated } from "./useGeneratedMap"

/** Pixels of the plan's longest side. */
const PREVIEW_PX = 960
/** The size's own value for one typed in. */
const CUSTOM = "custom"

const fresh = (): GeneratorOptions => ({
  kind: RANDOM,
  seed: randomSeed(),
  picks: {},
  custom: null,
})

/**
 * Makes a whole map from a few options, all of them random until they're
 * set: its plan is shown as they change, and it opens as a new map.
 */
export function GenerateMapDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Each opening starts over, with another map.
  return open ? <GenerateMapContent onClose={onClose} /> : null
}

function GenerateMapContent({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const phone = useIsPhone()
  const missing = useEssentialsMissing()
  const [options, setOptions] = useState(fresh)
  const { made, failed } = useGeneratedMap(options)
  const ready = made?.from === options
  const create = () => {
    if (!made) return
    openGenerated(made.map)
    onClose()
  }
  if (missing) {
    return (
      <Modal open onClose={onClose} title={t("generator.title")}>
        <Stack gap="4">
          <Text fontSize="sm">{t("generator.needsEssentials")}</Text>
          <EssentialsPrompt />
        </Stack>
      </Modal>
    )
  }
  return (
    <Modal
      open
      onClose={onClose}
      title={t("generator.title")}
      size="xl"
      footer={
        <>
          <Button variant="subtle" onClick={onClose}>
            {t("generator.cancel")}
          </Button>
          <Button
            variant="subtle"
            onClick={() => setOptions((o) => ({ ...o, seed: randomSeed() }))}
          >
            <LuDices />
            {t("generator.another")}
          </Button>
          <Button colorPalette="brand" disabled={!ready} onClick={create}>
            {t("generator.create")}
          </Button>
        </>
      }
    >
      <Flex direction={phone ? "column" : "row"} gap="5">
        <Box flex="1" minW="0">
          <PlanPreview made={made} busy={!ready && !failed} />
          <Text mt="2" fontSize="xs" color={failed ? "danger.fg" : "fg.muted"} textAlign="center">
            {failed
              ? t("generator.failed")
              : made &&
                `${t(`generator.kinds.${made.map.options.kind}`)} · ${t("generator.tiles", { w: made.map.width, h: made.map.height })}`}
          </Text>
        </Box>
        <Box w={phone ? "full" : "300px"} flexShrink={0}>
          <GeneratorFields options={options} onChange={setOptions} />
        </Box>
      </Flex>
    </Modal>
  )
}

function PlanPreview({ made, busy }: { made: Generated | null; busy: boolean }) {
  const { t } = useTranslation()
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (made && ref.current) drawPreview(ref.current, made.map, made.kit, PREVIEW_PX)
  }, [made])
  return (
    <Flex
      position="relative"
      align="center"
      justify="center"
      h={{ base: "240px", md: "400px" }}
      bg="blackAlpha.400"
      borderRadius="md"
      overflow="hidden"
    >
      <canvas
        ref={ref}
        role="img"
        aria-label={t("generator.preview")}
        style={{ maxWidth: "100%", maxHeight: "100%", opacity: busy ? 0.4 : 1 }}
      />
      {busy && <Spinner position="absolute" color="brand.solid" />}
    </Flex>
  )
}

interface FieldsProps {
  options: GeneratorOptions
  onChange: (options: GeneratorOptions) => void
}

function GeneratorFields({ options, onChange }: FieldsProps) {
  const { t } = useTranslation()
  const [advanced, setAdvanced] = useState(false)
  const resolved = resolveOptions(options)
  const specs = options.kind === RANDOM ? [SIZE] : KIND_OPTIONS[options.kind]
  const more = specs.filter((s) => s.advanced)
  const field = (spec: OptionSpec) => (
    <OptionField
      key={spec.id}
      spec={spec}
      options={options}
      resolved={resolved}
      onChange={onChange}
    />
  )
  const kinds = [RANDOM, ...MAP_KINDS]
  return (
    <Stack gap="3">
      <Field.Root>
        <Field.Label>{t("generator.kind")}</Field.Label>
        <Select
          value={options.kind}
          items={kinds.map((k) => ({ value: k, label: t(`generator.kinds.${k}`) }))}
          onChange={(kind) =>
            // Another kind has other options: the size is the one they all share.
            onChange({
              ...options,
              kind: kind as GeneratorOptions["kind"],
              picks: options.picks.size ? { size: options.picks.size } : {},
            })
          }
        />
      </Field.Root>
      {options.kind === RANDOM && (
        <Text fontSize="xs" color="fg.muted">
          {t("generator.randomHint")}
        </Text>
      )}
      <SimpleGrid columns={2} gap="3">
        {specs.filter((s) => !s.advanced).map(field)}
      </SimpleGrid>
      {options.custom && <CustomSize options={options} onChange={onChange} />}
      {more.length > 0 && (
        <Button
          size="xs"
          variant="ghost"
          alignSelf="flex-start"
          aria-expanded={advanced}
          onClick={() => setAdvanced((v) => !v)}
        >
          {advanced ? <LuChevronDown /> : <LuChevronRight />}
          {t("generator.advanced")}
        </Button>
      )}
      {advanced && (
        <SimpleGrid columns={2} gap="3">
          {more.map(field)}
        </SimpleGrid>
      )}
      <HStack align="flex-end" gap="2">
        <Field.Root flex="1">
          <Field.Label>{t("generator.seed")}</Field.Label>
          <Input
            type="number"
            min={1}
            size="sm"
            value={options.seed}
            onChange={(e) =>
              onChange({ ...options, seed: Math.abs(Math.round(Number(e.currentTarget.value))) })
            }
          />
        </Field.Root>
        <IconButton
          size="sm"
          variant="subtle"
          aria-label={t("generator.reset")}
          title={t("generator.reset")}
          onClick={() => onChange(fresh())}
        >
          <LuRotateCcw />
        </IconButton>
      </HStack>
    </Stack>
  )
}

function OptionField({
  spec,
  options,
  resolved,
  onChange,
}: FieldsProps & { spec: OptionSpec; resolved: Resolved }) {
  const { t } = useTranslation()
  const label = (value: string) => t(`generator.values.${spec.id}.${value}`)
  const sized = spec.id === "size"
  const own = options.custom && sized ? CUSTOM : (options.picks[spec.id] ?? RANDOM)
  const items = [
    { value: RANDOM, label: t("generator.random") },
    ...valuesOf(spec).map((value) => ({ value, label: label(value) })),
    ...(sized ? [{ value: CUSTOM, label: t("generator.custom") }] : []),
  ]
  const pick = (value: string) => {
    if (value === CUSTOM) return onChange({ ...options, custom: { width: 40, height: 30 } })
    const picks = { ...options.picks, [spec.id]: value }
    onChange({ ...options, picks, custom: sized ? null : options.custom })
  }
  return (
    <Field.Root minW="0">
      <Field.Label>{t(`generator.options.${spec.id}`)}</Field.Label>
      <Select value={own} items={items} onChange={pick} />
      {own === RANDOM && (
        <Field.HelperText mt="0" fontSize="2xs">
          {label(resolved.picks[spec.id])}
        </Field.HelperText>
      )}
    </Field.Root>
  )
}

function CustomSize({ options, onChange }: FieldsProps) {
  const { t } = useTranslation()
  const custom = options.custom ?? { width: MIN_SIDE, height: MIN_SIDE }
  return (
    <HStack gap="3">
      {(["width", "height"] as const).map((side) => (
        <Field.Root key={side} flex="1">
          <Field.Label>{t(`newMap.${side}`)}</Field.Label>
          <Input
            type="number"
            min={MIN_SIDE}
            max={MAX_SIDE}
            size="sm"
            defaultValue={custom[side]}
            onChange={(e) =>
              onChange({ ...options, custom: { ...custom, [side]: Number(e.currentTarget.value) } })
            }
          />
        </Field.Root>
      ))}
    </HStack>
  )
}
