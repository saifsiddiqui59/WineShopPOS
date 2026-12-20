import { Navigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { getWorkspaceMode } from "../lib/sakshMode";

export default function HomeRedirect() {
  const { profile } = useAuth();

  // Owner Center is ADMIN-only. Sending MANAGER to /owner creates a
  // RequireRole -> / -> HomeRedirect redirect loop. POS is the first shared
  // operational module for MANAGER and CASHIER.
  const home = profile?.role === "ADMIN" ? (getWorkspaceMode() === "saksh" ? "/saksh" : "/owner") : "/pos";
  return <Navigate to={home} replace />;
}
