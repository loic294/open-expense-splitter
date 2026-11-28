import { AppDataProvider } from "../context/AppDataContext";
import AppShell from "./AppShell";
import { ThemeProvider } from "../context/ThemeContext";
import { useOffline } from "../offline/context";

export default function ProtectedAppLayout() {
  const { user } = useOffline();
  return (
    <AppDataProvider key={user?.sub}>
      <ThemeProvider><AppShell /></ThemeProvider>
    </AppDataProvider>
  );
}
