import i18n from "../../i18n"
import { localText, type LocalText } from "./recipe"

/**
 * Recipes carry their own texts in each language. They're handed to i18next
 * under a namespace of their own, so the controls that take an i18n key show
 * them (and follow a language change) like any other text of the app.
 */
const NAMESPACE = "recipes"
const LANGUAGES = ["es", "en"]

const keys = new Map<string, string>()

/** The i18n key that shows `text` in the app's language. */
export function recipeLabel(text: LocalText | undefined): string {
  const id = JSON.stringify(text ?? "")
  const known = keys.get(id)
  if (known) return known
  const name = `t${keys.size}`
  for (const lng of LANGUAGES) {
    i18n.addResourceBundle(lng, NAMESPACE, { [name]: localText(text, lng) }, true, true)
  }
  const key = `${NAMESPACE}:${name}`
  keys.set(id, key)
  return key
}
