import type { JSONContent } from '@tiptap/core'
import type { Node as PmNode, Schema } from '@tiptap/pm/model'

/**
 * Vero se il documento `doc` di un editor ha già il contenuto `content`.
 * Si confronta il contenuto, non il testo JSON: i documenti che arrivano
 * dalla libreria Rust hanno le chiavi in ordine alfabetico, e il confronto
 * dei testi JSON li trovava sempre diversi da quelli dell'editor. Così ogni
 * editor riscriveva il suo documento quando compariva e a ogni
 * ricaricamento dei dati, e il cursore di chi stava scrivendo saltava in
 * fondo al testo (14 dicembre 2026). Un contenuto che lo schema non accetta
 * conta come diverso.
 */
export function hasContent(doc: PmNode, schema: Schema, content: JSONContent): boolean {
  try {
    return doc.eq(schema.nodeFromJSON(content))
  } catch {
    return false
  }
}
