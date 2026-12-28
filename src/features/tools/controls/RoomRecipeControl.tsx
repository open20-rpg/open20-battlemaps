import { Box, chakra, Grid, Input, Text, VStack } from "@chakra-ui/react"
import { useEffect, useState } from "react"
import { useTranslation } from "react-i18next"
import { usePacksStore } from "../../../stores/packsStore"
import { useRoomsStore } from "../../../stores/roomsStore"
import { Thumbnail } from "../../../ui/Thumbnail"
import { thumbUrl } from "../../library/api"
import { localText, type LoadedRecipe } from "../../rooms/recipe"

const plain = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()

/** The recipes whose name, category or tags have every word of `query`, by category. */
function byCategory(recipes: Iterable<LoadedRecipe>, query: string, language: string) {
  const words = plain(query).split(/\s+/).filter(Boolean)
  const groups = new Map<string, { loaded: LoadedRecipe; name: string }[]>()
  for (const loaded of recipes) {
    const { recipe } = loaded
    const name = localText(recipe.name, language)
    const category = localText(recipe.category, language)
    const text = plain([name, category, ...(recipe.tags ?? [])].join(" "))
    if (!words.every((w) => text.includes(w))) continue
    groups.set(category, [...(groups.get(category) ?? []), { loaded, name }])
  }
  return [...groups]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([category, items]) => ({
      category,
      items: items.sort((a, b) => a.name.localeCompare(b.name)),
    }))
}

/** Rooms tool: the packs' recipes with their pictures; picking one makes it the one placed. */
export function RoomRecipeControl({
  value,
  onChange,
}: {
  value: string | null
  onChange: (value: string | null) => void
}) {
  const { t, i18n } = useTranslation()
  const [query, setQuery] = useState("")
  const libraryRev = usePacksStore((s) => s.libraryRev)
  const recipes = useRoomsStore((s) => s.recipes)
  const loaded = useRoomsStore((s) => s.loaded)

  useEffect(() => {
    const { ensureLoaded, prepare } = useRoomsStore.getState()
    void (value ? prepare(value) : ensureLoaded())
  }, [value, libraryRev])

  const groups = byCategory(recipes.values(), query, i18n.language)
  return (
    <VStack align="stretch" gap="2" px="3" py="1.5" flex="1" minH="0">
      <Input
        size="xs"
        value={query}
        placeholder={t("tools.roomSearch")}
        onChange={(e) => setQuery(e.currentTarget.value)}
      />
      <Box flex="1" minH="0" overflowY="auto">
        {loaded && groups.length === 0 && (
          <Text fontSize="xs" color="fg.muted" textAlign="center" py="4">
            {t(recipes.size === 0 ? "tools.noRooms" : "tools.noRoomsFound")}
          </Text>
        )}
        {groups.map(({ category, items }) => (
          <Box key={category} mb="3">
            <Text fontSize="xs" color="fg.muted" mb="1.5">
              {category}
            </Text>
            <Grid templateColumns="repeat(auto-fill, minmax(88px, 1fr))" gap="1.5">
              {items.map((item) => (
                <RecipeCard
                  key={item.loaded.key}
                  name={item.name}
                  preview={item.loaded.preview}
                  selected={item.loaded.key === value}
                  onClick={() => onChange(item.loaded.key)}
                />
              ))}
            </Grid>
          </Box>
        ))}
      </Box>
    </VStack>
  )
}

function RecipeCard({
  name,
  preview,
  selected,
  onClick,
}: {
  name: string
  preview: string | null
  selected: boolean
  onClick: () => void
}) {
  return (
    <chakra.button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      textAlign="left"
      cursor="pointer"
      p="1"
      borderRadius="md"
      borderWidth="1px"
      borderColor={selected ? "brand.fg" : "panel.border"}
      bg={selected ? "panel.rowSelected/50" : undefined}
    >
      <Thumbnail src={preview && thumbUrl(preview)} w="full" aspectRatio="1" />
      <Text fontSize="2xs" lineHeight="1.25" mt="1" lineClamp={2}>
        {name}
      </Text>
    </chakra.button>
  )
}
