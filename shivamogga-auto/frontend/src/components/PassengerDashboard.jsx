import React, { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { LogOut, MapPin, ShieldCheck, Siren, Search } from "lucide-react";

const SHIVAMOGGA_CENTER = [13.9299, 75.5681];

const PREPAID_STANDS = [
  { id: "stand-1", name: "Shivamogga City Bus Stand", lat: 13.9301, lng: 75.5679 },
  { id: "stand-2", name: "Shivamogga Railway Station", lat: 13.9325, lng: 75.5734 },
  { id: "stand-3", name: "Gopi Circle", lat: 13.9316, lng: 75.5637 },
  { id: "stand-4", name: "McGann District Hospital", lat: 13.9384, lng: 75.5734 },
  { id: "stand-5", name: "Vinoba Nagara", lat: 13.9493, lng: 75.5529 },
  { id: "stand-6", name: "JNNCE College", lat: 13.9681, lng: 75.5791 },
  { id: "stand-7", name: "Sahyadri Science College", lat: 13.9392, lng: 75.5805 },
  { id: "stand-8", name: "Kuvempu University Main Gate", lat: 13.7336, lng: 75.6311 },
];

const FARE_CONFIG = {
  orderRef: "RTA-SMG-2026-04",
  baseDistanceKm: 2.0,
  baseFare: 36,
  perKmRate: 18,
  nightStart: "22:00",
  nightEnd: "05:00",
  nightMultiplier: 1.5,
  luggageFee: 5,
};

const standIcon = L.divIcon({
  className: "",
  html: `<div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4)"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

const pickupIcon = L.divIcon({
  className: "",
  html: `<div style="width:16px;height:16px;border-radius:9999px;background:#0f172a;border:3px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4)"></div>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

const movingAutoIcon = L.divIcon({
  className: "",
  html: `<div style="width:26px;height:26px;border-radius:9999px;background:#f59e0b;border:3px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:13px;box-shadow:0 4px 10px rgba(0,0,0,0.45)">🛺</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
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
    if (!res.ok) throw new Error("OSRM failed");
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

export default function PassengerDashboard({ session, onLogout }) {
  const [pickup, setPickup] = useState(PREPAID_STANDS[0]);
  const [drop, setDrop] = useState(PREPAID_STANDS[3]);
  const [pickupSearch, setPickupSearch] = useState("");
  const [dropSearch, setDropSearch] = useState("");
  const [luggage, setLuggage] = useState(0);
  const [slotOverride, setSlotOverride] = useState("AUTO");
  const [routeInfo, setRouteInfo] = useState({
    distanceKm: 1.4,
    polyline: [
      [PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng],
      [PREPAID_STANDS[3].lat, PREPAID_STANDS[3].lng],
    ],
    source: "OSRM Road Network",
  });
  const [activeTrip, setActiveTrip] = useState(null);
  const [livePos, setLivePos] = useState(null);
  const [progress, setProgress] = useState(0);

  const filteredPickups = PREPAID_STANDS.filter((s) =>
    s.name.toLowerCase().includes(pickupSearch.toLowerCase())
  );
  const filteredDrops = PREPAID_STANDS.filter((s) =>
    s.name.toLowerCase().includes(dropSearch.toLowerCase())
  );

  useEffect(() => {
    let active = true;
    fetchOSRMRoute(pickup, drop).then((res) => {
      if (active) setRouteInfo(res);
    });
    return () => {
      active = false;
    };
  }, [pickup, drop]);

  useEffect(() => {
    if (!activeTrip || routeInfo.polyline.length < 2) return;
    let i = 0;
    const total = routeInfo.polyline.length;
    setLivePos(routeInfo.polyline[0]);
    setProgress(0);

    const intervalMs = Math.max(80, Math.min(500, Math.floor(14000 / total)));
    const timer = setInterval(() => {
      i += 1;
      if (i >= total) {
        clearInterval(timer);
        setLivePos(routeInfo.polyline[total - 1]);
        setProgress(100);
        return;
      }
      setLivePos(routeInfo.polyline[i]);
      setProgress(Math.round((i / (total - 1)) * 100));
    }, intervalMs);

    return () => clearInterval(timer);
  }, [activeTrip, routeInfo.polyline]);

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
    };
  }, [routeInfo.distanceKm, luggage, activeSlot]);

  const handleUseMyGPS = () => {
    if (!navigator.geolocation) {
      setPickup(PREPAID_STANDS[0]);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        setPickup({
          id: "gps-live",
          name: "My Live GPS Location",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        }),
      () => setPickup(PREPAID_STANDS[0])
    );
  };

  const handleBook = () => {
    setActiveTrip({
      id: `BK-SMG-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      pickup: pickup.name,
      drop: drop.name,
      vehicleNo: "KA-14-A-4821",
      driverName: "Ramesh Naik",
      totalFare: fare.totalFare,
    });
  };

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-6 h-6 text-emerald-400" />
          <span className="font-bold">
            Passenger Dashboard — {session?.name || "Passenger"}
          </span>
        </div>
        <button
          onClick={onLogout}
          className="flex items-center gap-1 text-xs bg-slate-800 hover:bg-red-600 px-3 py-1.5 rounded-lg"
        >
          <LogOut className="w-3.5 h-3.5" /> Logout
        </button>
      </header>

      <main className="max-w-7xl mx-auto p-4 grid lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-xl border p-5 space-y-3 text-sm">
            <div className="flex items-center justify-between">
              <h2 className="font-bold text-lg">1-Tap Fair-Price Booking</h2>
              <button
                onClick={handleUseMyGPS}
                className="text-xs bg-emerald-50 text-emerald-700 px-2.5 py-1 rounded-md font-semibold hover:bg-emerald-100"
              >
                Use My GPS
              </button>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">Pickup Location</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  placeholder="Search pickup stand..."
                  value={pickupSearch}
                  onChange={(e) => setPickupSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <select
                className="w-full border rounded-lg px-3 py-2"
                value={pickup.id}
                onChange={(e) => {
                  const found = PREPAID_STANDS.find((s) => s.id === e.target.value);
                  if (found) setPickup(found);
                }}
              >
                {pickup.id === "gps-live" && (
                  <option value="gps-live">{pickup.name}</option>
                )}
                {filteredPickups.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-600">Destination</label>
              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  placeholder="Search destination..."
                  value={dropSearch}
                  onChange={(e) => setDropSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 border rounded-lg text-xs"
                />
              </div>
              <select
                className="w-full border rounded-lg px-3 py-2"
                value={drop.id}
                onChange={(e) => {
                  const found = PREPAID_STANDS.find((s) => s.id === e.target.value);
                  if (found) setDrop(found);
                }}
              >
                {filteredDrops.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-slate-600">Luggage (&gt;20kg)</label>
                <input
                  type="number"
                  min={0}
                  max={5}
                  value={luggage}
                  onChange={(e) => setLuggage(Number(e.target.value))}
                  className="w-full mt-1 border rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-slate-600">Tariff Slot</label>
                <select
                  value={slotOverride}
                  onChange={(e) => setSlotOverride(e.target.value)}
                  className="w-full mt-1 border rounded-lg px-3 py-2"
                >
                  <option value="AUTO">Auto ({activeSlot})</option>
                  <option value="DAY">Day</option>
                  <option value="NIGHT">Night (1.5×)</option>
                </select>
              </div>
            </div>

            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 space-y-1">
              <div className="flex justify-between">
                <span>Distance ({routeInfo.source})</span>
                <span className="font-semibold">{routeInfo.distanceKm} km</span>
              </div>
              <div className="flex justify-between">
                <span>Base Fare (first 2.0 km)</span>
                <span>₹{fare.baseFare}</span>
              </div>
              <div className="flex justify-between">
                <span>Extra ({fare.extraKm} km × ₹18)</span>
                <span>₹{fare.extraDistanceFare}</span>
              </div>
              {fare.luggageFare > 0 && (
                <div className="flex justify-between">
                  <span>Luggage</span>
                  <span>₹{fare.luggageFare}</span>
                </div>
              )}
              <div className="border-t border-emerald-200 pt-2 flex justify-between font-extrabold text-lg text-emerald-900">
                <span>Total Locked Fare</span>
                <span>₹{fare.totalFare}</span>
              </div>
            </div>

            <button
              onClick={handleBook}
              className="w-full bg-slate-900 hover:bg-slate-800 text-white py-3 rounded-xl font-semibold"
            >
              Book Auto — ₹{fare.totalFare}
            </button>
          </div>

          {activeTrip && (
            <div className="bg-white rounded-xl border-2 border-blue-500 p-4 space-y-2">
              <div className="flex justify-between items-center">
                <span className="font-mono text-xs font-bold text-blue-700">{activeTrip.id}</span>
                <button
                  onClick={() => window.alert(`EMERGENCY SOS sent for ${activeTrip.id}`)}
                  className="flex items-center gap-1 bg-red-600 text-white px-2.5 py-1 rounded-lg text-xs font-bold animate-pulse"
                >
                  <Siren className="w-3.5 h-3.5" /> SOS
                </button>
              </div>
              <p className="text-sm font-bold">
                {activeTrip.driverName} • {activeTrip.vehicleNo}
              </p>
              <p className="text-xs text-slate-600">
                {activeTrip.pickup} → {activeTrip.drop}
              </p>
              <div className="space-y-1 pt-1">
                <div className="flex justify-between text-xs text-slate-600">
                  <span>Live Trip Progress</span>
                  <span className="font-bold">{progress}%</span>
                </div>
                <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                  <div
                    className="bg-emerald-500 h-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border overflow-hidden h-[520px] flex flex-col">
          <div className="px-4 py-2.5 border-b text-sm font-bold flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <MapPin className="w-4 h-4 text-blue-600" /> Live Shivamogga Map & Route
            </span>
            <span className="text-xs text-slate-500 font-normal">
              Blue: Stands • Yellow: Live Auto
            </span>
          </div>
          <div className="flex-1 w-full">
            <MapContainer
              center={SHIVAMOGGA_CENTER}
              zoom={14}
              style={{ height: "100%", width: "100%" }}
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
                      Set as Pickup
                    </button>
                  </Popup>
                </Marker>
              ))}
              <Marker position={[pickup.lat, pickup.lng]} icon={pickupIcon} />
              <Polyline positions={routeInfo.polyline} color="#2563eb" weight={4} />
              {livePos && <Marker position={livePos} icon={movingAutoIcon} />}
            </MapContainer>
          </div>
        </div>
      </main>
    </div>
  );
}
