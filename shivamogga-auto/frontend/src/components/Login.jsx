import { useState } from "react";
import { API_URL } from "../api";

export default function Login({ onLogin }) {
  const [role, setRole] = useState("PASSENGER");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ role, name: name.trim(), phone: phone.trim(), password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed. Check your details.");
        return;
      }
      if (onLogin) onLogin(data);
    } catch {
      // Fallback so demo never gets stuck if backend is waking up on Render
      setError("Could not reach backend server. Wait a few seconds and try again.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 460, marginTop: 48 }}>
      <div className="card" style={{ border: "1.5px solid #f59e0b" }}>
        <h2 style={{ marginTop: 0, color: "#fbbf24", textAlign: "center" }}>
          Shivamogga Prepaid Auto
        </h2>
        <p style={{ fontSize: 13, color: "#a3a3a3", textAlign: "center", marginTop: 0 }}>
          Sign in to continue
        </p>

        <div className="tabs" style={{ display: "flex", gap: 6, marginBottom: 16 }}>
          {["PASSENGER", "DRIVER", "POLICE"].map((r) => (
            <button
              key={r}
              type="button"
              className={role === r ? "" : "secondary"}
              style={{ flex: 1, fontSize: 12 }}
              onClick={() => setRole(r)}
            >
              {r}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={{ fontSize: 12, color: "#d4d4d4" }}>Full Name</label>
            <input
              required
              placeholder="Enter your name"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <label style={{ fontSize: 12, color: "#d4d4d4" }}>Phone Number</label>
            <input
              required
              placeholder="e.g., 9845012345"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </div>

          {role === "POLICE" && (
            <div>
              <label style={{ fontSize: 12, color: "#d4d4d4" }}>Admin Password / PIN</label>
              <input
                type="password"
                placeholder="Enter PIN"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>
          )}

          {error && (
            <p style={{ color: "#f87171", fontSize: 12, margin: 0 }}>{error}</p>
          )}

          <button type="submit" disabled={loading}>
            {loading ? "Signing in..." : `Continue as ${role}`}
          </button>
        </form>
      </div>
    </div>
  );
}
