import type { ReactNode } from "react"
import { Center, chakra, Grid, Text } from "@chakra-ui/react"
import { useTranslation } from "react-i18next"
import { LuDices } from "react-icons/lu"
import { Thumbnail } from "../../ui/Thumbnail"
import { thumbUrl } from "../library/api"
import { recipeLabel } from "../rooms/labels"
import { type LoadedKind } from "./kinds"
import { RANDOM } from "./options"

/** The kinds of maps there are, by their pictures, and one for leaving it to chance. */
export function KindGallery({
  kinds,
  onPick,
}: {
  kinds: readonly LoadedKind[]
  onPick: (kind: string) => void
}) {
  const { t } = useTranslation()
  return (
    <Grid templateColumns="repeat(auto-fill, minmax(128px, 1fr))" gap="3">
      <KindCard name={t("generator.surprise")} onClick={() => onPick(RANDOM)}>
        <Center w="full" aspectRatio={4 / 3} borderRadius="md" bg="brand.muted" color="brand.fg">
          <LuDices size={44} />
        </Center>
      </KindCard>
      {kinds.map(({ key, kind, preview }) => (
        <KindCard key={key} name={t(recipeLabel(kind.name))} onClick={() => onPick(key)}>
          <Thumbnail src={preview && thumbUrl(preview)} w="full" aspectRatio={4 / 3} />
        </KindCard>
      ))}
    </Grid>
  )
}

function KindCard({
  name,
  onClick,
  children,
}: {
  name: string
  onClick: () => void
  children: ReactNode
}) {
  return (
    <chakra.button
      type="button"
      onClick={onClick}
      cursor="pointer"
      p="1.5"
      borderRadius="lg"
      borderWidth="1px"
      borderColor="panel.border"
      _hover={{ borderColor: "brand.fg", bg: "panel.rowHover" }}
      _focusVisible={{ borderColor: "brand.fg", bg: "panel.rowHover" }}
    >
      {children}
      <Text fontSize="sm" fontWeight="medium" mt="1.5" mb="0.5" truncate>
        {name}
      </Text>
    </chakra.button>
  )
}
