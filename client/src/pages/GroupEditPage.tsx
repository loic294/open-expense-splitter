import { useMemo, useState, useEffect } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { useApiCall } from "../api";
import ColumnVisibilityCard from "../components/ColumnVisibilityCard";
import CategoryTagEmojiCard from "../components/CategoryTagEmojiCard";
import GroupFormCard from "../components/GroupFormCard";
import ThemeSettingsCard from "../components/ThemeSettingsCard";
import { useAppData } from "../context/AppDataContext";
import type { GroupForm, TransactionColumnType } from "../types";

export default function GroupEditPage() {
  const { groupId } = useParams();
  const {
    availableUsers,
    getGroupById,
    refreshGroups,
    saveGroup,
    saveVisibleColumns,
  } = useAppData();
  const apiCall = useApiCall();
  const navigate = useNavigate();
  const [saving, setSaving] = useState(false);
  const [savingColumns, setSavingColumns] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const group = getGroupById(groupId);

  const [categories, setCategories] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);

  useEffect(() => {
    const fetchCategoriesAndTags = async () => {
      if (!group?.id) return;
      try {
        const data = (await apiCall(`/api/spendings?batchId=${group.id}`)) as {
          categories?: string[];
          tags?: string[];
        };
        setCategories(data.categories || []);
        setTags(data.tags || []);
      } catch (error) {
        console.error("Failed to fetch categories and tags", error);
      }
    };

    fetchCategoriesAndTags();
  }, [group?.id, apiCall]);

  const initialForm = useMemo<GroupForm>(
    () => ({
      id: group?.id,
      name: group?.name || "",
      emoji: group?.emoji || "💸",
      memberIds:
        group?.members
          .filter((member) => !member.is_temporary)
          .map((member) => member.id) || [],
      temporaryMembers:
        group?.members
          .filter((member) => !!member.is_temporary)
          .map((member) => ({
            id: member.id,
            name: member.name || "",
            email: member.temporary_email || member.email || "",
          })) || [],
    }),
    [group],
  );

  if (!group) {
    return <Navigate to="/" replace />;
  }

  if (!group.canEdit) {
    return (
      <div className="alert alert-warning">
        <span>You do not have permission to edit this group.</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="sr-only">Group settings: {group.name}</h1>
      <ThemeSettingsCard group={group} />
      <GroupFormCard
        title="Update group"
        description="Set the group name, emoji, and members."
        initialForm={initialForm}
        availableUsers={availableUsers}
        submitLabel="Update group"
        saving={saving}
        message={message}
        onSubmit={async (form) => {
          try {
            setSaving(true);
            setMessage(null);
            await saveGroup(form, group.id);
            setMessage("Group updated");
          } catch (error) {
            setMessage(
              error instanceof Error ? error.message : "Failed to save group",
            );
          } finally {
            setSaving(false);
          }
        }}
        onReplaceTemporaryMember={async (memberId, userId) => {
          await apiCall(
            `/api/groups/${encodeURIComponent(group.id)}/temporary-members/${encodeURIComponent(memberId)}/replace`,
            { method: "POST", body: JSON.stringify({ userId }) },
          );
          await refreshGroups();
        }}
        onSaveMembers={async (members) => {
          await saveGroup({
            id: group.id, name: group.name, emoji: group.emoji, ...members,
          }, group.id);
        }}
        onCancel={() => navigate(`/groups/${group.id}`)}
      />

      <CategoryTagEmojiCard
        groupId={group.id}
        categories={categories}
        tags={tags}
      />

      <ColumnVisibilityCard
        title="Visible columns"
        description="Choose which columns to display in the transaction table."
        initialVisibleColumns={
          group.visibleColumns || [
            "name",
            "amount",
            "currency",
            "paid_by",
            "date",
            "category",
            "split",
            "description",
          ]
        }
        saving={savingColumns}
        onSave={async (columns: TransactionColumnType[]) => {
          try {
            setSavingColumns(true);
            await saveVisibleColumns(group.id, columns);
          } finally {
            setSavingColumns(false);
          }
        }}
      />
    </div>
  );
}
