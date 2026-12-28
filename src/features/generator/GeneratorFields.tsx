import { useState } from "react"
import {
  Button,
  Field,
  HStack,
  IconButton,
  Input,
  SimpleGrid,
  Stack,
  Text,
  Wrap,
} from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { LuChevronDown, LuChevronRight, LuRotateCcw } from "react-icons/lu"
import { Select } from "../../ui/Select"
import { recipeLabel } from "../rooms/labels"
import { type MapOption } from "./kinds"
import { MAX_SIDE, MIN_SIDE, RANDOM, SIZE, type GeneratorOptions, type Resolved } from "./options"

/** The size's own value for one typed in. */
const CUSTOM = "custom"

interface FieldsProps {
  options: GeneratorOptions
  resolved: Resolved
  onChange: (options: GeneratorOptions) => void
}

/** What the kind picked can be asked for; only its size, while the kind is up to chance. */
export function GeneratorFields({ options, resolved, onChange }: FieldsProps) {
  const { t } = useTranslation()
  const [advanced, setAdvanced] = useState(false)
  const all = resolved.kind.kind.options
  const size = all.find((o) => o.id === SIZE)
  const own = options.kind === RANDOM ? [] : all.filter((o) => o !== size)
  const more = own.filter((o) => o.advanced)
  const field = (option: MapOption) => (
    <OptionField
      key={option.id}
      option={option}
      options={options}
      resolved={resolved}
      onChange={onChange}
    />
  )
  return (
    <Stack gap="4">
      {size !== undefined && <SizeField option={size} options={options} onChange={onChange} />}
      <SimpleGrid columns={2} gap="3">
        {own.filter((o) => !o.advanced).map(field)}
      </SimpleGrid>
      {options.kind === RANDOM && (
        <Text fontSize="xs" color="fg.muted">
          {t("generator.surpriseHint")}
        </Text>
      )}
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
          onClick={() => onChange({ ...options, picks: {}, custom: null })}
        >
          <LuRotateCcw />
        </IconButton>
      </HStack>
    </Stack>
  )
}

function OptionField({ option, options, resolved, onChange }: FieldsProps & { option: MapOption }) {
  const { t } = useTranslation()
  const own = options.picks[option.id] ?? RANDOM
  const names = option.values.map((v) => ({ value: v.id, label: t(recipeLabel(v.name)) }))
  const rolled = names.find((n) => n.value === resolved.picks[option.id])?.label
  const items = [{ value: RANDOM, label: t("generator.random") }, ...names]
  return (
    <Field.Root minW="0">
      <Field.Label>{t(recipeLabel(option.name))}</Field.Label>
      <Select
        value={own}
        items={items}
        onChange={(value) =>
          onChange({ ...options, picks: { ...options.picks, [option.id]: value } })
        }
      />
      {own === RANDOM && (
        <Field.HelperText mt="0" fontSize="2xs">
          {rolled}
        </Field.HelperText>
      )}
    </Field.Root>
  )
}

interface SizeProps {
  options: GeneratorOptions
  onChange: (options: GeneratorOptions) => void
}

/** The size, as buttons: it's what every kind has, and what's changed the most. */
function SizeField({ option, options, onChange }: SizeProps & { option: MapOption }) {
  const { t } = useTranslation()
  const own = options.custom ? CUSTOM : (options.picks[SIZE] ?? RANDOM)
  const choices = [
    { value: RANDOM, label: t("generator.random") },
    ...option.values.map((v) => ({ value: v.id, label: t(recipeLabel(v.name)) })),
    { value: CUSTOM, label: t("generator.custom") },
  ]
  const pick = (value: string) => {
    if (value === CUSTOM) return onChange({ ...options, custom: { width: 40, height: 30 } })
    onChange({ ...options, picks: { ...options.picks, [SIZE]: value }, custom: null })
  }
  return (
    <Stack gap="2" role="group" aria-label={t(recipeLabel(option.name))}>
      <Text fontSize="sm" fontWeight="medium">
        {t(recipeLabel(option.name))}
      </Text>
      <Wrap gap="1.5">
        {choices.map(({ value, label }) => (
          <Button
            key={value}
            size="xs"
            variant={own === value ? "solid" : "subtle"}
            colorPalette={own === value ? "brand" : undefined}
            aria-pressed={own === value}
            onClick={() => pick(value)}
          >
            {label}
          </Button>
        ))}
      </Wrap>
      {options.custom && (
        <CustomSize
          custom={options.custom}
          onChange={(custom) => onChange({ ...options, custom })}
        />
      )}
    </Stack>
  )
}

interface Sides {
  width: number
  height: number
}

function CustomSize({ custom, onChange }: { custom: Sides; onChange: (custom: Sides) => void }) {
  const { t } = useTranslation()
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
            onChange={(e) => onChange({ ...custom, [side]: Number(e.currentTarget.value) })}
          />
        </Field.Root>
      ))}
    </HStack>
  )
}
