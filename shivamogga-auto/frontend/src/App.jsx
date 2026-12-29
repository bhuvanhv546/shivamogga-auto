import React, { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import { QRCodeSVG } from "qrcode.react";
import {
  ShieldCheck,
  Navigation,
  AlertTriangle,
  QrCode,
  Printer,
  CheckCircle2,
  XCircle,
  Clock,
  Phone,
  MapPin,
  Receipt,
  Settings,
  UserCheck,
  History,
  Siren,
  Search,
} from "lucide-react";
import {
  SHIVAMOGGA_CENTER,
  PREPAID_STANDS,
  DEFAULT_FARE_CONFIG,
  INITIAL_DRIVERS,
  INITIAL_GRIEVANCES,
} from "./data/seedData";
import {
  fetchRouteDistance,
  detectTariffSlot,
  calculateOfficialFare,
} from "./utils/fareCalculator";

const API_BASE = "http://localhost:8000";

const makePin = (color) =>
  L.divIcon({
    className: "",
    html: `<div style="width:16px;height:16px;border-radius:9999px;background:${color};border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4)"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });

const standIcon = makePin("#2563eb");
const driverIcon = makePin("#10b981");
const pickupIcon = makePin("#0f172a");
const movingAutoIcon = L.divIcon({
  className: "",
  html: `<div style="width:26px;height:26px;border-radius:9999px;background:#f59e0b;border:3px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 4px 10px rgba(0,0,0,0.45)">🛺</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

const loadLS = (key, fallback) => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
};

export default function App() {
  const [role, setRole] = useState("passenger");
  const [verifyRegId, setVerifyRegId] = useState("SMG-AUTO-101");
  const [backendOnline, setBackendOnline] = useState(false);

  const [fareConfig, setFareConfig] = useState(() =>
    loadLS("ps06_fare_config", DEFAULT_FARE_CONFIG)
  );
  const [auditLogs, setAuditLogs] = useState(() =>
    loadLS("ps06_audit_logs", [
      {
        id: "AUD-1",
        orderRef: "RTA-SMG-2026-04",
        previousRate: "Initial",
        newRate: "Base ₹36 / ₹18/km / Night 1.5x",
        officer: "RTO Shivamogga Admin",
        timestamp: new Date().toISOString(),
      },
    ])
  );
  const [drivers, setDrivers] = useState(() =>
    loadLS("ps06_drivers", INITIAL_DRIVERS)
  );
  const [trips, setTrips] = useState(() => loadLS("ps06_trips", []));
  const [grievances, setGrievances] = useState(() =>
    loadLS("ps06_grievances", INITIAL_GRIEVANCES)
  );
  const [sosAlerts, setSosAlerts] = useState(() => loadLS("ps06_sos", []));

  useEffect(() => {
    localStorage.setItem("ps06_fare_config", JSON.stringify(fareConfig));
    localStorage.setItem("ps06_audit_logs", JSON.stringify(auditLogs));
    localStorage.setItem("ps06_drivers", JSON.stringify(drivers));
    localStorage.setItem("ps06_trips", JSON.stringify(trips));
    localStorage.setItem("ps06_grievances", JSON.stringify(grievances));
    localStorage.setItem("ps06_sos", JSON.stringify(sosAlerts));
  }, [fareConfig, auditLogs, drivers, trips, grievances, sosAlerts]);

  // Pull live drivers from Python FastAPI backend (http://localhost:8000)
  const syncDriversFromBackend = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers`);
      if (!res.ok) throw new Error("Backend error");
      const serverDrivers = await res.json();
      if (Array.isArray(serverDrivers) && serverDrivers.length > 0) {
        const hydrated = serverDrivers.map((d, idx) => ({
          ...d,
          online: d.status === "active",
          lat: d.lat ?? 13.9299 + (idx % 5) * 0.002 - 0.003,
          lng: d.lng ?? 75.5681 + (idx % 4) * 0.002 - 0.003,
        }));
        setDrivers(hydrated);
        setBackendOnline(true);
      }
    } catch {
      setBackendOnline(false);
    }
  };

  useEffect(() => {
    syncDriversFromBackend();
  }, []);

  const [pickup, setPickup] = useState(PREPAID_STANDS[0]);
  const [drop, setDrop] = useState(PREPAID_STANDS[4]);
  const [luggage, setLuggage] = useState(0);
  const [slotOverride, setSlotOverride] = useState("AUTO");
  const [routeInfo, setRouteInfo] = useState({
    distanceKm: 1.4,
    durationMin: 6,
    polyline: [
      [PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng],
      [PREPAID_STANDS[4].lat, PREPAID_STANDS[4].lng],
    ],
    source: "OSRM Road Network",
  });
  const [activeTrip, setActiveTrip] = useState(null);
  const [liveAutoPos, setLiveAutoPos] = useState(null);
  const [routeProgress, setRouteProgress] = useState(0);
  const [historyQuery, setHistoryQuery] = useState("");
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [regForm, setRegForm] = useState({
    full_name: "",
    phone: "",
    vehicle_no: "KA-14-",
    dl_number: "",
    permit_expiry: "2028-01-01",
    insurance_expiry: "2027-06-01",
  });
  const [activeDriverId, setActiveDriverId] = useState(1);
  const [adminFare, setAdminFare] = useState(fareConfig);
  const [mismatchReason, setMismatchReason] = useState(
    "Driver doesn't match photo"
  );
  const [mismatchNote, setMismatchNote] = useState("");

  useEffect(() => {
    let mounted = true;
    fetchRouteDistance(pickup, drop).then((res) => {
      if (mounted) setRouteInfo(res);
    });
    return () => {
      mounted = false;
    };
  }, [pickup, drop]);

  // Smooth GPS movement along OSRM polyline during active trip
  useEffect(() => {
    if (!activeTrip || !routeInfo.polyline || routeInfo.polyline.length < 2) {
      setLiveAutoPos(null);
      setRouteProgress(0);
      return;
    }

    if (activeTrip.status === "Completed") {
      const end = routeInfo.polyline[routeInfo.polyline.length - 1];
      setLiveAutoPos(end);
      setRouteProgress(100);
      return;
    }

    const shouldMove = ["Accepted", "Trip Started"].includes(activeTrip.status);
    if (!shouldMove) {
      setLiveAutoPos(routeInfo.polyline[0]);
      setRouteProgress(0);
      return;
    }

    let stepIndex = 0;
    const totalPoints = routeInfo.polyline.length;
    setLiveAutoPos(routeInfo.polyline[0]);
    setRouteProgress(0);

    const intervalMs = Math.max(
      80,
      Math.min(600, Math.floor(15000 / totalPoints))
    );
    const timer = setInterval(() => {
      stepIndex += 1;
      if (stepIndex >= totalPoints) {
        clearInterval(timer);
        setLiveAutoPos(routeInfo.polyline[totalPoints - 1]);
        setRouteProgress(100);
        return;
      }

      const nextPoint = routeInfo.polyline[stepIndex];
      setLiveAutoPos(nextPoint);
      setRouteProgress(Math.round((stepIndex / (totalPoints - 1)) * 100));

      setDrivers((prev) =>
        prev.map((d) =>
          String(d.id) === String(activeTrip.driver.id)
            ? { ...d, lat: nextPoint[0], lng: nextPoint[1] }
            : d
        )
      );
    }, intervalMs);

    return () => clearInterval(timer);
  }, [activeTrip?.id, activeTrip?.status, routeInfo.polyline]);

  const activeSlot = useMemo(
    () => detectTariffSlot(fareConfig, new Date(), slotOverride),
    [fareConfig, slotOverride]
  );

  const fareBreakdown = useMemo(
    () =>
      calculateOfficialFare({
        distanceKm: routeInfo.distanceKm,
        luggageCount: luggage,
        config: fareConfig,
        slot: activeSlot,
      }),
    [routeInfo.distanceKm, luggage, fareConfig, activeSlot]
  );

  const activeDrivers = drivers.filter((d) => d.status === "active" && d.online);

  const handleUseDemoGPS = () => setPickup(PREPAID_STANDS[0]);

  const handleBookNow = () => {
    const assigned =
      activeDrivers[0] || drivers.find((d) => d.status === "active");
    if (!assigned)
      return alert("No verified active drivers available right now.");
    const bookingId = `BK-SMG-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const newTrip = {
      id: bookingId,
      createdAt: new Date().toISOString(),
      pickup: pickup.name,
      drop: drop.name,
      pickupCoords: [pickup.lat, pickup.lng],
      dropCoords: [drop.lat, drop.lng],
      status: "Requested",
      driver: assigned,
      fareSnapshot: { ...fareBreakdown },
    };
    setTrips((prev) => [newTrip, ...prev]);
    setActiveTrip(newTrip);
  };

  const advanceTripStatus = (nextStatus) => {
    if (!activeTrip) return;
    const updated = { ...activeTrip, status: nextStatus };
    setActiveTrip(updated);
    setTrips((prev) => prev.map((t) => (t.id === updated.id ? updated : t)));
  };

  const triggerSOS = () => {
    if (!activeTrip) return;
    const currentLat = liveAutoPos ? liveAutoPos[0] : activeTrip.pickupCoords[0];
    const currentLng = liveAutoPos ? liveAutoPos[1] : activeTrip.pickupCoords[1];
    const alertItem = {
      id: `SOS-${Date.now()}`,
      bookingId: activeTrip.id,
      driverRegId: activeTrip.driver.reg_id,
      vehicleNo: activeTrip.driver.vehicle_no,
      lat: currentLat,
      lng: currentLng,
      timestamp: new Date().toISOString(),
    };
    setSosAlerts((prev) => [alertItem, ...prev]);
    window.alert(
      `EMERGENCY SOS sent for ${activeTrip.id} at (${currentLat.toFixed(
        4
      )}, ${currentLng.toFixed(4)})!`
    );
  };

  const fileGrievance = (trip, category = "Overcharging") => {
    const ref = `GRV-2026-${Math.floor(1000 + Math.random() * 9000)}`;
    const item = {
      id: ref,
      bookingId: trip.id,
      driverRegId: trip.driver.reg_id,
      vehicleNo: trip.driver.vehicle_no,
      category,
      lockedFare: trip.fareSnapshot.totalFare,
      description: `Locked official fare was ₹${trip.fareSnapshot.totalFare} (${trip.fareSnapshot.orderRef}).`,
      status: "Submitted",
      officerRemark: "",
      createdAt: new Date().toISOString(),
    };
    setGrievances((prev) => [item, ...prev]);
    window.alert(`Grievance logged with Reference ID: ${ref}`);
  };

  const handleRegisterDriver = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(`${API_BASE}/api/drivers/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: regForm.full_name,
          phone: regForm.phone,
          vehicle_no: regForm.vehicle_no,
          dl_number: regForm.dl_number,
          dl_expiry: "2030-01-01",
          permit_no: "SMG-CC-2026-NEW",
          permit_expiry: regForm.permit_expiry,
          insurance_expiry: regForm.insurance_expiry,
          aadhaar_private: "[Aadhaar Redacted]",
          address_private: "Shivamogga",
        }),
      });
      if (!res.ok) throw new Error("API failed");
      await syncDriversFromBackend();
      window.alert(
        "Saved to SQLite! Status is PENDING Traffic Police approval."
      );
    } catch {
      const newDriver = {
        id: `d-${Date.now()}`,
        reg_id: null,
        ...regForm,
        show_phone_public: true,
        photo_url: `https://api.dicebear.com/7.x/avataaars/svg?seed=${encodeURIComponent(
          regForm.full_name || "Driver"
        )}`,
        status: "pending",
        online: false,
        rating: 4.5,
        lat: 13.9305,
        lng: 75.5688,
      };
      setDrivers((prev) => [newDriver, ...prev]);
      setActiveDriverId(newDriver.id);
      window.alert("Saved locally! Status is PENDING Traffic Police approval.");
    }
    setRegForm({
      full_name: "",
      phone: "",
      vehicle_no: "KA-14-",
      dl_number: "",
      permit_expiry: "2028-01-01",
      insurance_expiry: "2027-06-01",
    });
  };

  const approveDriver = async (driverId) => {
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/${driverId}/approve`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("API failed");
      await syncDriversFromBackend();
    } catch {
      setDrivers((prev) =>
        prev.map((d) =>
          String(d.id) === String(driverId)
            ? {
                ...d,
                status: "active",
                online: true,
                reg_id:
                  d.reg_id ||
                  `SMG-AUTO-${Math.floor(105 + Math.random() * 800)}`,
              }
            : d
        )
      );
    }
  };

  const suspendDriver = async (driver) => {
    const targetId = driver.reg_id || driver.id;
    try {
      const res = await fetch(`${API_BASE}/api/admin/drivers/${targetId}/suspend`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remark: "Suspended by Traffic Police" }),
      });
      if (!res.ok) throw new Error("API failed");
      await syncDriversFromBackend();
    } catch {
      setDrivers((prev) =>
        prev.map((d) =>
          String(d.id) === String(driver.id)
            ? {
                ...d,
                status: "suspended",
                online: false,
                remark: "Suspended by Traffic Police",
              }
            : d
        )
      );
    }
  };

  const publishFareConfig = () => {
    const prevSummary = `Base ₹${fareConfig.baseFare} / ₹${fareConfig.perKmRate}/km / Night ${fareConfig.nightMultiplier}x`;
    const newSummary = `Base ₹${adminFare.baseFare} / ₹${adminFare.perKmRate}/km / Night ${adminFare.nightMultiplier}x`;
    setFareConfig({ ...adminFare });
    setAuditLogs((prev) => [
      {
        id: `AUD-${Date.now()}`,
        orderRef: adminFare.orderRef,
        previousRate: prevSummary,
        newRate: newSummary,
        officer: "Traffic Police Inspector (SMG)",
        timestamp: new Date().toISOString(),
      },
      ...prev,
    ]);
    window.alert(
      `Published ${adminFare.orderRef}. Passenger calculators updated live.`
    );
  };

  const submitMismatchReport = async (e) => {
    e.preventDefault();
    try {
      const res = await fetch(
        `${API_BASE}/api/verify/${verifyRegId}/report-mismatch`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ reason: mismatchReason, note: mismatchNote }),
        }
      );
      if (!res.ok) throw new Error("API failed");
      const data = await res.json();
      setGrievances((prev) => [
        {
          id: data.alert_ref,
          bookingId: "QR-VERIFY",
          driverRegId: verifyRegId,
          vehicleNo: verifyDriver?.vehicle_no || "UNKNOWN",
          category: "Misconduct",
          lockedFare: 0,
          description: `[MISMATCH] ${mismatchReason}: ${mismatchNote}`,
          status: "Submitted",
          officerRemark: "",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      window.alert(`Mismatch Alert ${data.alert_ref} saved to Traffic Police DB!`);
    } catch {
      const ref = `MIS-2026-${Math.floor(1000 + Math.random() * 9000)}`;
      setGrievances((prev) => [
        {
          id: ref,
          bookingId: "QR-VERIFY",
          driverRegId: verifyRegId,
          vehicleNo: verifyDriver?.vehicle_no || "UNKNOWN",
          category: "Misconduct",
          lockedFare: 0,
          description: `[MISMATCH] ${mismatchReason}: ${mismatchNote}`,
          status: "Submitted",
          officerRemark: "",
          createdAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      window.alert(`Mismatch Alert ${ref} sent to Shivamogga Traffic Police!`);
    }
    setMismatchNote("");
  };

  const currentDriver =
    drivers.find((d) => String(d.id) === String(activeDriverId)) || drivers[0];
  const verifyDriver =
    drivers.find((d) => d.reg_id === verifyRegId) || drivers[0];

  const filteredTrips = trips.filter(
    (t) =>
      t.id.toLowerCase().includes(historyQuery.toLowerCase()) ||
      t.driver.vehicle_no.toLowerCase().includes(historyQuery.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="no-print bg-slate-900 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-7 h-7 text-emerald-400" />
            <div>
              <h1 className="font-bold text-lg leading-tight">
                Shivamogga Smart Auto (PS-06)
              </h1>
              <p className="text-xs text-slate-300">
                RTO KA-14 • Official Order: {fareConfig.orderRef} •{" "}
                <span className={backendOnline ? "text-emerald-400" : "text-amber-300"}>
                  {backendOnline ? "FastAPI SQLite Live" : "Local Demo Mode"}
                </span>
              </p>
            </div>
          </div>

          <nav className="flex flex-wrap gap-1.5">
            {[
              { id: "passenger", label: "Passenger Portal", icon: Navigation },
              { id: "driver", label: "Auto Driver Portal", icon: UserCheck },
              { id: "admin", label: "Traffic Police Admin", icon: Settings },
              { id: "verify", label: "Public QR Verify", icon: QrCode },
            ].map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  onClick={() => setRole(tab.id)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition ${
                    role === tab.id
                      ? "bg-emerald-500 text-white"
                      : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 py-6">
        {role === "passenger" && (
          <div className="grid lg:grid-cols-12 gap-6">
            <div className="lg:col-span-5 space-y-4">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-bold text-slate-900 text-lg">
                    1-Tap Fair-Price Booking
                  </h2>
                  <button
                    onClick={handleUseDemoGPS}
                    className="text-xs bg-blue-50 text-blue-700 px-2.5 py-1 rounded-md font-medium hover:bg-blue-100"
                  >
                    Use Demo GPS
                  </button>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Pickup Stand / Location
                    </label>
                    <select
                      className="w-full mt-1 border rounded-lg px-3 py-2 text-sm"
                      value={pickup.id}
                      onChange={(e) =>
                        setPickup(
                          PREPAID_STANDS.find((s) => s.id === e.target.value)
                        )
                      }
                    >
                      {PREPAID_STANDS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-600">
                      Destination
                    </label>
                    <select
                      className="w-full mt-1 border rounded-lg px-3 py-2 text-sm"
                      value={drop.id}
                      onChange={(e) =>
                        setDrop(
                          PREPAID_STANDS.find((s) => s.id === e.target.value)
                        )
                      }
                    >
                      {PREPAID_STANDS.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="text-xs font-semibold text-slate-600">
                        Extra Luggage (&gt;20kg)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={5}
                        value={luggage}
                        onChange={(e) => setLuggage(Number(e.target.value))}
                        className="w-full mt-1 border rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-semibold text-slate-600">
                        Tariff Slot Preview
                      </label>
                      <select
                        value={slotOverride}
                        onChange={(e) => setSlotOverride(e.target.value)}
                        className="w-full mt-1 border rounded-lg px-3 py-2 text-sm"
                      >
                        <option value="AUTO">Auto ({activeSlot})</option>
                        <option value="DAY">Day Tariff</option>
                        <option value="PEAK">Peak Tariff</option>
                        <option value="NIGHT">Night Tariff (1.5×)</option>
                      </select>
                    </div>
                  </div>
                </div>

                <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-2 text-sm">
                  <div className="flex justify-between items-center">
                    <span className="font-bold text-emerald-900">
                      Locked Official Fare ({fareBreakdown.slot})
                    </span>
                    <span className="text-xs bg-emerald-200 text-emerald-900 px-2 py-0.5 rounded font-mono">
                      {fareBreakdown.orderRef}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Road Distance ({routeInfo.source})</span>
                    <span className="font-medium">
                      {fareBreakdown.distanceKm} km
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>Base Fare (first {fareBreakdown.baseDistanceKm} km)</span>
                    <span>₹{fareBreakdown.baseFare}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>
                      Extra Distance ({fareBreakdown.extraDistanceKm} km × ₹
                      {fareBreakdown.perKmRate})
                    </span>
                    <span>₹{fareBreakdown.extraDistanceFare}</span>
                  </div>
                  {fareBreakdown.surcharge > 0 && (
                    <div className="flex justify-between text-amber-800 font-medium">
                      <span>{fareBreakdown.slot} Surcharge</span>
                      <span>+₹{fareBreakdown.surcharge}</span>
                    </div>
                  )}
                  {fareBreakdown.luggageFare > 0 && (
                    <div className="flex justify-between text-slate-700">
                      <span>
                        Extra Luggage ({luggage} × ₹{fareConfig.luggageFee})
                      </span>
                      <span>₹{fareBreakdown.luggageFare}</span>
                    </div>
                  )}
                  <div className="border-t border-emerald-200 pt-2 flex justify-between text-lg font-extrabold text-emerald-900">
                    <span>Total Locked Fare</span>
                    <span>₹{fareBreakdown.totalFare}</span>
                  </div>
                </div>

                <button
                  onClick={handleBookNow}
                  className="w-full bg-slate-900 hover:bg-slate-800 text-white font-semibold py-3 rounded-xl transition"
                >
                  Book Now in 1 Tap — ₹{fareBreakdown.totalFare}
                </button>
              </div>

              {activeTrip && (
                <div className="bg-white rounded-xl shadow-sm border-2 border-blue-500 p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <span className="text-xs font-mono text-blue-700 font-bold">
                        {activeTrip.id}
                      </span>
                      <h3 className="font-bold text-slate-900">
                        Status: {activeTrip.status}
                      </h3>
                    </div>
                    <button
                      onClick={triggerSOS}
                      className="flex items-center gap-1 bg-red-600 hover:bg-red-700 text-white px-3 py-1.5 rounded-lg text-xs font-bold animate-pulse"
                    >
                      <Siren className="w-4 h-4" /> EMERGENCY SOS
                    </button>
                  </div>

                  <div className="flex items-center gap-3 bg-slate-50 p-3 rounded-lg">
                    <img
                      src={activeTrip.driver.photo_url}
                      alt={activeTrip.driver.full_name}
                      className="w-12 h-12 rounded-full bg-slate-200"
                    />
                    <div className="text-sm">
                      <p className="font-bold">{activeTrip.driver.full_name}</p>
                      <p className="text-slate-600">
                        {activeTrip.driver.vehicle_no} •{" "}
                        {activeTrip.driver.reg_id}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex justify-between text-xs text-slate-600">
                      <span>Live Route Progress</span>
                      <span className="font-semibold">{routeProgress}%</span>
                    </div>
                    <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                      <div
                        className="bg-emerald-500 h-full transition-all duration-300"
                        style={{ width: `${routeProgress}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {["Accepted", "Arrived", "Trip Started", "Completed"].map(
                      (st) => (
                        <button
                          key={st}
                          onClick={() => advanceTripStatus(st)}
                          className="text-xs border border-slate-300 px-2.5 py-1 rounded-md hover:bg-slate-100"
                        >
                          Mark {st}
                        </button>
                      )
                    )}
                    <button
                      onClick={() => fileGrievance(activeTrip, "Overcharging")}
                      className="text-xs bg-amber-100 text-amber-900 px-2.5 py-1 rounded-md font-semibold ml-auto"
                    >
                      Driver demanded more?
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="lg:col-span-7 space-y-6">
              <div className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden">
                <div className="px-4 py-2.5 border-b flex justify-between items-center text-sm">
                  <span className="font-bold flex items-center gap-1.5">
                    <MapPin className="w-4 h-4 text-blue-600" />
                    Shivamogga Live Auto & Prepaid Stand Map
                  </span>
                  <span className="text-xs text-slate-500">
                    Blue: Stands • Green: Verified Autos • Yellow: Active Trip
                  </span>
                </div>
                <div className="h-[380px]">
                  <MapContainer
                    center={SHIVAMOGGA_CENTER}
                    zoom={14}
                    className="h-full w-full"
                  >
                    <TileLayer
                      attribution="&copy; OpenStreetMap"
                      url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
                    />
                    {PREPAID_STANDS.map((s) => (
                      <Marker key={s.id} position={[s.lat, s.lng]} icon={standIcon}>
                        <Popup>
                          <strong>{s.name}</strong>
                          <br />
                          <button
                            onClick={() => setPickup(s)}
                            className="text-blue-600 underline text-xs mt-1"
                          >
                            Book from this Stand
                          </button>
                        </Popup>
                      </Marker>
                    ))}
                    {activeDrivers.map((d) => (
                      <Marker key={d.id} position={[d.lat, d.lng]} icon={driverIcon}>
                        <Popup>
                          <strong>{d.full_name}</strong> ({d.vehicle_no})<br />
                          ID: {d.reg_id} • ★ {d.rating}
                        </Popup>
                      </Marker>
                    ))}
                    <Marker
                      position={[pickup.lat, pickup.lng]}
                      icon={pickupIcon}
                    />
                    <Polyline
                      positions={routeInfo.polyline}
                      color="#2563eb"
                      weight={4}
                    />
                    {activeTrip && liveAutoPos && (
                      <Marker position={liveAutoPos} icon={movingAutoIcon}>
                        <Popup>
                          <strong>{activeTrip.driver.full_name}</strong> (
                          {activeTrip.driver.vehicle_no})
                          <br />
                          Status: {activeTrip.status} • {routeProgress}% complete
                        </Popup>
                      </Marker>
                    )}
                  </MapContainer>
                </div>
              </div>

              <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h3 className="font-bold flex items-center gap-1.5">
                    <History className="w-4 h-4" /> Journey History & Locked
                    Receipts
                  </h3>
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                    <input
                      placeholder="Search BK ID / KA-14..."
                      value={historyQuery}
                      onChange={(e) => setHistoryQuery(e.target.value)}
                      className="pl-8 pr-3 py-1.5 text-xs border rounded-lg"
                    />
                  </div>
                </div>
                {filteredTrips.length === 0 ? (
                  <p className="text-sm text-slate-500 py-4">
                    No trips booked yet. Tap <strong>Book Now in 1 Tap</strong>{" "}
                    above to generate a locked receipt.
                  </p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left">
                      <thead className="bg-slate-50 text-slate-600">
                        <tr>
                          <th className="p-2">Ref ID</th>
                          <th className="p-2">Route</th>
                          <th className="p-2">Vehicle</th>
                          <th className="p-2">Locked Fare</th>
                          <th className="p-2">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredTrips.map((t) => (
                          <tr key={t.id} className="border-t">
                            <td className="p-2 font-mono font-semibold">
                              {t.id}
                            </td>
                            <td className="p-2">
                              {t.pickup} → {t.drop}
                            </td>
                            <td className="p-2">{t.driver.vehicle_no}</td>
                            <td className="p-2 font-bold text-emerald-700">
                              ₹{t.fareSnapshot.totalFare}
                            </td>
                            <td className="p-2">
                              <button
                                onClick={() => setSelectedReceipt(t)}
                                className="text-blue-600 underline"
                              >
                                View Receipt
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {role === "driver" && (
          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-6">
              <h2 className="font-bold text-lg mb-4">
                Driver & Vehicle Registration
              </h2>
              <form onSubmit={handleRegisterDriver} className="space-y-3 text-sm">
                <input
                  required
                  placeholder="Full Name"
                  value={regForm.full_name}
                  onChange={(e) =>
                    setRegForm({ ...regForm, full_name: e.target.value })
                  }
                  className="w-full border rounded-lg px-3 py-2"
                />
                <input
                  required
                  placeholder="Phone Number"
                  value={regForm.phone}
                  onChange={(e) =>
                    setRegForm({ ...regForm, phone: e.target.value })
                  }
                  className="w-full border rounded-lg px-3 py-2"
                />
                <input
                  required
                  placeholder="Vehicle Reg No (KA-14-...)"
                  value={regForm.vehicle_no}
                  onChange={(e) =>
                    setRegForm({ ...regForm, vehicle_no: e.target.value })
                  }
                  className="w-full border rounded-lg px-3 py-2"
                />
                <input
                  required
                  placeholder="Driving Licence (DL) Number"
                  value={regForm.dl_number}
                  onChange={(e) =>
                    setRegForm({ ...regForm, dl_number: e.target.value })
                  }
                  className="w-full border rounded-lg px-3 py-2"
                />
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500">
                      Permit Expiry
                    </label>
                    <input
                      type="date"
                      value={regForm.permit_expiry}
                      onChange={(e) =>
                        setRegForm({
                          ...regForm,
                          permit_expiry: e.target.value,
                        })
                      }
                      className="w-full border rounded-lg px-3 py-2"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Insurance Expiry
                    </label>
                    <input
                      type="date"
                      value={regForm.insurance_expiry}
                      onChange={(e) =>
                        setRegForm({
                          ...regForm,
                          insurance_expiry: e.target.value,
                        })
                      }
                      className="w-full border rounded-lg px-3 py-2"
                    />
                  </div>
                </div>
                <button className="w-full bg-slate-900 text-white py-2.5 rounded-lg font-semibold">
                  Submit for Traffic Police Approval
                </button>
              </form>
            </div>

            <div className="space-y-4">
              <div className="no-print flex items-center gap-2">
                <label className="text-xs font-semibold">Preview Driver:</label>
                <select
                  value={activeDriverId}
                  onChange={(e) => setActiveDriverId(e.target.value)}
                  className="border rounded-lg px-2 py-1 text-sm"
                >
                  {drivers.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.full_name} ({d.status.toUpperCase()})
                    </option>
                  ))}
                </select>
              </div>

              <div className="print-only bg-white rounded-2xl shadow-sm border-2 border-slate-900 p-6 text-center max-w-sm mx-auto">
                <div className="bg-slate-900 text-white py-2 px-4 rounded-lg mb-4">
                  <p className="text-xs uppercase tracking-wider text-emerald-400 font-bold">
                    Shivamogga Traffic Police
                  </p>
                  <p className="font-bold text-sm">
                    Verified Auto-Rickshaw Badge
                  </p>
                </div>

                {currentDriver.status === "active" ? (
                  <>
                    <img
                      src={currentDriver.photo_url}
                      alt={currentDriver.full_name}
                      className="w-20 h-20 rounded-full mx-auto border-4 border-emerald-500 mb-2"
                    />
                    <h3 className="font-bold text-lg">
                      {currentDriver.full_name}
                    </h3>
                    <p className="text-sm font-mono font-semibold text-slate-700">
                      {currentDriver.vehicle_no} • {currentDriver.reg_id}
                    </p>
                    <div className="my-4 inline-block p-3 bg-white border rounded-xl">
                      {backendOnline ? (
                        <img
                          src={`${API_BASE}/api/drivers/${currentDriver.reg_id}/qr`}
                          alt="Verified QR Badge"
                          className="w-40 h-40 mx-auto"
                        />
                      ) : (
                        <QRCodeSVG
                          value={`${window.location.origin}/verify/${currentDriver.reg_id}`}
                          size={160}
                          level="H"
                        />
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500">
                      Scan to verify official registration. Zero personal IDs
                      stored in QR.
                    </p>
                    <button
                      onClick={() => window.print()}
                      className="no-print mt-4 inline-flex items-center gap-1.5 bg-emerald-600 text-white px-4 py-2 rounded-lg text-sm font-semibold"
                    >
                      <Printer className="w-4 h-4" /> Print QR Badge
                    </button>
                  </>
                ) : (
                  <div className="py-10 text-amber-800 bg-amber-50 rounded-xl">
                    <Clock className="w-10 h-10 mx-auto mb-2" />
                    <p className="font-bold uppercase">{currentDriver.status}</p>
                    <p className="text-xs mt-1">
                      QR Badge unlocks only after Traffic Police approval.
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {role === "admin" && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              {[
                { label: "Total Drivers", val: drivers.length },
                {
                  label: "Verified Active",
                  val: drivers.filter((d) => d.status === "active").length,
                },
                {
                  label: "Pending Approvals",
                  val: drivers.filter((d) => d.status === "pending").length,
                },
                {
                  label: "Active SOS Alerts",
                  val: sosAlerts.length,
                  alert: true,
                },
              ].map((k) => (
                <div
                  key={k.label}
                  className={`bg-white p-4 rounded-xl border ${
                    k.alert && k.val > 0
                      ? "border-red-500 bg-red-50"
                      : "border-slate-200"
                  }`}
                >
                  <p className="text-xs text-slate-500">{k.label}</p>
                  <p className="text-2xl font-extrabold">{k.val}</p>
                </div>
              ))}
            </div>

            {sosAlerts.length > 0 && (
              <div className="bg-red-600 text-white p-4 rounded-xl flex items-center gap-2">
                <Siren className="w-5 h-5" />
                <span className="font-bold">
                  LIVE SOS ALERT: Booking {sosAlerts[0].bookingId} •{" "}
                  {sosAlerts[0].vehicleNo} ({sosAlerts[0].lat.toFixed(4)},{" "}
                  {sosAlerts[0].lng.toFixed(4)})
                </span>
              </div>
            )}

            <div className="grid lg:grid-cols-2 gap-6">
              <div className="bg-white rounded-xl border border-slate-200 p-5">
                <h2 className="font-bold text-lg mb-3">
                  Driver Approval Queue
                </h2>
                <div className="space-y-3">
                  {drivers.map((d) => (
                    <div
                      key={d.id}
                      className="flex flex-wrap items-center justify-between gap-2 p-3 border rounded-lg text-sm"
                    >
                      <div>
                        <p className="font-bold">
                          {d.full_name}{" "}
                          <span className="text-xs font-mono text-slate-500">
                            ({d.vehicle_no})
                          </span>
                        </p>
                        <p className="text-xs text-slate-500">
                          Status:{" "}
                          <strong className="uppercase">{d.status}</strong> •
                          Permit: {d.permit_expiry}
                        </p>
                      </div>
                      <div className="flex gap-1.5">
                        {d.status !== "active" && (
                          <button
                            onClick={() => approveDriver(d.id)}
                            className="bg-emerald-600 text-white px-2.5 py-1 rounded text-xs font-semibold"
                          >
                            Approve
                          </button>
                        )}
                        {d.status !== "suspended" && (
                          <button
                            onClick={() => suspendDriver(d)}
                            className="bg-red-600 text-white px-2.5 py-1 rounded text-xs font-semibold"
                          >
                            Suspend
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-3 text-sm">
                <h2 className="font-bold text-lg">
                  Official Fare Config & Audit
                </h2>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-slate-500">
                      Order Ref No.
                    </label>
                    <input
                      value={adminFare.orderRef}
                      onChange={(e) =>
                        setAdminFare({ ...adminFare, orderRef: e.target.value })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Base Distance (km)
                    </label>
                    <input
                      type="number"
                      step="0.5"
                      value={adminFare.baseDistanceKm}
                      onChange={(e) =>
                        setAdminFare({
                          ...adminFare,
                          baseDistanceKm: Number(e.target.value),
                        })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Base Fare (₹)
                    </label>
                    <input
                      type="number"
                      value={adminFare.baseFare}
                      onChange={(e) =>
                        setAdminFare({
                          ...adminFare,
                          baseFare: Number(e.target.value),
                        })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Per-KM Rate (₹)
                    </label>
                    <input
                      type="number"
                      value={adminFare.perKmRate}
                      onChange={(e) =>
                        setAdminFare({
                          ...adminFare,
                          perKmRate: Number(e.target.value),
                        })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Night Multiplier
                    </label>
                    <input
                      type="number"
                      step="0.1"
                      value={adminFare.nightMultiplier}
                      onChange={(e) =>
                        setAdminFare({
                          ...adminFare,
                          nightMultiplier: Number(e.target.value),
                        })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">
                      Luggage Fee (₹)
                    </label>
                    <input
                      type="number"
                      value={adminFare.luggageFee}
                      onChange={(e) =>
                        setAdminFare({
                          ...adminFare,
                          luggageFee: Number(e.target.value),
                        })
                      }
                      className="w-full border rounded-lg px-2.5 py-1.5"
                    />
                  </div>
                </div>
                <button
                  onClick={publishFareConfig}
                  className="w-full bg-slate-900 text-white py-2 rounded-lg font-semibold"
                >
                  Save & Publish Official Rates
                </button>
                <div className="border-t pt-3">
                  <p className="text-xs font-bold text-slate-600 mb-1">
                    Immutable Fare Audit Trail
                  </p>
                  <div className="max-h-28 overflow-y-auto space-y-1 text-xs">
                    {auditLogs.map((log) => (
                      <div key={log.id} className="bg-slate-50 p-2 rounded">
                        <strong>{log.orderRef}</strong>: {log.newRate} (
                        {log.officer})
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5">
              <h2 className="font-bold text-lg mb-3">
                Grievances & Mismatch Alerts
              </h2>
              <div className="space-y-2 text-sm">
                {grievances.map((g) => (
                  <div
                    key={g.id}
                    className="flex flex-wrap justify-between items-center gap-2 p-3 border rounded-lg"
                  >
                    <div>
                      <span className="font-mono font-bold text-xs text-red-700 mr-2">
                        {g.id}
                      </span>
                      <span className="font-semibold">{g.category}</span> —{" "}
                      {g.vehicleNo}
                      <p className="text-xs text-slate-600">{g.description}</p>
                    </div>
                    <span className="text-xs bg-slate-100 px-2 py-1 rounded font-semibold">
                      {g.status}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {role === "verify" && (
          <div className="max-w-md mx-auto space-y-4">
            <input
              value={verifyRegId}
              onChange={(e) => setVerifyRegId(e.target.value.toUpperCase())}
              placeholder="Enter Reg ID (e.g. SMG-AUTO-101)"
              className="w-full border rounded-lg px-3 py-2 text-sm bg-white"
            />
            <div className="bg-white rounded-2xl shadow-md border border-slate-200 overflow-hidden">
              <div
                className={`p-4 text-center text-white font-bold flex items-center justify-center gap-2 ${
                  verifyDriver.status === "active"
                    ? "bg-emerald-600"
                    : verifyDriver.status === "suspended"
                    ? "bg-red-600"
                    : "bg-amber-600"
                }`}
              >
                {verifyDriver.status === "active" ? (
                  <CheckCircle2 className="w-5 h-5" />
                ) : (
                  <XCircle className="w-5 h-5" />
                )}
                {verifyDriver.status === "active"
                  ? "VERIFIED / ACTIVE DRIVER"
                  : verifyDriver.status.toUpperCase()}
              </div>
              <div className="p-6 text-center space-y-3">
                <img
                  src={verifyDriver.photo_url}
                  alt={verifyDriver.full_name}
                  className="w-24 h-24 rounded-full mx-auto border-4 border-slate-100"
                />
                <div>
                  <h2 className="text-xl font-bold">
                    {verifyDriver.full_name}
                  </h2>
                  <p className="font-mono text-sm text-slate-600">
                    {verifyDriver.vehicle_no} •{" "}
                    {verifyDriver.reg_id || "PENDING"}
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Permit Valid Until: {verifyDriver.permit_expiry}
                  </p>
                </div>
                {verifyDriver.show_phone_public && (
                  <a
                    href={`tel:${verifyDriver.phone}`}
                    className="inline-flex items-center justify-center gap-2 w-full bg-blue-600 text-white py-2.5 rounded-xl font-semibold text-sm"
                  >
                    <Phone className="w-4 h-4" /> Call Driver (Lost Item /
                    Contact)
                  </a>
                )}
                <form
                  onSubmit={submitMismatchReport}
                  className="border-t pt-4 mt-4 text-left space-y-2"
                >
                  <p className="text-xs font-bold text-red-700 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5" /> Different Driver?
                    Report Mismatch
                  </p>
                  <select
                    value={mismatchReason}
                    onChange={(e) => setMismatchReason(e.target.value)}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  >
                    <option>Driver doesn't match photo</option>
                    <option>Vehicle number mismatch</option>
                    <option>Unauthorized / Expired</option>
                  </select>
                  <input
                    placeholder="Optional note..."
                    value={mismatchNote}
                    onChange={(e) => setMismatchNote(e.target.value)}
                    className="w-full border rounded-lg px-2.5 py-1.5 text-xs"
                  />
                  <button className="w-full bg-red-600 text-white py-2 rounded-lg text-xs font-bold">
                    Submit Mismatch Alert to Police
                  </button>
                </form>
              </div>
            </div>
          </div>
        )}
      </main>

      {selectedReceipt && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-sm w-full p-6 space-y-3">
            <div className="flex justify-between items-center">
              <h3 className="font-bold flex items-center gap-1.5">
                <Receipt className="w-4 h-4" /> Digital Trip Receipt
              </h3>
              <button
                onClick={() => setSelectedReceipt(null)}
                className="text-xs text-slate-500"
              >
                Close
              </button>
            </div>
            <p className="font-mono text-xs text-slate-600">
              {selectedReceipt.id}
            </p>
            <div className="text-sm space-y-1 border-y py-3">
              <p>
                <strong>From:</strong> {selectedReceipt.pickup}
              </p>
              <p>
                <strong>To:</strong> {selectedReceipt.drop}
              </p>
              <p>
                <strong>Vehicle:</strong> {selectedReceipt.driver.vehicle_no}
              </p>
              <p>
                <strong>Locked Fare:</strong> ₹
                {selectedReceipt.fareSnapshot.totalFare} (
                {selectedReceipt.fareSnapshot.orderRef})
              </p>
            </div>
            <button
              onClick={() => window.print()}
              className="w-full bg-slate-900 text-white py-2 rounded-lg text-sm font-semibold"
            >
              Print Receipt
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
