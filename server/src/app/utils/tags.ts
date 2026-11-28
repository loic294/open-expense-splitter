export function parseTags(value: string): string[] {
  return value
    .split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/)
    .map((tag) => tag.trim())
    .map((tag) =>
      tag.startsWith('"') && tag.endsWith('"')
        ? tag.slice(1, -1).replace(/""/g, '"').trim()
        : tag,
    )
    .filter(Boolean);
}
