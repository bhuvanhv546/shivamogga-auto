import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_URL } from "../api";

export default function Login({ onLogin }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState("LOGIN"); // "LOGIN" | "SIGNUP"
  const [role, setRole] = useState("PASSENGER");

  const [phone, setPhone] = useState("");
  const [name, setName] = useState("");
  const [autoNumber, setAutoNumber] = useState("");
  const [vehicleRegNo, setVehicleRegNo] = useState("");
  const [dlNumber, setDlNumber] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const normalizePhone = (value) => value.replace(/[^\d+]/g, "").trim();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");

    const cleanPhone = normalizePhone(phone);
    if (!/^\+?\d{10,13}$/.test(cleanPhone)) {
      setError("Please enter a valid 10-digit mobile number.");
      return;
    }

    if (mode === "SIGNUP" && !name.trim()) {
      setError("Please enter your full name.");
      return;
    }

    setLoading(true);
    try {
      const endpoint = mode === "SIGNUP" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "SIGNUP"
          ? {
              phone: cleanPhone,
              name: name.trim(),
              role,
              autoNumber: autoNumber.trim(),
              vehicleRegNo: vehicleRegNo.trim(),
              dlNumber: dlNumber.trim(),
            }
          : { phone: cleanPhone };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Authentication failed.");
        return;
      }

      if (onLogin) onLogin(data.user, data.driver || null);

      if (data.user?.role === "DRIVER") navigate("/driver");
      else if (data.user?.role === "POLICE") navigate("/police");
      else navigate("/passenger");
    } catch {
      setError("Network error. Make sure the backend is live on Render.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="container" style={{ maxWidth: 460, marginTop: 40 }}>
      <div className="card" style={{ borderColor: "#f59e0b" }}>
        <h2 style={{ textAlign: "center", marginBottom: 6 }}>
          Shivamogga Prepaid Auto
        </h2>
        <p style={{ textAlign: "center", color: "#a3a3a3", fontSize: 13, marginTop: 0, marginBottom: 16 }}>
          Login or Create Account (Passenger · Driver · Police)
        </p>

        <div className="tabs" style={{ width: "100%", display: "flex", marginBottom: 18 }}>
          <button
            type="button"
            className={mode === "LOGIN" ? "" : "secondary"}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("LOGIN");
              setError("");
            }}
          >
            Login
          </button>
          <button
            type="button"
            className={mode === "SIGNUP" ? "" : "secondary"}
            style={{ flex: 1 }}
            onClick={() => {
              setMode("SIGNUP");
              setError("");
            }}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div style={{ background: "#450a0a", border: "1px solid #ef4444", color: "#fca5a5", padding: "10px 12px", borderRadius: 8, fontSize: 13, marginBottom: 12 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit}>
          {mode === "SIGNUP" && (
            <>
              <label>Full Name</label>
              <input
                required
                placeholder="Enter your full name"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />

              <label>Account Role</label>
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="PASSENGER">Passenger</option>
                <option value="DRIVER">Auto Driver</option>
                <option value="POLICE">Traffic Police</option>
              </select>

              {role === "DRIVER" && (
                <>
                  <label>Auto Number</label>
                  <input
                    required
                    placeholder="e.g., KA-14-A-1234"
                    value={autoNumber}
                    onChange={(e) => setAutoNumber(e.target.value)}
                  />
                  <label>Vehicle Registration No</label>
                  <input
                    required
                    placeholder="e.g., KA14AB1234"
                    value={vehicleRegNo}
                    onChange={(e) => setVehicleRegNo(e.target.value)}
                  />
                  <label>Driving Licence (DL) No</label>
                  <input
                    required
                    placeholder="e.g., KA1420200012345"
                    value={dlNumber}
                    onChange={(e) => setDlNumber(e.target.value)}
                  />
                </>
              )}
            </>
          )}

          <label>Mobile Number</label>
          <input
            required
            type="tel"
            placeholder="e.g., 9876543210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
          />

          <button type="submit" style={{ width: "100%", marginTop: 10 }} disabled={loading}>
            {loading
              ? mode === "SIGNUP"
                ? "Creating Account..."
                : "Logging in..."
              : mode === "SIGNUP"
              ? "Create Account"
              : "Login"}
          </button>
        </form>
      </div>
    </div>
  );
}
