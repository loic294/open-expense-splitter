const unauthenticatedPaths = new Set(["/", "/login", "/terms", "/privacy"]);

export function isInvitePath(pathname: string) {
  return /^\/invites\/(?:platform|group)\/[^/]+\/?$/.test(pathname);
}

export function isUnauthenticatedPath(pathname: string) {
  return unauthenticatedPaths.has(pathname) || isInvitePath(pathname);
}

export function getBaseUrl() {
  return window.location.origin;
}

export function getWebsiteUrl() {
  return import.meta.env.VITE_WEBSITE_URL || window.location.origin;
}
