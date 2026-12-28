import { useAuth0 } from "@auth0/auth0-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Outlet, useLocation, useNavigate, useParams } from "react-router-dom";
import logo from "../assets/OpenExpenseSplitterLogo.svg";
import { useAppData } from "../context/AppDataContext";
import NavbarActionsContext from "../context/NavbarActionsContext";
import OfflineStatus from "./OfflineStatus";
import { useOffline } from "../offline/context";
import MemberAvatar from "./MemberAvatar";
import OnboardingGuide from "./OnboardingGuide";
import { getWebsiteUrl, isInvitePath } from "../utils/authRoutes";

export default function AppShell() {
  const { logout } = useAuth0();
  const { user, online, clearSession } = useOffline();
  const {
    bootstrapping,
    groups,
    loadingGroups,
    profile,
    getGroupById,
    getPreferredGroupId,
    rememberGroupId,
    completeOnboarding,
  } = useAppData();
  const navigate = useNavigate();
  const location = useLocation();
  const params = useParams();
  const [navbarActionsEl, setNavbarActionsEl] = useState<HTMLDivElement | null>(
    null,
  );
  const groupsDropdownRef = useRef<HTMLDetailsElement>(null);
  const userDropdownRef = useRef<HTMLDetailsElement>(null);
  const menuToggleRef = useRef<HTMLButtonElement>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [replayGuide, setReplayGuide] = useState(false);
  const [logoutError, setLogoutError] = useState<string>();
  const restoreGuideFocus = useCallback(() => {
    const summary = userDropdownRef.current?.querySelector("summary");
    if (summary?.getClientRects().length) summary.focus();
    else menuToggleRef.current?.focus();
  }, []);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const currentGroup = getGroupById(params.groupId);
  const fallbackGroup = getGroupById(getPreferredGroupId());
  const activeGroup = currentGroup || fallbackGroup;
  const isProfileRoute = location.pathname === "/profile";
  const isGroupsRoute = location.pathname === "/";

  const closeDropdowns = () => {
    if (groupsDropdownRef.current) groupsDropdownRef.current.open = false;
    if (userDropdownRef.current) userDropdownRef.current.open = false;
    setMobileMenuOpen(false);
  };

  return (
    <NavbarActionsContext.Provider value={navbarActionsEl}>
      <div className="flex flex-col min-h-screen bg-base-200">
        <header className="navbar bg-base-100 border-b border-base-300 px-3 md:px-6 sticky top-0 z-10 shadow-sm">
          <div className="w-full flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              className="flex min-w-0 items-center gap-2 text-sm md:text-lg font-semibold cursor-pointer"
              onClick={() => {
                closeDropdowns();
                navigate("/");
              }}
            >
              <img
                src={logo}
                alt="Open Expense Splitter logo"
                className="h-8 w-8"
              />
              <span>Open Expense Splitter</span>
            </button>

            <button
              ref={menuToggleRef}
              type="button"
              className="btn btn-ghost btn-square md:hidden"
              aria-label={mobileMenuOpen ? "Close main menu" : "Open main menu"}
              aria-expanded={mobileMenuOpen}
              aria-controls="main-navigation"
              onClick={() => setMobileMenuOpen((open) => !open)}
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <path
                  d={
                    mobileMenuOpen
                      ? "M6 6l12 12M6 18L18 6"
                      : "M4 6h16M4 12h16M4 18h16"
                  }
                />
              </svg>
            </button>
            <nav
              id="main-navigation"
              aria-label="Main navigation"
              className={`${mobileMenuOpen ? "flex" : "hidden"} w-full flex-wrap items-center gap-2 border-t border-base-300 pt-3 pb-2 md:flex md:w-auto md:border-0 md:p-0`}
              onKeyDown={(event) => {
                if (event.key === "Escape") closeDropdowns();
              }}
            >
              <div
                ref={(el) => setNavbarActionsEl(el)}
                className="flex w-full flex-wrap items-center gap-2 md:w-auto"
              />
              <details
                className="dropdown dropdown-end"
                ref={groupsDropdownRef}
              >
                <summary
                  className="btn min-h-11 md:min-h-8 md:btn-sm gap-2"
                  aria-label={
                    isGroupsRoute
                      ? "Your groups"
                      : `Group: ${loadingGroups ? "Loading groups" : activeGroup?.name || "Create your first group"}`
                  }
                >
                  {!isGroupsRoute && <span>{activeGroup?.emoji || "💸"}</span>}
                  <span className="max-w-40 truncate">
                    {loadingGroups
                      ? "Loading groups..."
                      : isGroupsRoute
                        ? "Your groups"
                        : activeGroup?.name || "Create your first group"}
                  </span>
                </summary>
                <ul className="menu dropdown-content left-0 md:left-auto z-50 mt-2 w-64 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 p-2 shadow-sm">
                  <li>
                    <button
                      type="button"
                      className={isGroupsRoute ? "menu-active" : ""}
                      onClick={() => {
                        navigate("/");
                        closeDropdowns();
                      }}
                    >
                      All groups
                    </button>
                  </li>
                  {groups.length > 0 ? (
                    groups.map((group) => (
                      <li key={group.id}>
                        <button
                          type="button"
                          className={
                            !isGroupsRoute && activeGroup?.id === group.id
                              ? "menu-active"
                              : ""
                          }
                          onClick={() => {
                            rememberGroupId(group.id);
                            navigate(`/groups/${group.id}`);
                            closeDropdowns();
                          }}
                        >
                          <span>{group.emoji}</span>
                          <span>{group.name}</span>
                        </button>
                      </li>
                    ))
                  ) : (
                    <li className="menu-title">
                      <span>No groups yet</span>
                    </li>
                  )}
                  <li>
                    <button
                      type="button"
                      onClick={() => {
                        navigate("/groups/new");
                        closeDropdowns();
                      }}
                    >
                      Create new group
                    </button>
                  </li>
                  {!isGroupsRoute && activeGroup?.canEdit && (
                    <li>
                      <button
                        type="button"
                        onClick={() => {
                          navigate(`/groups/${activeGroup.id}/edit`);
                          closeDropdowns();
                        }}
                      >
                        Group settings
                      </button>
                    </li>
                  )}
                </ul>
              </details>

              <details className="dropdown dropdown-end" ref={userDropdownRef}>
                <summary
                  className="btn min-h-11 md:min-h-8 md:btn-sm gap-2"
                  aria-label={`User profile menu for ${profile.name || profile.email || user?.name || user?.email || "user"}`}
                >
                  <MemberAvatar member={{ id: user?.sub || profile.email, ...profile }} size="sm" />
                  <span className="text-sm text-base-content/70 hidden sm:inline max-w-40 truncate">
                    {profile.name || profile.email || user?.name || user?.email}
                  </span>
                </summary>
                <ul className="menu dropdown-content right-0 z-50 mt-2 w-52 max-w-[calc(100vw-2rem)] rounded-box border border-base-300 bg-base-100 p-2 shadow-sm">
                  <li>
                    <button type="button" onClick={() => { closeDropdowns(); setReplayGuide(true); }}>Getting started guide</button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={isProfileRoute ? "menu-active" : ""}
                      onClick={() => {
                        navigate("/profile");
                        closeDropdowns();
                      }}
                    >
                      Profile
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      className={location.pathname === "/about" ? "menu-active" : ""}
                      onClick={() => {
                        navigate("/about");
                        closeDropdowns();
                      }}
                    >
                      About
                    </button>
                  </li>
                  <li>
                    <button
                      type="button"
                      onClick={async () => {
                        closeDropdowns();
                        setLogoutError(undefined);
                        try {
                          clearSession();
                          await logout({
                            logoutParams: { returnTo: getWebsiteUrl() },
                            ...(online ? {} : { openUrl: false }),
                          });
                          if (!online) navigate("/login", { replace: true });
                        } catch (error) {
                          console.error("[auth] Logout failed", error);
                          setLogoutError("Could not finish signing out. Please try Logout again.");
                        }
                      }}
                    >
                      Logout
                    </button>
                  </li>
                </ul>
              </details>
            </nav>
          </div>
        </header>
        <OfflineStatus />
        {logoutError && <div role="alert" className="alert alert-error m-3">{logoutError}</div>}
        {!bootstrapping && !!profile.email && !isInvitePath(location.pathname) &&
          (replayGuide || profile.onboarding_completed === 0) &&
          <OnboardingGuide restoreFocus={restoreGuideFocus} onComplete={async () => {
            if (profile.onboarding_completed === 0) await completeOnboarding();
            setReplayGuide(false);
          }} />}

        <main id="main-content" className="w-full p-3 md:p-4 flex-1">
          {bootstrapping ? (
            <div className="min-h-[40vh] flex items-center justify-center" role="status">
              <span className="loading loading-spinner loading-lg" aria-hidden="true" />
              <span className="sr-only">Loading saved data...</span>
            </div>
          ) : <Outlet />}
        </main>

      </div>
    </NavbarActionsContext.Provider>
  );
}
