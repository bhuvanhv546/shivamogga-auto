import { useState } from "react";
import { API_URL } from "../api";

const EMPTY_FORM = {
  name: "",
  phone: "",
  password: "",
  completeDocPdf: "",
  autoNumberDoc: "",
  vehicleRegDoc: "",
  dlDoc: "",
  photoUrl: "",
  identityProofDoc: "",
  policeVerificationDoc: "",
  psvBadgeDoc: "",
};

const ALLOWED_TYPES = ["image/png", "image/jpeg", "application/pdf"];
const MAX_FILE_SIZE = 3 * 1024 * 1024;
const MAX_COMPLETE_PDF_SIZE = 10 * 1024 * 1024;

export default function Login({ onLogin }) {
  const [role, setRole] = useState("passenger");
  const [isRegister, setIsRegister] = useState(false);
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState(EMPTY_FORM);
  const [fileNames, setFileNames] = useState({});

  const isPdfDataUrl = (dataUrl) =>
    typeof dataUrl === "string" && dataUrl.startsWith("data:application/pdf");

  const handleCompletePdfUpload = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.type !== "application/pdf") {
      setMsg("Complete Document must be a PDF file (.pdf only).");
      e.target.value = "";
      return;
    }

    if (file.size > MAX_COMPLETE_PDF_SIZE) {
      setMsg("Complete PDF must be under 10 MB.");
      e.target.value = "";
      return;
    }

    setMsg("");
    setFileNames((prev) => ({ ...prev, completeDocPdf: file.name }));

    const reader = new FileReader();
    reader.onloadend = () => {
      setForm((prev) => ({ ...prev, completeDocPdf: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleDocUpload = (fieldKey, label) => (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!ALLOWED_TYPES.includes(file.type)) {
      setMsg(`${label} must be a PNG, JPEG, or PDF file.`);
      e.target.value = "";
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      setMsg(`${label} must be under 3 MB.`);
      e.target.value = "";
      return;
    }

    setMsg("");
    setFileNames((prev) => ({ ...prev, [fieldKey]: file.name }));

    const reader = new FileReader();
    reader.onloadend = () => {
      setForm((prev) => ({ ...prev, [fieldKey]: reader.result }));
    };
    reader.readAsDataURL(file);
  };

  const removeFile = (fieldKey) => {
    setForm((prev) => ({ ...prev, [fieldKey]: "" }));
    setFileNames((prev) => ({ ...prev, [fieldKey]: "" }));
  };

  const renderDocUpload = (fieldKey, label) => (
    <div style={{ marginBottom: 12 }}>
      <label>{label} (PNG, JPEG, or PDF — max 3 MB)</label>
      <input
        type="file"
        accept="image/png,image/jpeg,application/pdf,.png,.jpg,.jpeg,.pdf"
        required={!form.completeDocPdf && !form[fieldKey]}
        onChange={handleDocUpload(fieldKey, label)}
        style={{ marginBottom: 6 }}
      />
      {form[fieldKey] && (
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {isPdfDataUrl(form[fieldKey]) ? (
            <div
              style={{
                width: 52,
                height: 52,
                borderRadius: 8,
                border: "1px solid #f59e0b",
                background: "#1e293b",
                color: "#fbbf24",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                fontWeight: 700,
                fontSize: 11,
              }}
            >
              PDF
            </div>
          ) : (
            <img
              src={form[fieldKey]}
              alt={label}
              style={{
                width: 52,
                height: 52,
                borderRadius: 8,
                objectFit: "cover",
                border: "1px solid #f59e0b",
                background: "#0f172a",
              }}
            />
          )}
          <div style={{ fontSize: 12, color: "#cbd5e1" }}>
            <div><strong>{fileNames[fieldKey]}</strong></div>
            <button
              type="button"
              className="secondary"
              style={{ padding: "3px 8px", fontSize: 11, marginTop: 4 }}
              onClick={() => removeFile(fieldKey)}
            >
              Remove
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const handleSubmit = async (e) => {
    e.preventDefault();
    setMsg("");
    let url = "";
    if (role === "passenger") url = isRegister ? "/api/auth/passenger/register" : "/api/auth/passenger/login";
    if (role === "driver") url = isRegister ? "/api/auth/driver/register" : "/api/auth/driver/login";
    if (role === "police") url = "/api/auth/police/login";

    if (role === "driver" && isRegister && !form.completeDocPdf) {
      if (
        !form.autoNumberDoc ||
        !form.vehicleRegDoc ||
        !form.dlDoc ||
        !form.photoUrl ||
        !form.identityProofDoc ||
        !form.policeVerificationDoc ||
        !form.psvBadgeDoc
      ) {
        return setMsg(
          "Please upload either the Complete All-in-One PDF OR all 7 individual documents."
        );
      }
    }

    try {
      const res = await fetch(`${API_URL}${url}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) return setMsg(data.error || "Authentication failed");

      // Log newly registered drivers straight into /driver (shows Request Pending board)
      if (role === "driver" && isRegister) {
        onLogin({ user: data.user, driver: data.driver });
        return;
      }
      onLogin(data);
    } catch {
      setMsg("Cannot connect to backend server. Make sure backend is running on port 5000.");
    }
  };

  return (
    <div className="container" style={{ maxWidth: 520, marginTop: 40 }}>
      <div className="card">
        <h2 style={{ marginTop: 0, color: "#fbbf24" }}>Shivamogga Prepaid Auto</h2>
        <div className="tabs">
          <button
            type="button"
            className={role === "passenger" ? "" : "secondary"}
            onClick={() => {
              setRole("passenger");
              setIsRegister(false);
              setMsg("");
            }}
          >
            Passenger
          </button>
          <button
            type="button"
            className={role === "driver" ? "" : "secondary"}
            onClick={() => {
              setRole("driver");
              setIsRegister(false);
              setMsg("");
            }}
          >
            Auto Driver
          </button>
          <button
            type="button"
            className={role === "police" ? "" : "secondary"}
            onClick={() => {
              setRole("police");
              setIsRegister(false);
              setMsg("");
            }}
          >
            Traffic Police
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          {isRegister && role !== "police" && (
            <>
              <label>Full Name</label>
              <input
                required
                placeholder="Enter full name"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </>
          )}

          <label>Phone Number</label>
          <input
            required
            placeholder={role === "police" ? "9000000001" : "Enter phone number"}
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />

          <label>Password</label>
          <input
            required
            type="password"
            placeholder={role === "police" ? "police123" : "Enter password"}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
          />

          {role === "driver" && isRegister && (
            <>
              <div
                style={{
                  background: "#1e293b",
                  border: "1px solid #f59e0b",
                  borderRadius: 10,
                  padding: 12,
                  marginBottom: 14,
                }}
              >
                <label style={{ color: "#fbbf24", fontWeight: 700 }}>
                  Option 1: Complete Document PDF (All-in-One, max 10 MB)
                </label>
                <div style={{ fontSize: 12, color: "#cbd5e1", marginBottom: 6 }}>
                  Upload one combined PDF containing all your documents to skip the individual fields below.
                </div>
                <input
                  type="file"
                  accept="application/pdf,.pdf"
                  onChange={handleCompletePdfUpload}
                  style={{ marginBottom: 6 }}
                />
                {form.completeDocPdf && (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4 }}>
                    <div
                      style={{
                        width: 52,
                        height: 52,
                        borderRadius: 8,
                        border: "1px solid #4ade80",
                        background: "#0f172a",
                        color: "#4ade80",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        fontWeight: 700,
                        fontSize: 11,
                      }}
                    >
                      PDF
                    </div>
                    <div style={{ fontSize: 12, color: "#cbd5e1" }}>
                      <div><strong>{fileNames.completeDocPdf}</strong></div>
                      <div style={{ color: "#4ade80", fontSize: 11 }}>
                        All individual upload fields are now skipped.
                      </div>
                      <button
                        type="button"
                        className="secondary"
                        style={{ padding: "3px 8px", fontSize: 11, marginTop: 4 }}
                        onClick={() => removeFile("completeDocPdf")}
                      >
                        Remove PDF
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {!form.completeDocPdf && (
                <>
                  <div style={{ textAlign: "center", fontSize: 12, color: "#94a3b8", marginBottom: 10 }}>
                    — OR Option 2: Upload each document separately —
                  </div>
                  {renderDocUpload("autoNumberDoc", "Auto Number / Plate Document")}
                  {renderDocUpload("vehicleRegDoc", "Vehicle Registration Certificate (RC)")}
                  {renderDocUpload("dlDoc", "Driving Licence (DL)")}
                  {renderDocUpload("identityProofDoc", "Proof of Identity (Aadhaar / PAN)")}
                  {renderDocUpload("policeVerificationDoc", "Police Verification Certificate")}
                  {renderDocUpload("psvBadgeDoc", "PSV Badge")}
                  {renderDocUpload("photoUrl", "Driver Passport Photo")}
                </>
              )}
            </>
          )}

          <button type="submit" style={{ width: "100%" }}>
            {role === "police" ? "Login as Traffic Police" : isRegister ? "Create Account" : "Login"}
          </button>
        </form>

        {role !== "police" && (
          <p style={{ textAlign: "center", marginBottom: 0 }}>
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setIsRegister(!isRegister);
                setMsg("");
              }}
            >
              {isRegister ? "Already have an account? Login" : "New user? Create Account"}
            </button>
          </p>
        )}
        {msg && <p style={{ color: "#fbbf24", fontWeight: 600 }}>{msg}</p>}
      </div>
    </div>
  );
}
