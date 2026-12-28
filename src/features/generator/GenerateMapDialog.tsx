import { useMemo, useState } from "react"
import { Box, Button, Center, Flex, HStack, Spinner, Stack, Text } from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { LuArrowLeft, LuDices } from "react-icons/lu"
import { Modal } from "../../ui/Modal"
import { useIsPhone } from "../../ui/useIsPhone"
import { EssentialsPrompt } from "../packs/EssentialsPrompt"
import { useEssentialsMissing } from "../packs/useEssentials"
import { recipeLabel } from "../rooms/labels"
import { GeneratorFields } from "./GeneratorFields"
import { KindGallery } from "./KindGallery"
import { type LoadedKind } from "./kinds"
import { openGenerated } from "./open"
import { randomSeed, resolveOptions, type GeneratorOptions } from "./options"
import { PlanPreview } from "./PlanPreview"
import { useGeneratedMap } from "./useGeneratedMap"
import { useMapKinds } from "./useMapKinds"

/**
 * Makes a whole map in two steps: which kind, from their pictures, and then
 * its options, all of them random until they're set, with its plan beside
 * them. It opens as a new map.
 */
export function GenerateMapDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  // Each opening starts over, with another map.
  return open ? <GenerateMapContent onClose={onClose} /> : null
}

function GenerateMapContent({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation()
  const missing = useEssentialsMissing()
  const kinds = useMapKinds()
  const [options, setOptions] = useState<GeneratorOptions | null>(null)
  if (missing || kinds?.length === 0) {
    return (
      <Modal open onClose={onClose} title={t("generator.title")}>
        <Stack gap="4">
          <Text fontSize="sm">
            {t(missing ? "generator.needsEssentials" : "generator.needsUpdate")}
          </Text>
          <EssentialsPrompt />
        </Stack>
      </Modal>
    )
  }
  if (kinds && options) {
    return (
      <OptionsStep
        kinds={kinds}
        options={options}
        onChange={setOptions}
        onBack={() => setOptions(null)}
        onClose={onClose}
      />
    )
  }
  return (
    <Modal open onClose={onClose} title={t("generator.pickKind")} size="xl">
      {kinds ? (
        <KindGallery
          kinds={kinds}
          onPick={(kind) => setOptions({ kind, seed: randomSeed(), picks: {}, custom: null })}
        />
      ) : (
        <Center h="240px">
          <Spinner color="brand.solid" />
        </Center>
      )}
    </Modal>
  )
}

interface StepProps {
  kinds: readonly LoadedKind[]
  options: GeneratorOptions
  onChange: (options: GeneratorOptions) => void
  onBack: () => void
  onClose: () => void
}

function OptionsStep({ kinds, options, onChange, onBack, onClose }: StepProps) {
  const { t } = useTranslation()
  const phone = useIsPhone()
  const resolved = useMemo(() => resolveOptions(options, kinds), [options, kinds])
  const { made, failed } = useGeneratedMap(resolved)
  if (!resolved) return null
  const ready = made?.from === resolved
  const create = () => {
    if (!made) return
    openGenerated(made.map)
    onClose()
  }
  const caption = made && t("generator.tiles", { w: made.map.width, h: made.map.height })
  return (
    <Modal
      open
      onClose={onClose}
      title={t(recipeLabel(resolved.kind.kind.name))}
      size="xl"
      footer={
        <>
          <Button
            variant="ghost"
            mr="auto"
            px={phone ? "2" : undefined}
            aria-label={t("generator.back")}
            onClick={onBack}
          >
            <LuArrowLeft />
            {!phone && t("generator.back")}
          </Button>
          <Button variant="subtle" onClick={() => onChange({ ...options, seed: randomSeed() })}>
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
          <HStack mt="2" justify="center" fontSize="xs" color={failed ? "danger.fg" : "fg.muted"}>
            {failed ? t("generator.failed") : caption}
          </HStack>
        </Box>
        <Box w={phone ? "full" : "300px"} flexShrink={0}>
          <GeneratorFields options={options} resolved={resolved} onChange={onChange} />
        </Box>
      </Flex>
    </Modal>
  )
}
