const docsBase = (import.meta.env.VITE_DOCS_URL || "/docs").replace(/\/$/, "");

export function docsUrl(path = "") {
  return `${docsBase}/${path.replace(/^\//, "")}`;
}
