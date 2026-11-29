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
