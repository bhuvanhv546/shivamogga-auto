import React, { useState } from "react";
import { ShieldCheck, Lock } from "lucide-react";

export default function LoginPage({ onLogin }) {
  const [role, setRole] = useState("passenger");
  const [name, setName] = useState("Demo User");
  const [phone, setPhone] = useState("+91 98450 99887");
  const [pin, setPin] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (role === "admin" && pin && pin !== "2026") {
      return window.alert("Invalid Officer PIN (demo PIN: 2026).");
    }
    onLogin({ role, name, phone });
  };

  return (
    <div className="min-h-screen bg-slate-900 flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl max-w-md w-full overflow-hidden">
        <div className="bg-slate-950 text-white p-6 text-center">
          <ShieldCheck className="w-10 h-10 text-emerald-400 mx-auto mb-2" />
          <h1 className="text-xl font-bold">Shivamogga Smart Auto (PS-06)</h1>
          <p className="text-xs text-slate-300 mt-1">
            RTO KA-14 • Unified Login Portal
          </p>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4 text-sm">
          <div>
            <label className="text-xs font-bold text-slate-600 uppercase">
              Select Role
            </label>
            <div className="grid grid-cols-2 gap-2 mt-2">
              {[
                { id: "passenger", label: "Passenger" },
                { id: "driver", label: "Auto Driver" },
              ].map((opt) => (
                <button
                  type="button"
                  key={opt.id}
                  onClick={() => setRole(opt.id)}
                  className={`py-2 px-3 rounded-lg border font-semibold text-xs transition ${
                    role === opt.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">
              Full Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full mt-1 border rounded-lg px-3 py-2"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-slate-600">
              Mobile Number
            </label>
            <input
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="w-full mt-1 border rounded-lg px-3 py-2"
            />
          </div>

          {role === "admin" && (
            <div>
              <label className="text-xs font-semibold text-slate-600 flex items-center gap-1">
                <Lock className="w-3.5 h-3.5" /> Officer PIN
              </label>
              <input
                type="password"
                placeholder="2026"
                value={pin}
                onChange={(e) => setPin(e.target.value)}
                className="w-full mt-1 border rounded-lg px-3 py-2"
              />
            </div>
          )}

          <button className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-2.5 rounded-xl transition">
            Enter {role.toUpperCase()} Dashboard
          </button>
        </form>
      </div>
    </div>
  );
}
