import { useEffect, useState, type FormEvent } from "react";
import type { GroupForm, GroupMember, TemporaryMemberInput } from "../types";
import { memberName } from "../utils/spending";
import EmojiPickerField from "./EmojiPickerField";
import TemporaryMemberInviteButton from "./TemporaryMemberInviteButton";

type GroupMembershipForm = Pick<GroupForm, "memberIds" | "temporaryMembers">;

interface GroupFormCardProps {
  title: string;
  description: string;
  initialForm: GroupForm;
  availableUsers: GroupMember[];
  submitLabel: string;
  saving: boolean;
  message: string | null;
  onSubmit: (form: GroupForm) => Promise<void>;
  onCancel?: () => void;
  onReplaceTemporaryMember?: (memberId: string, userId: string) => Promise<void>;
  onSaveMembers?: (members: GroupMembershipForm) => Promise<void>;
}

export default function GroupFormCard({
  title,
  description,
  initialForm,
  availableUsers,
  submitLabel,
  saving,
  message,
  onSubmit,
  onCancel,
  onReplaceTemporaryMember,
  onSaveMembers,
}: GroupFormCardProps) {
  const [form, setForm] = useState<GroupForm>(initialForm);
  const [temporaryNameInput, setTemporaryNameInput] = useState("");
  const [temporaryEmailInput, setTemporaryEmailInput] = useState("");
  const [replacementTargets, setReplacementTargets] = useState<Record<string, string>>({});
  const [replacingMemberId, setReplacingMemberId] = useState<string | null>(null);
  const [memberMessage, setMemberMessage] = useState<string | null>(null);
  const [savingMembers, setSavingMembers] = useState(false);
  const membersBusy = saving || savingMembers || replacingMemberId !== null;

  useEffect(() => {
    setForm((previous) => ({
      ...previous, id: initialForm.id, name: initialForm.name, emoji: initialForm.emoji,
    }));
  }, [initialForm.id, initialForm.name, initialForm.emoji]);

  useEffect(() => {
    setForm((previous) => ({
      ...previous, memberIds: initialForm.memberIds,
      temporaryMembers: initialForm.temporaryMembers,
    }));
  }, [initialForm.id, initialForm.memberIds, initialForm.temporaryMembers]);

  const changeMembers = async (nextMembers: GroupMembershipForm) => {
    if (membersBusy) return false;
    const previousMembers = {
      memberIds: form.memberIds, temporaryMembers: form.temporaryMembers,
    };
    setForm((previous) => ({ ...previous, ...nextMembers }));
    if (!onSaveMembers) return true;

    setSavingMembers(true);
    setMemberMessage(null);
    try {
      await onSaveMembers(nextMembers);
      setMemberMessage("Members saved.");
      return true;
    } catch (error) {
      console.error("Failed to save group members", error);
      setForm((previous) => ({ ...previous, ...previousMembers }));
      setMemberMessage(error instanceof Error ? error.message : "Failed to save group members");
      return false;
    } finally {
      setSavingMembers(false);
    }
  };

  const addTemporaryMember = async () => {
    const name = temporaryNameInput.trim();
    const email = temporaryEmailInput.trim().toLowerCase();
    if (!name) {
      return;
    }

    const item: TemporaryMemberInput = {
      name,
      email,
    };

    const saved = await changeMembers({
      memberIds: form.memberIds,
      temporaryMembers: [...form.temporaryMembers, item],
    });
    if (saved) {
      setTemporaryNameInput("");
      setTemporaryEmailInput("");
    }
  };

  const removeTemporaryMember = (index: number) => {
    void changeMembers({
      memberIds: form.memberIds,
      temporaryMembers: form.temporaryMembers.filter((_, idx) => idx !== index),
    });
  };

  const handleToggleMember = (memberId: string) => {
    void changeMembers({
      temporaryMembers: form.temporaryMembers,
      memberIds: form.memberIds.includes(memberId)
        ? form.memberIds.filter((id) => id !== memberId)
        : [...form.memberIds, memberId],
    });
  };

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    if (membersBusy) return;
    await onSubmit(form);
  };

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <section className="card card-border bg-base-100 rounded-md w-full">
        <div className="card-body p-3 md:p-4 gap-3">
          <h2 className="card-title text-base">{title}</h2>
          <p className="text-sm text-base-content/70">{description}</p>

          <div className="flex flex-col gap-3">
            <fieldset className="fieldset">
              <legend className="fieldset-legend">Group name</legend>
              <input
                className="input input-sm w-full"
                value={form.name}
                onChange={(event) =>
                  setForm((prev) => ({ ...prev, name: event.target.value }))
                }
                placeholder="Weekend trip"
                required
              />
            </fieldset>

            <fieldset className="fieldset">
              <legend className="fieldset-legend">Emoji</legend>
              <EmojiPickerField
                label="Choose group emoji"
                value={form.emoji}
                onChange={(emoji) =>
                  setForm((prev) => ({ ...prev, emoji }))
                }
                disabled={saving}
              />
            </fieldset>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="btn btn-sm btn-primary"
              disabled={membersBusy}
            >
              {saving ? "Saving..." : submitLabel}
            </button>
            {onCancel && (
              <button type="button" className="btn btn-sm" disabled={membersBusy} onClick={onCancel}>
                Cancel
              </button>
            )}
          </div>
          {message && (
            <div role="status" aria-live="polite" aria-atomic="true" className="alert alert-soft">
              <span>{message}</span>
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="group-members-heading" className="card card-border bg-base-100 rounded-md w-full">
        <div className="card-body p-3 md:p-4 gap-3">
          <h2 id="group-members-heading" className="card-title text-base">Members</h2>
          <p className="text-sm text-base-content/70">
            {onSaveMembers
              ? "Membership changes save automatically. Add a temporary member to create their invite link."
              : "Select known contacts or add temporary members, then create the group to generate their invite links."}
            {" "}Accepting an invite carries over their expenses in your groups automatically.
          </p>
          <fieldset className="fieldset">
            <legend className="fieldset-legend">Known contacts</legend>
            <div className="flex flex-col gap-2 rounded-md border border-base-300 p-3">
              {availableUsers.length > 0 ? (
                availableUsers.map((member) => (
                  <label
                    key={member.id}
                    className="label cursor-pointer justify-start gap-3"
                  >
                    <input
                      type="checkbox"
                      className="checkbox checkbox-sm"
                      checked={form.memberIds.includes(member.id)}
                      disabled={membersBusy}
                      onChange={() => handleToggleMember(member.id)}
                    />
                    <span>
                      {memberName(member)}
                      {member.email ? ` (${member.email})` : ""}
                    </span>
                  </label>
                ))
              ) : (
                <p className="text-sm text-base-content/70">
                  No known contacts yet. Use the Profile page to generate invite
                  links and connect users first.
                </p>
              )}
            </div>
          </fieldset>

          <fieldset className="fieldset">
            <legend className="fieldset-legend">Temporary members</legend>
            <div className="rounded-md border border-base-300 p-3 flex flex-col gap-3">
              <div className="grid gap-2 md:grid-cols-[2fr_2fr_auto]">
                <input
                  className="input input-sm w-full"
                  value={temporaryNameInput}
                  onChange={(event) =>
                    setTemporaryNameInput(event.target.value)
                  }
                  placeholder="Display name"
                  aria-label="Temporary member display name"
                  disabled={membersBusy}
                />
                <input
                  className="input input-sm w-full"
                  value={temporaryEmailInput}
                  onChange={(event) =>
                    setTemporaryEmailInput(event.target.value)
                  }
                  placeholder="optional-email@example.com"
                  aria-label="Temporary member email (optional)"
                  disabled={membersBusy}
                />
                <button
                  type="button"
                  className="btn btn-sm btn-outline"
                  onClick={addTemporaryMember}
                  disabled={membersBusy}
                >
                  {savingMembers ? "Saving..." : "Add"}
                </button>
              </div>
              <div className="flex flex-col gap-2">
                {form.temporaryMembers.length > 0 ? (
                  form.temporaryMembers.map((member, index) => (
                    <div
                      key={member.id || `new-${index}`}
                      className="flex flex-col gap-2 rounded-md border border-base-300 px-3 py-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm">
                          {member.name}
                          {member.email ? ` (${member.email})` : ""}
                        </span>
                        <button
                          type="button"
                          className="btn btn-xs"
                          disabled={membersBusy}
                          onClick={() => removeTemporaryMember(index)}
                        >
                          Remove
                        </button>
                      </div>
                      {member.id && onReplaceTemporaryMember && (
                        <div className="flex flex-col lg:flex-row gap-3 lg:items-start lg:justify-between">
                          <TemporaryMemberInviteButton disabled={membersBusy} member={{
                            id: member.id, name: member.name, email: member.email,
                            picture: null, is_temporary: 1,
                          }} />
                          <div className="flex flex-col sm:flex-row gap-2">
                            <select
                              className="select select-sm w-full sm:w-64"
                              value={replacementTargets[member.id] || ""}
                              aria-label={`Replacement contact for ${member.name}`}
                              disabled={membersBusy}
                              onChange={(event) => {
                                const memberId = member.id;
                                if (!memberId) return;
                                setReplacementTargets((previous) => ({
                                  ...previous, [memberId]: event.target.value,
                                }));
                              }}
                            >
                              <option value="">Select contact to replace...</option>
                              {availableUsers.map((contact) => (
                                <option key={contact.id} value={contact.id}>{memberName(contact)}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              className="btn btn-sm btn-secondary"
                              disabled={membersBusy || !replacementTargets[member.id]}
                              onClick={async () => {
                                if (!member.id || !replacementTargets[member.id]) return;
                                setReplacingMemberId(member.id);
                                setMemberMessage(null);
                                try {
                                  await onReplaceTemporaryMember(
                                    member.id,
                                    replacementTargets[member.id],
                                  );
                                  setMemberMessage("Temporary member replaced successfully.");
                                } catch (error) {
                                  console.error("Failed to replace temporary member", error);
                                  setMemberMessage(
                                    error instanceof Error
                                      ? error.message
                                      : "Failed to replace temporary member",
                                  );
                                } finally {
                                  setReplacingMemberId(null);
                                }
                              }}
                            >
                              {replacingMemberId === member.id ? "Replacing..." : "Replace"}
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  ))
                ) : (
                  <p className="text-sm text-base-content/60">
                    Add temporary members when someone has expenses but no
                    account yet.
                  </p>
                )}
              </div>
            </div>
          </fieldset>
          {memberMessage && <p role="status" aria-live="polite" className="text-sm">{memberMessage}</p>}
        </div>
      </section>

    </form>
  );
}
