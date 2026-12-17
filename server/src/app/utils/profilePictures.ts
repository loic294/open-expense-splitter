export function authProfilePicture(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim() || value.length > 2048) return null;
  try {
    const url = new URL(value);
    if (url.protocol === "https:" && !url.username && !url.password) return url.href;
  } catch {
    // Missing or malformed provider pictures use the initial-based avatar.
  }
  console.warn("[auth] Ignoring invalid provider picture URL");
  return null;
}

export function withoutProfilePictures(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutProfilePictures);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => key !== "picture")
        .map(([key, entry]) => [key, withoutProfilePictures(entry)]),
    );
  }
  return value;
}
