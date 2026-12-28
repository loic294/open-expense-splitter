import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import AuthGuard from "./components/AuthGuard";
import Analytics from "./components/Analytics";
import ProtectedAppLayout from "./components/ProtectedAppLayout";
import DomainMigrationNotice from "./components/DomainMigrationNotice";
import GroupCreatePage from "./pages/GroupCreatePage";
import GroupDashboardPage from "./pages/GroupDashboardPage";
import GroupEditPage from "./pages/GroupEditPage";
import GroupInviteConfirmPage from "./pages/GroupInviteConfirmPage";
import HomePage from "./pages/HomePage";
import LoginPage from "./pages/LoginPage";
import GroupsPage from "./pages/GroupsPage";
import PlatformInviteConfirmPage from "./pages/PlatformInviteConfirmPage";
import PrivacyPolicyPage from "./pages/PrivacyPolicyPage";
import ProfilePage from "./pages/ProfilePage";
import TermsOfServicePage from "./pages/TermsOfServicePage";
import AboutPage from "./pages/AboutPage";

export default function App() {
  const isLoginVariant = import.meta.env.VITE_LOGIN_VARIANT === "login";

  return (
    <BrowserRouter>
      <Analytics />
      <DomainMigrationNotice />
      <Routes>
        {/* Public routes */}
        <Route path="/terms" element={<TermsOfServicePage />} />
        <Route path="/privacy" element={<PrivacyPolicyPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route
          path="/home"
          element={isLoginVariant ? <HomePage /> : <Navigate to="/" replace />}
        />

        {/* Protected routes */}
        <Route element={<AuthGuard />}>
          <Route element={<ProtectedAppLayout />}>
            <Route path="/" element={<GroupsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/about" element={<AboutPage />} />
            <Route path="/groups/new" element={<GroupCreatePage />} />
            <Route path="/groups/:groupId" element={<GroupDashboardPage />} />
            <Route path="/groups/:groupId/edit" element={<GroupEditPage />} />
            <Route
              path="/invites/platform/:token"
              element={<PlatformInviteConfirmPage />}
            />
            <Route
              path="/invites/group/:token"
              element={<GroupInviteConfirmPage />}
            />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
