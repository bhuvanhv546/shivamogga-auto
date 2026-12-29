import React, { useState, useEffect } from "react";

const API_URL =
  import.meta.env.VITE_API_URL || "https://shivamogga-auto-backend.onrender.com";

const DEFAULT_STANDS = [
  { id: 1, name: "Shivamogga Bus Stand", area: "Old Town", lat: 13.9304, lng: 75.5681 },
  { id: 2, name: "Shivamogga Railway Station", area: "Station Road", lat: 13.9329, lng: 75.5806 },
  { id: 3, name: "Gopi Circle", area: "Durgigudi", lat: 13.9316, lng: 75.5637 },
  { id: 4, name: "McGann Hospital", area: "Sagar Road", lat: 13.9384, lng: 75.5734 },
  { id: 5, name: "Vinoba Nagara", area: "Vinoba Nagara", lat: 13.9493, lng: 75.5529 },
  { id: 6, name: "Jawaharlal Nehru National College (JNNCE)", area: "Savalanga Road", lat: 13.9681, lng: 75.5791 },
];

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

function estimateDistanceKm(a, b) {
  if (!a || !b) return 2.5;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  return Math.max(0.5, Number((R * c * 1.25).toFixed(2)));
}

export default function App() {
  const [session, setSession] = useState(loadSavedSession);
  const [mode, setMode] = useState("LOGIN");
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
    <div className="min-h-screen bg-black text-white">
      <header className="flex items-center justify-between px-6 py-4 border-b border-amber-500/40 bg-zinc-950">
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
          className="px-4 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm"
        >
          Logout
        </button>
      </header>

      <main className="max-w-6xl mx-auto p-4 md:p-6">
        {userRole === "DRIVER" ? (
          <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
            <h2 className="text-xl font-semibold text-amber-400">
              Driver Dashboard
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Welcome, {user?.name}. Status: {session?.driver?.status || "ACTIVE"}
            </p>
          </div>
        ) : userRole === "POLICE" ? (
          <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
            <h2 className="text-xl font-semibold text-amber-400">
              Traffic Police Admin Portal
            </h2>
            <p className="text-sm text-zinc-400 mt-1">
              Welcome, {user?.name}.
            </p>
          </div>
        ) : (
          <PassengerDashboard user={user} />
        )}
      </main>
    </div>
  );
}

function PassengerDashboard({ user }) {
  const [stands, setStands] = useState(DEFAULT_STANDS);
  const [pickupName, setPickupName] = useState(DEFAULT_STANDS[0].name);
  const [dropName, setDropName] = useState(DEFAULT_STANDS[1].name);
  const [waitingMins, setWaitingMins] = useState(0);
  const [luggageKg, setLuggageKg] = useState(0);
  const [passengerCount, setPassengerCount] = useState(1);
  const [fare, setFare] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [drivers, setDrivers] = useState([]);
  const [bookingMsg, setBookingMsg] = useState("");
  const [bookingErr, setBookingErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [category, setCategory] = useState("Overcharging");
  const [description, setDescription] = useState("");
  const [complaintMsg, setComplaintMsg] = useState("");

  useEffect(() => {
    fetch(`${API_URL}/api/stands`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) {
          setStands(rows);
          setPickupName(rows[0].name);
          setDropName(rows[1]?.name || rows[0].name);
        }
      })
      .catch(() => {});

    fetch(`${API_URL}/api/drivers/available`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setDrivers(rows);
      })
      .catch(() => {});
  }, []);

  const pickupStand = stands.find((s) => s.name === pickupName) || stands[0];
  const dropStand = stands.find((s) => s.name === dropName) || stands[1] || stands[0];
  const distanceKm = estimateDistanceKm(pickupStand, dropStand);

  useEffect(() => {
    fetch(`${API_URL}/api/fare/calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        distanceKm,
        waitingMins: Number(waitingMins) || 0,
        luggageKg: Number(luggageKg) || 0,
        passengerCount: Number(passengerCount) || 1,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (data && typeof data.totalFare === "number") setFare(data);
      })
      .catch(() => {});
  }, [distanceKm, waitingMins, luggageKg, passengerCount]);

  async function handleBookRide(e) {
    e.preventDefault();
    setBookingErr("");
    setBookingMsg("");
    setBusy(true);
    try {
      const res = await fetch(`${API_URL}/api/trips`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passengerId: user?.id,
          passengerName: user?.name,
          passengerPhone: user?.phone,
          pickupName: pickupStand?.name || pickupName,
          pickupLat: pickupStand?.lat ?? 13.9304,
          pickupLng: pickupStand?.lng ?? 75.5681,
          dropName: dropStand?.name || dropName,
          dropLat: dropStand?.lat ?? 13.9329,
          dropLng: dropStand?.lng ?? 75.5806,
          distanceKm,
          waitingMins: Number(waitingMins) || 0,
          luggageKg: Number(luggageKg) || 0,
          passengerCount: Number(passengerCount) || 1,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setBookingErr(data?.error || "Could not book auto.");
        return;
      }
      setActiveTrip(data.trip);
      if (data.fare) setFare(data.fare);
      setBookingMsg(`Booking confirmed! Trip Ref: ${data.trip.trip_ref}`);
    } catch {
      setBookingErr("Network error while booking ride.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCancelTrip() {
    if (!activeTrip?.id) return;
    try {
      const res = await fetch(`${API_URL}/api/trips/${activeTrip.id}/cancel`, {
        method: "POST",
      });
      const data = await res.json();
      if (res.ok && data.trip) {
        setActiveTrip(data.trip);
        setBookingMsg("Trip cancelled.");
      }
    } catch {
      setBookingErr("Could not cancel trip.");
    }
  }

  async function handleComplaint(e) {
    e.preventDefault();
    setComplaintMsg("");
    if (!description.trim()) return;
    try {
      const res = await fetch(`${API_URL}/api/complaints`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          tripId: activeTrip?.id || null,
          passengerName: user?.name,
          passengerPhone: user?.phone,
          category,
          description: description.trim(),
          source: "APP",
        }),
      });
      const data = await res.json();
      if (res.ok) {
        setComplaintMsg(
          `Complaint filed. Ref: ${data?.complaint?.complaint_ref || "SAVED"}`
        );
        setDescription("");
      } else {
        setComplaintMsg(data?.error || "Could not submit complaint.");
      }
    } catch {
      setComplaintMsg("Network error submitting complaint.");
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left: Book a Ride + Fare Calculator */}
      <div className="lg:col-span-2 space-y-6">
        <div className="p-5 rounded-xl border border-amber-500/30 bg-zinc-950">
          <h2 className="text-xl font-bold text-amber-400 mb-1">
            Book a Prepaid Auto
          </h2>
          <p className="text-xs text-zinc-400 mb-4">
            Welcome, {user?.name}. Standard police-regulated fares: ₹36 base (1.7 km) + ₹12/km.
          </p>

          {bookingErr && (
            <div className="mb-3 p-3 rounded-lg bg-red-950/80 border border-red-500/50 text-red-200 text-sm">
              {bookingErr}
            </div>
          )}
          {bookingMsg && (
            <div className="mb-3 p-3 rounded-lg bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 text-sm">
              {bookingMsg}
            </div>
          )}

          <form onSubmit={handleBookRide} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Pickup Stand
                </label>
                <select
                  value={pickupName}
                  onChange={(e) => setPickupName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                >
                  {stands.map((s) => (
                    <option key={s.id || s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Drop Location
                </label>
                <select
                  value={dropName}
                  onChange={(e) => setDropName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                >
                  {stands.map((s) => (
                    <option key={s.id || s.name} value={s.name}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Passengers
                </label>
                <input
                  type="number"
                  min={1}
                  max={3}
                  value={passengerCount}
                  onChange={(e) => setPassengerCount(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Waiting (mins)
                </label>
                <input
                  type="number"
                  min={0}
                  value={waitingMins}
                  onChange={(e) => setWaitingMins(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">
                  Luggage (kg)
                </label>
                <input
                  type="number"
                  min={0}
                  value={luggageKg}
                  onChange={(e) => setLuggageKg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                />
              </div>
            </div>

            {/* Fare Breakdown */}
            <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800">
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm text-zinc-300">Estimated Distance</span>
                <span className="font-semibold text-white">{distanceKm} km</span>
              </div>
              {fare && (
                <div className="space-y-1 text-xs text-zinc-400 border-t border-zinc-800 pt-2">
                  <div className="flex justify-between">
                    <span>Base Fare (up to {fare.baseDistanceKm} km)</span>
                    <span>₹{fare.baseFare}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Extra Distance Fare</span>
                    <span>₹{fare.extraKmFare}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Waiting + Luggage</span>
                    <span>₹{(fare.waitingFare + fare.luggageFare).toFixed(2)}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-amber-400 pt-2 border-t border-zinc-800">
                    <span>Total Locked Fare</span>
                    <span>₹{fare.totalFare}</span>
                  </div>
                  <div className="flex justify-between text-xs text-zinc-300">
                    <span>Per Person ({fare.passengerCount})</span>
                    <span>₹{fare.perPersonFare}</span>
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-bold disabled:opacity-50"
            >
              {busy ? "Booking..." : "Confirm Prepaid Booking"}
            </button>
          </form>
        </div>

        {/* Active Trip Receipt */}
        {activeTrip && (
          <div className="p-5 rounded-xl border border-emerald-500/40 bg-zinc-950">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-emerald-400">
                Active Trip · {activeTrip.trip_ref}
              </h3>
              <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300">
                {activeTrip.status}
              </span>
            </div>
            <p className="text-sm text-zinc-300 mt-2">
              {activeTrip.pickup_name} → {activeTrip.drop_name}
            </p>
            <p className="text-sm text-zinc-400 mt-1">
              Distance: {activeTrip.distance_km} km · Fare: ₹{activeTrip.total_fare}
            </p>
            {activeTrip.status === "REQUESTED" && (
              <button
                type="button"
                onClick={handleCancelTrip}
                className="mt-3 px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-sm font-semibold"
              >
                Cancel Trip
              </button>
            )}
          </div>
        )}
      </div>

      {/* Right: Available Autos + Grievance Form */}
      <div className="space-y-6">
        <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
          <h3 className="text-base font-bold text-amber-400 mb-3">
            Available Autos ({drivers.length})
          </h3>
          {drivers.length === 0 ? (
            <p className="text-xs text-zinc-400">
              No active drivers online right now. Your booking will still notify drivers when requested.
            </p>
          ) : (
            <ul className="space-y-2">
              {drivers.slice(0, 6).map((d) => (
                <li
                  key={d.id}
                  className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs"
                >
                  <div className="font-semibold text-white">{d.name}</div>
                  <div className="text-zinc-400">
                    {d.vehicle_reg_no || d.auto_number || "Auto"} · {d.stand_name || "On duty"}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
          <h3 className="text-base font-bold text-amber-400 mb-3">
            Report Issue / Grievance
          </h3>
          {complaintMsg && (
            <p className="mb-2 text-xs text-emerald-300">{complaintMsg}</p>
          )}
          <form onSubmit={handleComplaint} className="space-y-3">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white text-sm"
            >
              <option value="Overcharging">Overcharging</option>
              <option value="Refusal">Refusal to go</option>
              <option value="Behavior">Misbehavior</option>
              <option value="Safety">Safety / SOS</option>
            </select>
            <textarea
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe the issue..."
              className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white text-sm"
            />
            <button
              type="submit"
              className="w-full py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-white text-sm font-semibold"
            >
              Submit Complaint
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
