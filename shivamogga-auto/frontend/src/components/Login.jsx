import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { API_URL } from "../api";

export default function Login({ onLogin }) {
  const navigate = useNavigate();
  const [mode, setMode] = useState("LOGIN"); // "LOGIN" | "SIGNUP"
  const [step, setStep] = useState("PHONE"); // "PHONE" | "OTP"
  const [role, setRole] = useState("PASSENGER");

  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [name, setName] = useState("");
  const [autoNumber, setAutoNumber] = useState("");
  const [vehicleRegNo, setVehicleRegNo] = useState("");
  const [dlNumber, setDlNumber] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const normalizePhone = (value) => value.replace(/[^\d+]/g, "").trim();

  const handleSendOtp = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");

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
      const res = await fetch(`${API_URL}/api/auth/send-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: cleanPhone, mode }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Could not send OTP.");
        return;
      }
      setInfo(data.message || "OTP sent to your mobile number.");
      setStep("OTP");
    } catch {
      setError("Network error while sending OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError("");

    const cleanOtp = otp.replace(/\D/g, "").trim();
    if (cleanOtp.length !== 6) {
      setError("Please enter the 6-digit OTP.");
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(`${API_URL}/api/auth/verify-otp`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: normalizePhone(phone),
          otp: cleanOtp,
          mode,
          name: name.trim(),
          role,
          autoNumber: autoNumber.trim(),
          vehicleRegNo: vehicleRegNo.trim(),
          dlNumber: dlNumber.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Invalid or expired OTP.");
        return;
      }

      if (onLogin) onLogin(data.user, data.driver || null);

      if (data.user?.role === "DRIVER") navigate("/driver");
      else if (data.user?.role === "POLICE") navigate("/police");
      else navigate("/passenger");
    } catch {
      setError("Network error while verifying OTP. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (newMode) => {
    setMode(newMode);
    setStep("PHONE");
    setOtp("");
    setError("");
    setInfo("");
  };

  return (
    <div className="container" style={{ maxWidth: 460, marginTop: 40 }}>
      <div className="card" style={{ borderColor: "#f59e0b" }}>
        <h2 style={{ textAlign: "center", marginBottom: 6 }}>
          Shivamogga Prepaid Auto
        </h2>
        <p
          style={{
            textAlign: "center",
            color: "#a3a3a3",
            fontSize: 13,
            marginTop: 0,
            marginBottom: 16,
          }}
        >
          Mobile OTP Authentication
        </p>

        <div
          className="tabs"
          style={{ width: "100%", display: "flex", marginBottom: 18 }}
        >
          <button
            type="button"
            className={mode === "LOGIN" ? "" : "secondary"}
            style={{ flex: 1 }}
            onClick={() => switchMode("LOGIN")}
          >
            Login
          </button>
          <button
            type="button"
            className={mode === "SIGNUP" ? "" : "secondary"}
            style={{ flex: 1 }}
            onClick={() => switchMode("SIGNUP")}
          >
            Create Account
          </button>
        </div>

        {error && (
          <div
            style={{
              background: "#450a0a",
              border: "1px solid #ef4444",
              color: "#fca5a5",
              padding: "10px 12px",
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            {error}
          </div>
        )}

        {info && (
          <div
            style={{
              background: "#052e16",
              border: "1px solid #22c55e",
              color: "#86efac",
              padding: "10px 12px",
              borderRadius: 8,
              fontSize: 13,
              marginBottom: 12,
            }}
          >
            {info}
          </div>
        )}

        {step === "PHONE" ? (
          <form onSubmit={handleSendOtp}>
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

            <button
              type="submit"
              style={{ width: "100%", marginTop: 10 }}
              disabled={loading}
            >
              {loading ? "Sending OTP..." : "Send OTP"}
            </button>
          </form>
        ) : (
          <form onSubmit={handleVerifyOtp}>
            <p style={{ fontSize: 13, color: "#d4d4d4", marginTop: 0 }}>
              Enter the 6-digit OTP sent to <strong>{phone}</strong>
            </p>
            <label>6-Digit OTP</label>
            <input
              required
              maxLength={6}
              inputMode="numeric"
              placeholder="••••••"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, ""))}
              style={{
                letterSpacing: 8,
                fontSize: 20,
                textAlign: "center",
                fontWeight: 700,
              }}
            />

            <button
              type="submit"
              style={{ width: "100%", marginTop: 10 }}
              disabled={loading}
            >
              {loading
                ? "Verifying..."
                : mode === "SIGNUP"
                ? "Verify & Create Account"
                : "Verify & Login"}
            </button>
            <button
              type="button"
              className="secondary"
              style={{ width: "100%", marginTop: 8 }}
              onClick={() => {
                setStep("PHONE");
                setOtp("");
                setError("");
                setInfo("");
              }}
            >
              Change Number
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
