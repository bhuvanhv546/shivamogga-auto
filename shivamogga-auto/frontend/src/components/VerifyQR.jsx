import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import { API_URL } from "../api";

export default function VerifyQR() {
  const { qrToken } = useParams();
  const [driver, setDriver] = useState(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState({
    passengerName: "",
    passengerPhone: "",
    category: "Overcharging / Asked Extra Money",
    description: "",
  });
  const [msg, setMsg] = useState("");

  useEffect(() => {
    fetch(`${API_URL}/api/verify/${qrToken}`)
      .then(async (r) => {
        const d = await r.json();
        if (!r.ok) throw new Error(d.error || "Verification failed");
        setDriver(d);
      })
      .catch((e) => setError(e.message));
  }, [qrToken]);

  const submit = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_URL}/api/complaints`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...form, driverId: driver.id, source: "QR" }),
    });
    const data = await res.json();
    setMsg(`Complaint submitted to Traffic Police: ${data.complaint.complaint_ref}`);
    setForm({
      passengerName: "",
      passengerPhone: "",
      category: "Overcharging / Asked Extra Money",
      description: "",
    });
  };

  if (error) {
    return (
      <div className="container" style={{ maxWidth: 500 }}>
        <div className="card">
          <h3 style={{ color: "#f87171" }}>Unverified QR</h3>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  if (!driver) {
    return (
      <div className="container">
        <div className="card">Verifying QR code...</div>
      </div>
    );
  }

  const avatarSrc =
    driver.photo_url ||
    `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(driver.name)}`;

  return (
    <div className="container" style={{ maxWidth: 540 }}>
      <div className="card">
        {driver.status === "REJECTED" && (
          <div
            style={{
              background: "rgba(185, 28, 28, 0.25)",
              border: "2px solid #dc2626",
              color: "#fca5a5",
              borderRadius: 10,
              padding: 12,
              marginBottom: 14,
              fontWeight: 700,
              textAlign: "center",
            }}
          >
            ⚠ VERIFICATION BADGE WITHDRAWN — This driver is no longer authorized by Shivamogga Traffic Police.
          </div>
        )}

        <div style={{ display: "flex", gap: 14, alignItems: "center", marginBottom: 14 }}>
          <img
            src={avatarSrc}
            alt={driver.name}
            style={{
              width: 72,
              height: 72,
              borderRadius: 10,
              objectFit: "cover",
              border: driver.status === "REJECTED" ? "2px solid #dc2626" : "2px solid #16a34a",
              background: "#0f172a",
            }}
          />
          <div>
            <h3 style={{ margin: 0, color: "#fbbf24" }}>{driver.name}</h3>
            <span className={`badge ${driver.status}`} style={{ marginTop: 4, display: "inline-block" }}>
              {driver.status === "REJECTED" ? "BADGE WITHDRAWN" : driver.status}
            </span>
            <div style={{ fontSize: 13, color: "#cbd5e1", marginTop: 4 }}>
              Phone: <strong>{driver.phone}</strong> · Auto: <strong>{driver.auto_number}</strong>
            </div>
          </div>
        </div>

        <hr style={{ borderColor: "#334155" }} />
        <h4 style={{ marginBottom: 8 }}>Report a Complaint for This Driver</h4>
        <form onSubmit={submit}>
          <label>Your Name</label>
          <input
            required
            value={form.passengerName}
            onChange={(e) => setForm({ ...form, passengerName: e.target.value })}
          />
          <label>Your Phone</label>
          <input
            required
            value={form.passengerPhone}
            onChange={(e) => setForm({ ...form, passengerPhone: e.target.value })}
          />
          <label>Reason</label>
          <select
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
          >
            <option>Overcharging / Asked Extra Money</option>
            <option>Refusal of Service</option>
            <option>Rude Behavior</option>
            <option>Unsafe Driving</option>
          </select>
          <label>Description</label>
          <input
            required
            placeholder="Describe what happened..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <button type="submit" className="danger" style={{ width: "100%" }}>
            Submit Complaint to Traffic Police
          </button>
          {msg && <p style={{ color: "#4ade80", fontWeight: 600 }}>{msg}</p>}
        </form>
      </div>
    </div>
  );
}
