import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { changePassword } from "../services/api";

// First login with a temporary password (ACC-05), also reachable later for a voluntary change.
export default function ChangePassword() {
  const { user, startSession, logout } = useAuth();
  const navigate = useNavigate();
  const [form, setForm] = useState({ current: "", next: "", again: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  if (!user) return <Navigate to="/login" />;

  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    if (form.next.length < 8 || !/[A-Za-z]/.test(form.next) || !/\d/.test(form.next))
      return setError("New password must be at least 8 characters with a letter and a number.");
    if (form.next !== form.again) return setError("The two new passwords do not match.");
    setBusy(true);
    try {
      const data = await changePassword(form.current, form.next);
      startSession(data);
      navigate(`/${data.user.role}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="brand auth-brand"><span className="logo">A</span><div><b>ABRO</b><small>CONSTRUCTION</small></div></div>
      <form className="card auth-card" onSubmit={handleSubmit}>
        <p className="eyebrow center">{user.mustChangePassword ? "FIRST LOGIN" : "ACCOUNT"}</p>
        <h1 className="center light-title">Set your password</h1>
        <p className="muted center">{user.mustChangePassword ? "You are using a temporary password. Choose your own to continue." : "Choose a new password."}</p>

        <label>{user.mustChangePassword ? "Temporary password" : "Current password"}</label>
        <input type="password" name="current" value={form.current} onChange={update} autoComplete="current-password" required />
        <label>New password</label>
        <input type="password" name="next" value={form.next} onChange={update} placeholder="8+ characters, letter and number" autoComplete="new-password" required />
        <label>Repeat new password</label>
        <input type="password" name="again" value={form.again} onChange={update} autoComplete="new-password" required />

        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary btn-full" type="submit" disabled={busy}>{busy ? "Saving..." : "Save password"}</button>
        <p className="center auth-switch"><button type="button" className="link-btn blue" onClick={() => { logout(); navigate("/login"); }}>Log out</button></p>
      </form>
    </div>
  );
}
