import React, { useState, useEffect, useRef } from "react";
import { io } from "socket.io-client";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const API_URL =
  import.meta.env.VITE_API_URL || "https://shivamogga-auto-backend.onrender.com";

const SHIVAMOGGA_CENTER = [13.9299, 75.5681];

const DEFAULT_STANDS = [
  { id: 1, name: "Shivamogga Bus Stand", area: "Old Town", lat: 13.9304, lng: 75.5681 },
  { id: 2, name: "Shivamogga Railway Station", area: "Station Road", lat: 13.9329, lng: 75.5806 },
  { id: 3, name: "Gopi Circle", area: "Durgigudi", lat: 13.9316, lng: 75.5637 },
  { id: 4, name: "McGann Hospital", area: "Sagar Road", lat: 13.9384, lng: 75.5734 },
  { id: 5, name: "Vinoba Nagara", area: "Vinoba Nagara", lat: 13.9493, lng: 75.5529 },
  { id: 6, name: "JNNCE College", area: "Savalanga Road", lat: 13.9681, lng: 75.5791 },
];

function loadSession() {
  try {
    const raw = localStorage.getItem("session") || localStorage.getItem("user");
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    const user = parsed?.user || (parsed?.role ? parsed : null);
    if (!user) return null;
    return {
      user: { ...user, role: (user?.role || "PASSENGER").toUpperCase() },
      driver: parsed?.driver || null,
    };
  } catch {
    return null;
  }
}

function estimateDistanceKm(a, b) {
  if (!a || !b) return 2.0;
  const R = 6371;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180;
  const dLon = ((b.lng - a.lng) * Math.PI) / 180;
  const lat1 = (a.lat * Math.PI) / 180;
  const lat2 = (b.lat * Math.PI) / 180;
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.sin(dLon / 2) ** 2 * Math.cos(lat1) * Math.cos(lat2);
  const c = 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
  return Math.max(0.5, Number((R * c * 1.25).toFixed(2)));
}

// Reusable Leaflet Map Component with Live Stands, Pickup/Drop, Route & Moving Autos
function LiveMap({ stands = [], drivers = [], pickup, drop, height = "380px" }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;
    const map = L.map(containerRef.current, {
      center: SHIVAMOGGA_CENTER,
      zoom: 13,
      scrollWheelZoom: true,
    });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    setTimeout(() => map.invalidateSize(), 200);

    return () => {
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;

    layer.clearLayers();
    const bounds = [];

    // 1. Prepaid Auto Stands (Amber circles)
    stands.forEach((s) => {
      const lat = Number(s.lat);
      const lng = Number(s.lng);
      if (Number.isNaN(lat) || Number.isNaN(lng)) return;
      L.circleMarker([lat, lng], {
        radius: 7,
        color: "#f59e0b",
        fillColor: "#fbbf24",
        fillOpacity: 0.9,
        weight: 2,
      })
        .bindPopup(`<strong>${s.name}</strong><br/>${s.area || "Prepaid Auto Stand"}`)
        .addTo(layer);
      bounds.push([lat, lng]);
    });

    // 2. Live Drivers (Emerald dots)
    drivers.forEach((d) => {
      const lat = Number(d.current_lat ?? d.stand_lat);
      const lng = Number(d.current_lng ?? d.stand_lng);
      if (Number.isNaN(lat) || Number.isNaN(lng) || (lat === 0 && lng === 0)) return;
      L.circleMarker([lat, lng], {
        radius: 9,
        color: "#065f46",
        fillColor: "#10b981",
        fillOpacity: 1,
        weight: 2,
      })
        .bindPopup(
          `<strong>🛺 ${d.name || "Driver"}</strong><br/>${
            d.vehicle_reg_no || d.auto_number || "Auto"
          }<br/>Stand: ${d.stand_name || "On duty"}`
        )
        .addTo(layer);
      bounds.push([lat, lng]);
    });

    // 3. Pickup (Blue) & Drop (Red) + Route Line
    const pLat = Number(pickup?.lat);
    const pLng = Number(pickup?.lng);
    const dLat = Number(drop?.lat);
    const dLng = Number(drop?.lng);
    const hasPickup = pickup && !Number.isNaN(pLat) && !Number.isNaN(pLng);
    const hasDrop = drop && !Number.isNaN(dLat) && !Number.isNaN(dLng);

    if (hasPickup) {
      L.circleMarker([pLat, pLng], {
        radius: 10,
        color: "#1d4ed8",
        fillColor: "#3b82f6",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(`<strong>Pickup:</strong> ${pickup.name}`)
        .addTo(layer);
    }

    if (hasDrop) {
      L.circleMarker([dLat, dLng], {
        radius: 10,
        color: "#b91c1c",
        fillColor: "#ef4444",
        fillOpacity: 1,
        weight: 3,
      })
        .bindPopup(`<strong>Drop:</strong> ${drop.name}`)
        .addTo(layer);
    }

    if (hasPickup && hasDrop) {
      const line = L.polyline(
        [
          [pLat, pLng],
          [dLat, dLng],
        ],
        { color: "#f59e0b", weight: 4, dashArray: "8, 6" }
      ).addTo(layer);
      map.fitBounds(line.getBounds(), { padding: [40, 40], maxZoom: 15 });
    } else if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 14 });
    }
  }, [stands, drivers, pickup, drop]);

  return (
    <div
      ref={containerRef}
      style={{ height, width: "100%", borderRadius: "0.75rem", zIndex: 1 }}
      className="border border-zinc-800 bg-zinc-900 overflow-hidden"
    />
  );
}

export default function App() {
  const [session, setSession] = useState(loadSession);
  const [mode, setMode] = useState("LOGIN");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState("PASSENGER");
  const [autoNumber, setAutoNumber] = useState("");
  const [vehicleRegNo, setVehicleRegNo] = useState("");
  const [dlNumber, setDlNumber] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  // Shared live state across dashboards
  const [stands, setStands] = useState(DEFAULT_STANDS);
  const [drivers, setDrivers] = useState([]);
  const [sosAlerts, setSosAlerts] = useState([]);
  const socketRef = useRef(null);

  const user = session?.user || null;
  const userRole = (user?.role || "").toUpperCase();

  useEffect(() => {
    if (session?.user) {
      localStorage.setItem("session", JSON.stringify(session));
    } else {
      localStorage.removeItem("session");
    }
  }, [session]);

  // Connect Socket.io & fetch live stands + drivers
  useEffect(() => {
    fetch(`${API_URL}/api/stands`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows) && rows.length > 0) setStands(rows);
      })
      .catch(() => {});

    fetch(`${API_URL}/api/drivers/available`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setDrivers(rows);
      })
      .catch(() => {});

    const socket = io(API_URL, { transports: ["websocket", "polling"] });
    socketRef.current = socket;

    socket.on("driver:moved", ({ driverId, lat, lng }) => {
      setDrivers((prev) =>
        prev.map((d) =>
          String(d.id) === String(driverId)
            ? { ...d, current_lat: lat, current_lng: lng }
            : d
        )
      );
    });

    socket.on("driver:stand_updated", (updated) => {
      if (!updated?.id) return;
      setDrivers((prev) => {
        const exists = prev.some((d) => String(d.id) === String(updated.id));
        if (exists) {
          return prev.map((d) =>
            String(d.id) === String(updated.id) ? updated : d
          );
        }
        return [updated, ...prev];
      });
    });

    socket.on("sos:alert", (alert) => {
      setSosAlerts((prev) => [alert, ...prev].slice(0, 20));
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, []);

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
        setError("Invalid response from server.");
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

      <main className="max-w-7xl mx-auto p-4 md:p-6">
        {userRole === "DRIVER" ? (
          <DriverView
            user={user}
            driver={session?.driver}
            stands={stands}
            drivers={drivers}
            socket={socketRef.current}
          />
        ) : userRole === "POLICE" ? (
          <PoliceView
            user={user}
            stands={stands}
            drivers={drivers}
            sosAlerts={sosAlerts}
          />
        ) : (
          <PassengerView
            user={user}
            stands={stands}
            drivers={drivers}
            socket={socketRef.current}
          />
        )}
      </main>
    </div>
  );
}

/* ==================== PASSENGER DASHBOARD ==================== */
function PassengerView({ user, stands, drivers, socket }) {
  const [pickupName, setPickupName] = useState(stands[0]?.name || "");
  const [dropName, setDropName] = useState(stands[1]?.name || stands[0]?.name || "");
  const [waitingMins, setWaitingMins] = useState(0);
  const [luggageKg, setLuggageKg] = useState(0);
  const [passengerCount, setPassengerCount] = useState(1);
  const [fare, setFare] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [bookingMsg, setBookingMsg] = useState("");
  const [bookingErr, setBookingErr] = useState("");
  const [busy, setBusy] = useState(false);

  const [category, setCategory] = useState("Overcharging");
  const [description, setDescription] = useState("");
  const [complaintMsg, setComplaintMsg] = useState("");

  useEffect(() => {
    if (!pickupName && stands[0]?.name) setPickupName(stands[0].name);
    if (!dropName && stands[1]?.name) setDropName(stands[1].name);
  }, [stands]);

  const pickup = stands.find((s) => s.name === pickupName) || stands[0];
  const drop = stands.find((s) => s.name === dropName) || stands[1] || stands[0];
  const distanceKm = estimateDistanceKm(pickup, drop);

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

  useEffect(() => {
    if (!socket || !activeTrip?.trip_ref) return;
    socket.emit("join:trip", activeTrip.trip_ref);
    const onUpdated = (t) => setActiveTrip(t);
    socket.on("trip:updated", onUpdated);
    return () => socket.off("trip:updated", onUpdated);
  }, [socket, activeTrip?.trip_ref]);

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
          pickupName: pickup?.name || pickupName,
          pickupLat: pickup?.lat ?? 13.9304,
          pickupLng: pickup?.lng ?? 75.5681,
          dropName: drop?.name || dropName,
          dropLat: drop?.lat ?? 13.9329,
          dropLng: drop?.lng ?? 75.5806,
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

  function handleSOS() {
    if (!socket) return;
    socket.emit("sos:alert", {
      passengerName: user?.name,
      passengerPhone: user?.phone,
      tripRef: activeTrip?.trip_ref || "N/A",
      lat: pickup?.lat ?? 13.9304,
      lng: pickup?.lng ?? 75.5681,
    });
    setBookingMsg("🚨 SOS Alert sent to Shivamogga Traffic Police!");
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
        setComplaintMsg(`Complaint filed. Ref: ${data?.complaint?.complaint_ref || "SAVED"}`);
        setDescription("");
      }
    } catch {
      setComplaintMsg("Could not submit complaint.");
    }
  }

  return (
    <div className="space-y-6">
      {/* Live Map Section */}
      <div className="p-4 rounded-xl border border-amber-500/30 bg-zinc-950">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h2 className="text-lg font-bold text-amber-400">
              Live Map &amp; Prepaid Auto Stands
            </h2>
            <p className="text-xs text-zinc-400">
              🟡 Stands ({stands.length}) · 🟢 Live Autos ({drivers.length}) · 🔵 Pickup · 🔴 Drop
            </p>
          </div>
          <button
            type="button"
            onClick={handleSOS}
            className="px-4 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-bold"
          >
            🚨 SOS Emergency
          </button>
        </div>
        <LiveMap
          stands={stands}
          drivers={drivers}
          pickup={pickup}
          drop={drop}
          height="380px"
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Booking Form */}
        <div className="lg:col-span-2 p-5 rounded-xl border border-zinc-800 bg-zinc-950">
          <h3 className="text-lg font-bold text-amber-400 mb-3">
            Book a Prepaid Auto
          </h3>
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
                <label className="block text-xs text-zinc-400 mb-1">Passengers</label>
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
                <label className="block text-xs text-zinc-400 mb-1">Waiting (mins)</label>
                <input
                  type="number"
                  min={0}
                  value={waitingMins}
                  onChange={(e) => setWaitingMins(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-zinc-400 mb-1">Luggage (kg)</label>
                <input
                  type="number"
                  min={0}
                  value={luggageKg}
                  onChange={(e) => setLuggageKg(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white"
                />
              </div>
            </div>

            <div className="p-4 rounded-lg bg-zinc-900 border border-zinc-800 space-y-1 text-xs">
              <div className="flex justify-between text-zinc-300">
                <span>Estimated Distance</span>
                <span className="font-semibold">{distanceKm} km</span>
              </div>
              {fare && (
                <>
                  <div className="flex justify-between text-zinc-400">
                    <span>Base Fare (up to {fare.baseDistanceKm} km)</span>
                    <span>₹{fare.baseFare}</span>
                  </div>
                  <div className="flex justify-between text-zinc-400">
                    <span>Extra Distance Fare</span>
                    <span>₹{fare.extraKmFare}</span>
                  </div>
                  <div className="flex justify-between text-base font-bold text-amber-400 pt-2 border-t border-zinc-800">
                    <span>Total Locked Fare</span>
                    <span>₹{fare.totalFare}</span>
                  </div>
                </>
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

          {activeTrip && (
            <div className="mt-4 p-4 rounded-lg border border-emerald-500/40 bg-emerald-950/20 text-sm">
              <div className="font-bold text-emerald-400">
                Trip {activeTrip.trip_ref} — {activeTrip.status}
              </div>
              <div className="text-zinc-300 mt-1">
                {activeTrip.pickup_name} → {activeTrip.drop_name} (₹{activeTrip.total_fare})
              </div>
            </div>
          )}
        </div>

        {/* Right: Grievance */}
        <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
          <h3 className="text-base font-bold text-amber-400 mb-3">
            Report Issue / Grievance
          </h3>
          {complaintMsg && <p className="text-xs text-emerald-300 mb-2">{complaintMsg}</p>}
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

/* ==================== DRIVER DASHBOARD ==================== */
function DriverView({ user, driver, stands, drivers, socket }) {
  const [selectedStand, setSelectedStand] = useState(stands[0]?.name || "");
  const [statusMsg, setStatusMsg] = useState("");
  const [trips, setTrips] = useState([]);
  const [isTracking, setIsTracking] = useState(false);
  const watchRef = useRef(null);

  useEffect(() => {
    if (!driver?.id) return;
    fetch(`${API_URL}/api/driver/${driver.id}/trips`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setTrips(rows);
      })
      .catch(() => {});
  }, [driver?.id]);

  async function saveStandLocation() {
    const stand = stands.find((s) => s.name === selectedStand) || stands[0];
    if (!stand) return;
    if (!driver?.id) {
      setStatusMsg("Driver profile pending approval.");
      return;
    }
    try {
      const res = await fetch(`${API_URL}/api/driver/${driver.id}/stand-location`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ standName: stand.name, lat: stand.lat, lng: stand.lng }),
      });
      if (res.ok) setStatusMsg(`Live stand updated to: ${stand.name}`);
    } catch {
      setStatusMsg("Failed to update stand location.");
    }
  }

  function toggleLiveGPS() {
    if (isTracking) {
      if (watchRef.current != null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchRef.current);
      }
      setIsTracking(false);
      setStatusMsg("Live GPS paused.");
      return;
    }
    if (!navigator.geolocation) {
      setStatusMsg("Geolocation not supported in this browser.");
      return;
    }
    setIsTracking(true);
    setStatusMsg("Streaming live GPS location...");
    watchRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        socket?.emit("driver:location", {
          driverId: driver?.id,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => setStatusMsg("Could not read GPS permission."),
      { enableHighAccuracy: true }
    );
  }

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl border border-amber-500/30 bg-zinc-950">
        <h2 className="text-lg font-bold text-amber-400 mb-3">
          Driver Live Map &amp; Stand Location
        </h2>
        <div className="flex flex-wrap gap-3 mb-3">
          <select
            value={selectedStand}
            onChange={(e) => setSelectedStand(e.target.value)}
            className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-700 text-white text-sm"
          >
            {stands.map((s) => (
              <option key={s.id || s.name} value={s.name}>
                {s.name}
              </option>
            ))}
          </select>
          <button
            onClick={saveStandLocation}
            className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-black font-semibold text-sm"
          >
            Set Live Stand Location
          </button>
          <button
            onClick={toggleLiveGPS}
            className={`px-4 py-2 rounded-lg text-sm font-semibold ${
              isTracking ? "bg-red-600 text-white" : "bg-emerald-600 text-white"
            }`}
          >
            {isTracking ? "Stop Live GPS" : "Start Live GPS Tracking"}
          </button>
        </div>
        {statusMsg && <p className="text-xs text-emerald-300 mb-3">{statusMsg}</p>}
        <LiveMap stands={stands} drivers={drivers} height="360px" />
      </div>

      <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
        <h3 className="text-base font-bold text-amber-400 mb-3">
          Recent Ride Requests ({trips.length})
        </h3>
        {trips.length === 0 ? (
          <p className="text-xs text-zinc-400">No ride requests yet.</p>
        ) : (
          <div className="space-y-2">
            {trips.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 text-xs flex justify-between"
              >
                <span>
                  {t.pickup_name} → {t.drop_name} (₹{t.total_fare})
                </span>
                <span className="text-amber-400 font-semibold">{t.status}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== TRAFFIC POLICE ADMIN PORTAL ==================== */
function PoliceView({ user, stands, drivers, sosAlerts }) {
  const [allDrivers, setAllDrivers] = useState(drivers);

  useEffect(() => {
    fetch(`${API_URL}/api/police/drivers`)
      .then((r) => r.json())
      .then((rows) => {
        if (Array.isArray(rows)) setAllDrivers(rows);
      })
      .catch(() => {});
  }, []);

  return (
    <div className="space-y-6">
      <div className="p-4 rounded-xl border border-amber-500/30 bg-zinc-950">
        <h2 className="text-lg font-bold text-amber-400 mb-1">
          Traffic Police Live Monitoring Map
        </h2>
        <p className="text-xs text-zinc-400 mb-3">
          Welcome, {user?.name}. Monitoring {stands.length} stands and {drivers.length} active autos.
        </p>
        <LiveMap stands={stands} drivers={drivers} height="400px" />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="p-5 rounded-xl border border-red-500/40 bg-zinc-950">
          <h3 className="text-base font-bold text-red-400 mb-3">
            Live SOS Alerts ({sosAlerts.length})
          </h3>
          {sosAlerts.length === 0 ? (
            <p className="text-xs text-zinc-400">No active SOS alerts.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {sosAlerts.map((a, i) => (
                <li key={i} className="p-3 rounded-lg bg-red-950/50 border border-red-500/30">
                  <strong>{a.passengerName}</strong> ({a.passengerPhone}) · Trip {a.tripRef}
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="p-5 rounded-xl border border-zinc-800 bg-zinc-950">
          <h3 className="text-base font-bold text-amber-400 mb-3">
            Registered Drivers ({allDrivers.length})
          </h3>
          <ul className="space-y-2 text-xs max-h-64 overflow-y-auto">
            {allDrivers.map((d) => (
              <li
                key={d.id}
                className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 flex justify-between"
              >
                <span>
                  {d.name} · {d.vehicle_reg_no || d.auto_number || "Auto"}
                </span>
                <span className="text-amber-400">{d.status}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
