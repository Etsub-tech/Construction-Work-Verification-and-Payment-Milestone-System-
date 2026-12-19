import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../context/AuthContext";

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e) {
    e.preventDefault();
    if (password.length < 8) return setError("Password must be at least 8 characters.");
    try {
      const user = await login(email, password);
      navigate(`/${user.role}`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="auth-page">
      <div className="brand auth-brand"><span className="logo">A</span><div><b>ABRO</b><small>CONSTRUCTION</small></div></div>
      <form className="card auth-card" onSubmit={handleSubmit}>
        <p className="eyebrow center">WELCOME BACK</p>
        <h1 className="center light-title">Log in to Abro</h1>
        <p className="muted center">Record approvals, progress and payments securely.</p>

        <label>Email address</label>
        <input type="email" placeholder="name@company.com" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label>
        <input type="password" placeholder="At least 8 characters" value={password} onChange={(e) => setPassword(e.target.value)} required />

        {error && <p className="error">{error}</p>}
        <button className="btn btn-primary btn-full" type="submit">Login</button>

        <p className="hint">Prototype routing: use an email containing “head”, “supervisor”, “consultant” or “client”, for example supervisor@gmail.com.</p>
        <p className="center muted auth-switch">New to Abro? <Link to="/signup">Create account</Link></p>
      </form>
      <p className="tiny">Abro records approvals and payments. It never moves money.</p>
    </div>
  );
}
