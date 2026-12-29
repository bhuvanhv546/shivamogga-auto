import React, { useState, useEffect } from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";

const API_URL =
  import.meta.env.VITE_API_URL || "https://shivamogga-auto-backend.onrender.com";

function loadSavedSession() {
  try {
    const raw = localStorage.getItem("session");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const user = parsed?.user || (parsed?.role ? parsed : null);
    if (!user) return null;
    return { user, driver: parsed?.driver || null };
  } catch {
    return null;
  }
}

export default function App() {
  const [session, setSession] = useState(loadSavedSession);
  const [mode, setMode] = useState("LOGIN"); // "LOGIN" | "REGISTER"
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("PASSENGER");
  const [autoNumber, setAutoNumber] = useState("");
  const [vehicleRegNo, setVehicleRegNo] = useState("");
  const [dlNumber, setDlNumber] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const user = session?.user || null;
  const userRole = (user?.role || "").toUpperCase();

  useEffect(() => {
    if (session?.user) {
      localStorage.setItem("session", JSON.stringify(session));
    } else {
      localStorage.removeItem("session");
    }
  }, [session]);

  async function handleSubmit(e) {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const endpoint =
        mode === "REGISTER" ? "/api/auth/register" : "/api/auth/login";
      const payload =
        mode === "REGISTER"
          ? { name, phone, role, autoNumber, vehicleRegNo, dlNumber }
          : { phone };

      const res = await fetch(`${API_URL}${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();
      if (!res.ok) {
        setError(data?.error || "Request failed.");
        return;
      }

      const nextUser = data?.user || (data?.role ? data : null);
      if (!nextUser) {
        setError("Invalid user response from server.");
        return;
      }

      setSession({
        user: { ...nextUser, role: (nextUser.role || "PASSENGER").toUpperCase() },
        driver: data?.driver || null,
      });
    } catch {
      setError("Network error. Make sure the backend is live on Render.");
    } finally {
      setLoading(false);
    }
  }

  function handleLogout() {
    localStorage.clear();
    setSession(null);
    setError("");
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-black text-white flex items-center justify-center p-4">
        <div className="w-full max-w-md border border-amber-500/40 rounded-xl p-6 bg-zinc-950">
          <h1 className="text-2xl font-bold text-amber-400 text-center">
            Shivamogga Prepaid Auto
          </h1>
          <p className="text-xs text-zinc-400 text-center mt-1 mb-5">
            Login or Create Account (Passenger · Driver · Police)
          </p>

          <div className="grid grid-cols-2 gap-2 mb-4 bg-zinc-900 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setMode("LOGIN");
                setError("");
              }}
              className={`py-2 rounded-md text-sm font-semibold ${
                mode === "LOGIN"
                  ? "bg-amber-500 text-black"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              Login
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("REGISTER");
                setError("");
              }}
              className={`py-2 rounded-md text-sm font-semibold ${
                mode === "REGISTER"
                  ? "bg-amber-500 text-black"
                  : "text-zinc-300 hover:text-white"
              }`}
            >
              Create Account
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-950/80 border border-red-500/50 text-red-200 text-sm">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3">
            {mode === "REGISTER" && (
              <>
                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Enter your name"
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                  />
                </div>

                <div>
                  <label className="block text-xs text-zinc-400 mb-1">
                    Account Role
                  </label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                  >
                    <option value="PASSENGER">Passenger</option>
                    <option value="DRIVER">Driver</option>
                    <option value="POLICE">Police</option>
                  </select>
                </div>

                {role === "DRIVER" && (
                  <>
                    <input
                      type="text"
                      placeholder="Auto Number"
                      value={autoNumber}
                      onChange={(e) => setAutoNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                    />
                    <input
                      type="text"
                      placeholder="Vehicle Reg No (e.g. KA-14-A-1234)"
                      value={vehicleRegNo}
                      onChange={(e) => setVehicleRegNo(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                    />
                    <input
                      type="text"
                      placeholder="Driving License Number"
                      value={dlNumber}
                      onChange={(e) => setDlNumber(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                    />
                  </>
                )}
              </>
            )}

            <div>
              <label className="block text-xs text-zinc-400 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile number"
                className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold disabled:opacity-50"
            >
              {loading
                ? "Please wait..."
                : mode === "REGISTER"
                ? "Create Account"
                : "Login"}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-black text-white">
        <header className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
          <div>
            <h1 className="text-lg font-bold text-amber-400">
              Shivamogga Prepaid Auto
            </h1>
            <p className="text-xs text-zinc-400">
              {user?.name} · {userRole} · {user?.registration_id || user?.phone}
            </p>
          </div>
          <button
            onClick={handleLogout}
            className="px-4 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-sm"
          >
            Logout
          </button>
        </header>

        <main className="p-6">
          <Routes>
            <Route
              path="/"
              element={
                userRole === "DRIVER" ? (
                  <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-950">
                    <h2 className="text-xl font-semibold text-amber-400">
                      Driver Dashboard
                    </h2>
                    <p className="text-sm text-zinc-400 mt-1">
                      Welcome, {user?.name}. Status:{" "}
                      {session?.driver?.status || "ACTIVE"}
                    </p>
                  </div>
                ) : userRole === "POLICE" ? (
                  <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-950">
                    <h2 className="text-xl font-semibold text-amber-400">
                      Traffic Police Admin Portal
                    </h2>
                    <p className="text-sm text-zinc-400 mt-1">
                      Welcome, {user?.name}.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl border border-zinc-800 bg-zinc-950">
                    <h2 className="text-xl font-semibold text-amber-400">
                      Passenger Dashboard
                    </h2>
                    <p className="text-sm text-zinc-400 mt-1">
                      Welcome, {user?.name}. Ready to book a prepaid auto.
                    </p>
                  </div>
                )
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </main>
      </div>
    </BrowserRouter>
  );
}
