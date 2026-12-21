import { createContext, useContext, useState } from "react";
import { login as apiLogin } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  // Keep the user after a page refresh
  const [user, setUser] = useState(() => {
    try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; }
  });

  // Save a token + user pair (after login or after changing the password)
  function startSession({ token, user }) {
    // The pages use user.name, user.role; the server also sends id, projectId, mustChangePassword
    localStorage.setItem("token", token);
    localStorage.setItem("user", JSON.stringify(user));
    setUser(user);
    return user;
  }

  async function login(email, password) {
    return startSession(await apiLogin(email, password));
  }

  function logout() {
    localStorage.clear();
    setUser(null);
  }

  return <AuthContext.Provider value={{ user, login, logout, startSession }}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
