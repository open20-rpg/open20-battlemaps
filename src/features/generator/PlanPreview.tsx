import { useEffect, useRef } from "react"
import { Flex, Spinner } from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { drawPreview } from "./preview"
import { type Generated } from "./useGeneratedMap"

/** Pixels of the plan's longest side. */
const PREVIEW_PX = 960

/** The map's plan, dimmed while another one is on its way. */
export function PlanPreview({ made, busy }: { made: Generated | null; busy: boolean }) {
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
