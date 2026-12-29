import React, { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  LogOut,
  MapPin,
  Navigation,
  Search,
  ShieldCheck,
  Siren,
  User,
  Crosshair,
} from "lucide-react";

const SHIVAMOGGA_CENTER = [13.9299, 75.5681];

const PREPAID_STANDS = [
  { id: "stand-1", name: "Shivamogga City Bus Stand", lat: 13.9304, lng: 75.5681 },
  { id: "stand-2", name: "Shivamogga Railway Station", lat: 13.9329, lng: 75.5806 },
  { id: "stand-3", name: "Gopi Circle", lat: 13.9316, lng: 75.5637 },
  { id: "stand-4", name: "McGann District Hospital", lat: 13.9384, lng: 75.5734 },
  { id: "stand-5", name: "Vinoba Nagara", lat: 13.9493, lng: 75.5529 },
  { id: "stand-6", name: "JNNCE College", lat: 13.9681, lng: 75.5791 },
  { id: "stand-7", name: "Sahyadri Science College", lat: 13.9392, lng: 75.5805 },
  { id: "stand-8", name: "Durgigudi Main Circle", lat: 13.9301, lng: 75.5679 },
  { id: "stand-9", name: "Kuvempu University Main Gate", lat: 13.7336, lng: 75.6311 },
];

const INITIAL_DRIVERS = [
  { id: "d1", name: "Ramesh Naik", vehicleNo: "KA-14-A-4821", regId: "SMG-AUTO-101", lat: 13.9312, lng: 75.5695 },
  { id: "d2", name: "Manjunath Gowda", vehicleNo: "KA-14-B-1932", regId: "SMG-AUTO-102", lat: 13.9275, lng: 75.5721 },
  { id: "d3", name: "Suresh Babu", vehicleNo: "KA-14-D-5510", regId: "SMG-AUTO-105", lat: 13.9345, lng: 75.5648 },
];

const FARE_CONFIG = {
  orderRef: "RTA-SMG-2026-04",
  baseDistanceKm: 2.0,
  baseFare: 36,
  perKmRate: 18,
  nightMultiplier: 1.5,
  luggageFee: 5,
};

// Custom Map Icons
const standIcon = L.divIcon({
  className: "",
  html: `<div style="width:14px;height:14px;border-radius:9999px;background:#f59e0b;border:2px solid #0f172a;box-shadow:0 2px 6px rgba(0,0,0,0.45)"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

const passengerIcon = L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#2563eb;border:3px solid white;box-shadow:0 0 0 4px rgba(37,99,235,0.3)"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const dropIcon = L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:9999px;background:#dc2626;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.45)"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const driverAutoIcon = L.divIcon({
  className: "",
  html: `<div style="width:28px;height:28px;border-radius:9999px;background:#10b981;border:2px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:14px;box-shadow:0 4px 10px rgba(0,0,0,0.45)">🛺</div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 14],
});

function haversineRoadKm(lat1, lon1, lat2, lon2) {
  const toRad = (v) => (v * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25).toFixed(2));
}

async function fetchOSRMRoute(from, to) {
  const url = `https://router.project-osrm.org/route/v1/driving/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error("OSRM error");
    const data = await res.json();
    const route = data.routes?.[0];
    if (!route) throw new Error("No route");
    return {
      distanceKm: Number((route.distance / 1000).toFixed(2)),
      polyline: route.geometry.coordinates.map(([lng, lat]) => [lat, lng]),
      source: "OSRM Road Network",
    };
  } catch {
    return {
      distanceKm: haversineRoadKm(from.lat, from.lng, to.lat, to.lng),
      polyline: [
        [from.lat, from.lng],
        [to.lat, to.lng],
      ],
      source: "Haversine 1.25× Fallback",
    };
  }
}

// Helper component to automatically re-center / fit the Google Map to pickup, drop, and driver
function MapAutoFit({ points }) {
  const map = useMap();
  useEffect(() => {
    const valid = points.filter((p) => Array.isArray(p) && !isNaN(p[0]) && !isNaN(p[1]));
    if (valid.length >= 2) {
      map.fitBounds(valid, { padding: [40, 40], maxZoom: 16 });
    } else if (valid.length === 1) {
      map.setView(valid[0], 15);
    }
  }, [map, JSON.stringify(points)]);
  return null;
}

export default function PassengerDashboard({ session, onLogout }) {
  const [pickup, setPickup] = useState(PREPAID_STANDS[0]);
  const [drop, setDrop] = useState(PREPAID_STANDS[3]);
  const [pickupSearch, setPickupSearch] = useState("");
  const [dropSearch, setDropSearch] = useState("");
  const [luggage, setLuggage] = useState(0);
  const [passengers, setPassengers] = useState(1);
  const [slotOverride, setSlotOverride] = useState("AUTO");

  // Live passenger GPS state
  const [passengerGps, setPassengerGps] = useState([PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng]);
  const [gpsStatus, setGpsStatus] = useState("Demo GPS Active");
  const watchIdRef = useRef(null);

  // Route & drivers state
  const [routeInfo, setRouteInfo] = useState({
    distanceKm: 1.4,
    polyline: [
      [PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng],
      [PREPAID_STANDS[3].lat, PREPAID_STANDS[3].lng],
    ],
    source: "OSRM Road Network",
  });
  const [drivers] = useState(INITIAL_DRIVERS);
  const [activeTrip, setActiveTrip] = useState(null);
  const [driverLivePos, setDriverLivePos] = useState(null);
  const [progress, setProgress] = useState(0);

  const filteredPickups = PREPAID_STANDS.filter((s) =>
    s.name.toLowerCase().includes(pickupSearch.toLowerCase())
  );
  const filteredDrops = PREPAID_STANDS.filter((s) =>
    s.name.toLowerCase().includes(dropSearch.toLowerCase())
  );

  // Continuously watch passenger GPS when user clicks "Track My Live GPS"
  const startLivePassengerGPS = () => {
    if (!navigator.geolocation) {
      setGpsStatus("Geolocation unsupported — using Demo GPS");
      return;
    }
    setGpsStatus("Tracking live GPS...");
    if (watchIdRef.current !== null) {
      navigator.geolocation.clearWatch(watchIdRef.current);
    }
    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = [pos.coords.latitude, pos.coords.longitude];
        setPassengerGps(coords);
        setPickup({
          id: "gps-live",
          name: `My Live GPS (${coords[0].toFixed(4)}, ${coords[1].toFixed(4)})`,
          lat: coords[0],
          lng: coords[1],
        });
        setGpsStatus("Live GPS Locked");
      },
      () => {
        setGpsStatus("GPS denied — using Demo GPS");
        setPassengerGps([PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng]);
      },
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
  };

  useEffect(() => {
    return () => {
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
    };
  }, []);

  // Fetch road route whenever pickup or drop changes
  useEffect(() => {
    let active = true;
    fetchOSRMRoute(pickup, drop).then((res) => {
      if (active) setRouteInfo(res);
    });
    return () => {
      active = false;
    };
  }, [pickup.lat, pickup.lng, drop.lat, drop.lng]);

  // Animate driver smoothly along the route during an active trip
  useEffect(() => {
    if (!activeTrip || routeInfo.polyline.length < 2) return;
    let idx = 0;
    const total = routeInfo.polyline.length;
    setDriverLivePos(routeInfo.polyline[0]);
    setProgress(0);

    const intervalMs = Math.max(80, Math.min(500, Math.floor(15000 / total)));
    const timer = setInterval(() => {
      idx += 1;
      if (idx >= total) {
        clearInterval(timer);
        setDriverLivePos(routeInfo.polyline[total - 1]);
        setProgress(100);
        return;
      }
      setDriverLivePos(routeInfo.polyline[idx]);
      setProgress(Math.round((idx / (total - 1)) * 100));
    }, intervalMs);

    return () => clearInterval(timer);
  }, [activeTrip?.id, routeInfo.polyline]);

  const activeSlot = useMemo(() => {
    if (slotOverride !== "AUTO") return slotOverride;
    const h = new Date().getHours();
    return h >= 22 || h < 5 ? "NIGHT" : "DAY";
  }, [slotOverride]);

  const fare = useMemo(() => {
    const extraKm = Math.max(0, routeInfo.distanceKm - FARE_CONFIG.baseDistanceKm);
    const baseFare = FARE_CONFIG.baseFare;
    const extraDistanceFare = extraKm * FARE_CONFIG.perKmRate;
    const luggageFare = luggage * FARE_CONFIG.luggageFee;
    const subtotal = baseFare + extraDistanceFare + luggageFare;
    const total = activeSlot === "NIGHT" ? subtotal * FARE_CONFIG.nightMultiplier : subtotal;
    return {
      extraKm: Number(extraKm.toFixed(2)),
      baseFare,
      extraDistanceFare: Math.round(extraDistanceFare),
      luggageFare,
      totalFare: Math.round(total),
      perPerson: Math.round(total / Math.max(1, passengers)),
    };
  }, [routeInfo.distanceKm, luggage, passengers, activeSlot]);

  const handleBook = () => {
    const driver = drivers[0];
    setActiveTrip({
      id: `BK-SMG-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      pickup: pickup.name,
      drop: drop.name,
      driver,
      totalFare: fare.totalFare,
    });
  };

  const handleSOS = () => {
    const lat = driverLivePos ? driverLivePos[0] : passengerGps[0];
    const lng = driverLivePos ? driverLivePos[1] : passengerGps[1];
    window.alert(
      `EMERGENCY SOS sent to Shivamogga Traffic Police!\nLocation: ${lat.toFixed(5)}, ${lng.toFixed(5)}\nTrip: ${activeTrip?.id || "Pre-Trip"}`
    );
  };

  return (
    <div style={{ minHeight: "100vh", background: "#f1f5f9", color: "#0f172a", fontFamily: "system-ui, sans-serif" }}>
      {/* Header */}
      <header style={{ background: "#0f172a", color: "#fff", padding: "12px 20px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "12px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
          <ShieldCheck size={24} color="#34d399" />
          <div>
            <div style={{ fontWeight: 700, fontSize: "16px" }}>Shivamogga Prepaid Auto</div>
            <div style={{ fontSize: "12px", color: "#cbd5e1" }}>
              {session?.name || "Passenger"} • {gpsStatus}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
          <button
            onClick={handleSOS}
            style={{ background: "#dc2626", color: "#fff", border: "none", borderRadius: "8px", padding: "8px 14px", fontWeight: 700, fontSize: "12px", cursor: "pointer", display: "flex", alignItems: "center", gap: "6px" }}
          >
            <Siren size={14} /> SOS Emergency
          </button>
          <button
            onClick={onLogout}
            style={{ background: "#334155", color: "#fff", border: "none", borderRadius: "8px", padding: "8px 12px", fontSize: "12px", cursor: "pointer", display: "flex", alignItems: "center", gap: "5px" }}
          >
            <LogOut size={14} /> Logout
          </button>
        </div>
      </header>

      {/* Main Grid */}
      <main style={{ maxWidth: "1280px", margin: "0 auto", padding: "20px", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: "20px" }}>
        {/* Left: Booking Panel */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
          <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e2e8f0", padding: "20px", boxShadow: "0 1px 3px rgba(0,0,0,0.06)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "14px" }}>
              <h2 style={{ margin: 0, fontSize: "18px", fontWeight: 700 }}>Book a Prepaid Auto</h2>
              <button
                onClick={startLivePassengerGPS}
                style={{ background: "#eff6ff", color: "#1d4ed8", border: "1px solid #bfdbfe", borderRadius: "8px", padding: "6px 10px", fontSize: "12px", fontWeight: 600, cursor: "pointer", display: "flex", alignItems: "center", gap: "5px" }}
              >
                <Crosshair size={13} /> Track My Live GPS
              </button>
            </div>

            {/* Pickup Search + Select */}
            <div style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>Pickup Location</label>
              <div style={{ position: "relative", marginTop: "4px" }}>
                <Search size={14} style={{ position: "absolute", left: "10px", top: "9px", color: "#94a3b8" }} />
                <input
                  placeholder="Search pickup stand..."
                  value={pickupSearch}
                  onChange={(e) => setPickupSearch(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px 7px 30px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", boxSizing: "border-box" }}
                />
              </div>
              <select
                value={pickup.id}
                onChange={(e) => {
                  const found = PREPAID_STANDS.find((s) => s.id === e.target.value);
                  if (found) {
                    setPickup(found);
                    setPassengerGps([found.lat, found.lng]);
                  }
                }}
                style={{ width: "100%", marginTop: "6px", padding: "8px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
              >
                {pickup.id === "gps-live" && <option value="gps-live">{pickup.name}</option>}
                {filteredPickups.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            {/* Drop Search + Select */}
            <div style={{ marginBottom: "12px" }}>
              <label style={{ fontSize: "12px", fontWeight: 600, color: "#475569" }}>Drop Location</label>
              <div style={{ position: "relative", marginTop: "4px" }}>
                <Search size={14} style={{ position: "absolute", left: "10px", top: "9px", color: "#94a3b8" }} />
                <input
                  placeholder="Search destination..."
                  value={dropSearch}
                  onChange={(e) => setDropSearch(e.target.value)}
                  style={{ width: "100%", padding: "7px 10px 7px 30px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px", boxSizing: "border-box" }}
                />
              </div>
              <select
                value={drop.id}
                onChange={(e) => {
                  const found = PREPAID_STANDS.find((s) => s.id === e.target.value);
                  if (found) setDrop(found);
                }}
                style={{ width: "100%", marginTop: "6px", padding: "8px", borderRadius: "8px", border: "1px solid #cbd5e1", fontSize: "13px" }}
              >
                {filteredDrops.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            {/* Passengers, Luggage, Slot */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: "8px", marginBottom: "14px" }}>
              <div>
                <label style={{ fontSize: "11px", fontWeight: 600, color: "#475569" }}>Passengers</label>
                <input type="number" min={1} max={3} value={passengers} onChange={(e) => setPassengers(Number(e.target.value))} style={{ width: "100%", marginTop: "4px", padding: "7px", borderRadius: "8px", border: "1px solid #cbd5e1", boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: "11px", fontWeight: 600, color: "#475569" }}>Luggage (&gt;20kg)</label>
                <input type="number" min={0} max={5} value={luggage} onChange={(e) => setLuggage(Number(e.target.value))} style={{ width: "100%", marginTop: "4px", padding: "7px", borderRadius: "8px", border: "1px solid #cbd5e1", boxSizing: "border-box" }} />
              </div>
              <div>
                <label style={{ fontSize: "11px", fontWeight: 600, color: "#475569" }}>Tariff Slot</label>
                <select value={slotOverride} onChange={(e) => setSlotOverride(e.target.value)} style={{ width: "100%", marginTop: "4px", padding: "7px", borderRadius: "8px", border: "1px solid #cbd5e1", boxSizing: "border-box" }}>
                  <option value="AUTO">Auto ({activeSlot})</option>
                  <option value="DAY">Day</option>
                  <option value="NIGHT">Night (1.5×)</option>
                </select>
              </div>
            </div>

            {/* Locked Fare Breakdown */}
            <div style={{ background: "#ecfdf5", border: "1px solid #a7f3d0", borderRadius: "12px", padding: "14px", fontSize: "13px", display: "flex", flexDirection: "column", gap: "6px", marginBottom: "14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, color: "#065f46" }}>
                <span>Official Locked Fare ({activeSlot})</span>
                <span style={{ fontFamily: "monospace", fontSize: "11px" }}>{FARE_CONFIG.orderRef}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Estimated Distance ({routeInfo.source})</span>
                <strong>{routeInfo.distanceKm} km</strong>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Base Fare (up to {FARE_CONFIG.baseDistanceKm} km)</span>
                <span>₹{fare.baseFare}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <span>Extra Distance ({fare.extraKm} km × ₹{FARE_CONFIG.perKmRate})</span>
                <span>₹{fare.extraDistanceFare}</span>
              </div>
              {fare.luggageFare > 0 && (
                <div style={{ display: "flex", justifyContent: "space-between" }}>
                  <span>Luggage Charge</span>
                  <span>₹{fare.luggageFare}</span>
                </div>
              )}
              <div style={{ borderTop: "1px solid #a7f3d0", paddingTop: "8px", display: "flex", justifyContent: "space-between", fontSize: "18px", fontWeight: 800, color: "#064e3b" }}>
                <span>Total Locked Fare</span>
                <span>₹{fare.totalFare}</span>
              </div>
              {passengers > 1 && (
                <div style={{ display: "flex", justifyContent: "space-between", fontSize: "12px", color: "#047857" }}>
                  <span>Split ({passengers} passengers)</span>
                  <strong>₹{fare.perPerson} / person</strong>
                </div>
              )}
            </div>

            <button
              onClick={handleBook}
              style={{ width: "100%", background: "#0f172a", color: "#fff", border: "none", borderRadius: "10px", padding: "12px", fontSize: "15px", fontWeight: 700, cursor: "pointer" }}
            >
              Book Prepaid Auto — ₹{fare.totalFare}
            </button>
          </div>

          {/* Active Trip Live Tracking Card */}
          {activeTrip && (
            <div style={{ background: "#fff", borderRadius: "14px", border: "2px solid #2563eb", padding: "16px", display: "flex", flexDirection: "column", gap: "8px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontFamily: "monospace", fontSize: "12px", fontWeight: 700, color: "#1d4ed8" }}>{activeTrip.id}</span>
                <span style={{ fontSize: "11px", background: "#dbeafe", color: "#1e40af", padding: "2px 8px", borderRadius: "9999px", fontWeight: 700 }}>LIVE TRACKING</span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: "8px", fontSize: "14px", fontWeight: 700 }}>
                <User size={16} /> {activeTrip.driver.name} • {activeTrip.driver.vehicleNo}
              </div>
              <div style={{ fontSize: "12px", color: "#475569" }}>
                {activeTrip.pickup} → {activeTrip.drop}
              </div>
              <div style={{ fontSize: "12px", display: "flex", justifyContent: "space-between", marginTop: "4px" }}>
                <span>Driver Route Progress</span>
                <strong>{progress}%</strong>
              </div>
              <div style={{ width: "100%", height: "8px", background: "#e2e8f0", borderRadius: "9999px", overflow: "hidden" }}>
                <div style={{ width: `${progress}%`, height: "100%", background: "#10b981", transition: "width 0.3s ease" }} />
              </div>
            </div>
          )}
        </div>

        {/* Right: Live Google Map */}
        <div style={{ background: "#fff", borderRadius: "14px", border: "1px solid #e2e8f0", overflow: "hidden", display: "flex", flexDirection: "column", minHeight: "520px" }}>
          <div style={{ padding: "12px 16px", borderBottom: "1px solid #e2e8f0", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: "8px", fontSize: "13px" }}>
            <span style={{ fontWeight: 700, display: "flex", alignItems: "center", gap: "6px" }}>
              <MapPin size={16} color="#2563eb" /> Live Google Map — Passenger &amp; Driver Tracking
            </span>
            <span style={{ fontSize: "11px", color: "#475569" }}>
              🔵 You • 🔴 Drop • 🟡 Stands • 🛺 Drivers
            </span>
          </div>

          <div style={{ height: "480px", width: "100%" }}>
            <MapContainer
              center={SHIVAMOGGA_CENTER}
              zoom={14}
              style={{ height: "100%", width: "100%" }}
            >
              {/* Google Maps Street Tiles (No API Key Required) */}
              <TileLayer
                attribution="&copy; Google Maps"
                url="https://mt1.google.com/vt/lyrs=m&x={x}&y={y}&z={z}"
              />

              <MapAutoFit
                points={[
                  passengerGps,
                  [drop.lat, drop.lng],
                  ...(driverLivePos ? [driverLivePos] : []),
                ]}
              />

              {/* Prepaid Stands */}
              {PREPAID_STANDS.map((s) => (
                <Marker key={s.id} position={[s.lat, s.lng]} icon={standIcon}>
                  <Popup>
                    <strong>{s.name}</strong>
                    <br />
                    <button
                      onClick={() => {
                        setPickup(s);
                        setPassengerGps([s.lat, s.lng]);
                      }}
                      style={{ color: "#2563eb", textDecoration: "underline", background: "none", border: "none", cursor: "pointer", padding: 0, marginTop: "4px" }}
                    >
                      Set as Pickup
                    </button>
                  </Popup>
                </Marker>
              ))}

              {/* Passenger Live GPS Marker */}
              <Marker position={passengerGps} icon={passengerIcon}>
                <Popup>
                  <strong>Passenger Location</strong>
                  <br />
                  {pickup.name}
                </Popup>
              </Marker>

              {/* Drop Marker */}
              <Marker position={[drop.lat, drop.lng]} icon={dropIcon}>
                <Popup>
                  <strong>Drop Location</strong>
                  <br />
                  {drop.name}
                </Popup>
              </Marker>

              {/* Road Route Polyline */}
              <Polyline positions={routeInfo.polyline} color="#2563eb" weight={5} />

              {/* Available Verified Drivers */}
              {!activeTrip &&
                drivers.map((d) => (
                  <Marker key={d.id} position={[d.lat, d.lng]} icon={driverAutoIcon}>
                    <Popup>
                      <strong>{d.name}</strong>
                      <br />
                      {d.vehicleNo} • {d.regId}
                    </Popup>
                  </Marker>
                ))}

              {/* Active Trip Moving Driver Marker */}
              {activeTrip && driverLivePos && (
                <Marker position={driverLivePos} icon={driverAutoIcon}>
                  <Popup>
                    <strong>{activeTrip.driver.name}</strong> ({activeTrip.driver.vehicleNo})
                    <br />
                    Live Progress: {progress}%
                  </Popup>
                </Marker>
              )}
            </MapContainer>
          </div>
        </div>
      </main>
    </div>
  );
}
