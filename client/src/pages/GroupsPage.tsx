import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { useAppData } from "../context/AppDataContext";
import { memberName } from "../utils/spending";

export default function GroupsPage() {
  const { groups, loadingGroups, groupsError, refreshGroups, rememberGroupId } =
    useAppData();

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-3 md:py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Your groups</h1>
          <p className="mt-1 text-sm text-base-content/70">
            Choose a group to manage your shared expenses.
          </p>
        </div>
        <Link to="/groups/new" className="btn btn-primary btn-sm">
          Create new group
        </Link>
      </div>

      {groupsError && (
        <div role="alert" className="alert alert-error alert-soft">
          <span>{groupsError}</span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={loadingGroups}
            onClick={() => void refreshGroups()}
          >
            Retry
          </button>
        </div>
      )}

      {loadingGroups ? (
        <div role="status" className="flex justify-center py-12">
          <span className="loading loading-spinner" aria-hidden="true" />
          <span className="sr-only">Loading groups...</span>
        </div>
      ) : groups.length > 0 ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {groups.map((group) => (
            <section
              key={group.id}
              aria-labelledby={`group-${group.id}`}
              className="card card-border bg-base-100"
            >
              <div className="card-body gap-5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="shrink-0 text-3xl" aria-hidden="true">
                    {group.emoji}
                  </span>
                  <h2
                    id={`group-${group.id}`}
                    className="card-title min-w-0 break-words"
                  >
                    {group.name}
                  </h2>
                </div>
                <div className="space-y-2">
                  <ul
                    aria-label="Group members"
                    className="flex flex-wrap gap-1"
                  >
                    {group.members.map((member) => (
                      <li
                        key={member.id}
                        className="tooltip"
                        data-tip={memberName(member)}
                      >
                        <div className="avatar avatar-placeholder">
                          <div className="w-9 rounded-full bg-base-200 text-base-content/70">
                            {member.picture ? (
                              <img
                                src={member.picture}
                                alt={memberName(member)}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <span
                                role="img"
                                aria-label={memberName(member)}
                                className="text-xs font-medium"
                              >
                                {memberName(member).trim()[0]?.toUpperCase() || "U"}
                              </span>
                            )}
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-base-content/60">
                    {group.members.length}{" "}
                    {group.members.length === 1 ? "member" : "members"}
                  </p>
                </div>
                <div className="card-actions mt-auto">
                  <Link
                    to={`/groups/${group.id}`}
                    className="btn btn-ghost btn-sm w-fit"
                    onClick={() => rememberGroupId(group.id)}
                  >
                    Open group <ArrowRight size={16} aria-hidden="true" />
                  </Link>
                </div>
              </div>
            </section>
          ))}
        </div>
      ) : !groupsError ? (
        <div className="rounded-box border border-base-300 bg-base-100 px-6 py-12 text-center">
          <h2 className="text-lg font-semibold">No groups yet</h2>
          <p className="mt-2 text-sm text-base-content/70">
            Create your first group to start sharing expenses.
          </p>
        </div>
      ) : null}
    </div>
  );
}
