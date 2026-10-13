type Named = { name: string; es?: { name?: string; text?: string } };

/** Content entries are English with optional Spanish overrides. */
export function localName(entry: Named, locale: string): string {
  return (locale === "es" && entry.es?.name) || entry.name;
}

export function localText(entry: Named & { text: string }, locale: string): string {
  return (locale === "es" && entry.es?.text) || entry.text;
}
