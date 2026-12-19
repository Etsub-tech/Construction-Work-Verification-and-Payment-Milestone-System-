import { Link } from "react-router-dom";

// Basic layout only. The real sign-up call is added with the backend.
export default function Signup() {
  return (
    <div className="auth-page">
      <div className="brand auth-brand"><span className="logo">A</span><div><b>ABRO</b><small>CONSTRUCTION</small></div></div>
      <form className="card auth-card" onSubmit={(e) => e.preventDefault()}>
        <h1 className="center light-title">Create your account</h1>
        <label>Full name</label>
        <input type="text" placeholder="Your full name" />
        <label>Email address</label>
        <input type="email" placeholder="name@company.com" />
        <label>Password</label>
        <input type="password" placeholder="At least 8 characters" />
        <button className="btn btn-primary btn-full" type="submit">Create account</button>
        <p className="center muted auth-switch">Already have an account? <Link to="/login">Log in</Link></p>
      </form>
    </div>
  );
}
