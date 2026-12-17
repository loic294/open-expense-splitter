import { useState } from "react";
import { avatarIdentity } from "../utils/avatars";

type AvatarMember = { id: string; name?: string | null; email?: string | null; picture?: string | null };

export default function MemberAvatar({ member, groupId = "", memberIds = [], size = "md", decorative = false }: {
  member: AvatarMember; groupId?: string; memberIds?: string[]; size?: "xs" | "sm" | "md" | "lg"; decorative?: boolean;
}) {
  const [failedPicture, setFailedPicture] = useState<string | null>(null);
  const label = member.name || member.email || "Temporary member";
  const initials = label.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase() || "U";
  const identity = avatarIdentity(member.id, groupId, memberIds);
  const sizeClass = { xs: "w-5 h-5 text-[8px]", sm: "w-6 h-6 text-[9px]", md: "w-8 h-8 text-[10px]", lg: "w-14 h-14 text-sm" }[size];
  return <span className="avatar shrink-0" role={decorative ? undefined : "img"} aria-hidden={decorative || undefined}
    aria-label={decorative ? undefined : `${label}${identity.identifier ? `, member ${identity.identifier}` : ""}`} title={label}>
    <span className={`${sizeClass} rounded-full overflow-hidden inline-flex! items-center justify-center font-semibold`}
      style={{ backgroundColor: identity.background, color: "#ffffff" }}>
      {member.picture && member.picture !== failedPicture
        ? <img src={member.picture} alt="" aria-hidden="true" loading="lazy" referrerPolicy="no-referrer"
            className="w-full h-full object-cover" onError={() => setFailedPicture(member.picture || null)} />
        : <span aria-hidden="true">{initials}{identity.identifier && <span className="ml-0.5">{identity.identifier}</span>}</span>}
    </span>
  </span>;
}
