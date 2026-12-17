export const avatarColors = [
  "#7f1d1d", "#7c2d12", "#713f12", "#365314", "#14532d", "#134e4a",
  "#164e63", "#1e3a8a", "#312e81", "#581c87", "#701a75", "#831843",
] as const;

export function avatarIdentity(id: string, groupId: string, memberIds: string[]) {
  const ids = [...new Set([...memberIds, id])].sort();
  const index = ids.indexOf(id);
  const offset = [...groupId].reduce((hash, char) => (hash * 31 + char.charCodeAt(0)) >>> 0, 0);
  return {
    background: avatarColors[(offset % avatarColors.length + index) % avatarColors.length],
    identifier: ids.length > avatarColors.length ? String(index + 1) : "",
  };
}
