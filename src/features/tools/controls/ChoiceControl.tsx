import { Box, Text } from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { Select } from "../../../ui/Select"
import { type SegmentedChoice } from "../params"

/** A data-driven `choice` param: a dropdown, for more (or longer) options than fit side by side. */
export function ChoiceControl({
  value,
  labelKey,
  options,
  onChange,
}: {
  value: string
  labelKey: string
  options: SegmentedChoice[]
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Box px="3" py="1.5">
      <Text mb="1.5" fontSize="xs" color="fg.muted">
        {t(labelKey)}
      </Text>
      <Select
        size="xs"
        value={value}
        items={options.map((o) => ({ value: o.value, label: t(o.labelKey) }))}
        onChange={onChange}
      />
    </Box>
  )
}
