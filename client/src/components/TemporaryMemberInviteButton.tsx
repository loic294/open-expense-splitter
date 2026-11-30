import { useState } from "react";
import { useAppData } from "../context/AppDataContext";
import type { ContactInvite, GroupMember } from "../types";
import { memberName } from "../utils/spending";

export default function TemporaryMemberInviteButton({
  member,
  disabled = false,
}: {
  member: GroupMember;
  disabled?: boolean;
}) {
  const { createPlatformInvite } = useAppData();
  const [invite, setInvite] = useState<ContactInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const name = memberName(member);

  return (
    <div className="flex flex-col gap-2 min-w-0">
      <button
        type="button"
        className="btn btn-sm btn-primary w-fit"
        aria-label={`${invite ? "Copy" : "Create"} invite link for ${name}`}
        disabled={busy || disabled}
        onClick={async () => {
          setBusy(true);
          setMessage(null);
          let nextInvite = invite;
          try {
            if (!nextInvite) {
              nextInvite = await createPlatformInvite(
                member.temporary_email || member.email || undefined,
                member.id,
              );
              setInvite(nextInvite);
            }
            await navigator.clipboard.writeText(nextInvite.inviteUrl);
            setMessage("Invite link copied to clipboard.");
          } catch (error) {
            console.error("Failed to create or copy temporary member invite", error);
            setMessage(
              nextInvite
                ? "Could not copy the invite link. Copy it from the field below."
                : error instanceof Error
                  ? error.message
                  : "Failed to create invite",
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Working..." : invite ? "Copy invite link" : "Create invite link"}
      </button>
      {message && (
        <p role="status" aria-live="polite" className="text-sm">
          {message}
        </p>
      )}
      {invite && (
        <input
          type="text"
          className="input input-sm w-full"
          aria-label={`Invite link for ${name}`}
          value={invite.inviteUrl}
          readOnly
          onFocus={(event) => event.target.select()}
        />
      )}
    </div>
  );
}
