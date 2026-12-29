import React, { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline } from "react-leaflet";
import L from "leaflet";
import { LogOut, MapPin, ShieldCheck, Siren } from "lucide-react";
import { PREPAID_STANDS, DEFAULT_FARE_CONFIG, SHIVAMOGGA_CENTER } from "./data/seedData";
import { fetchRouteDistance, calculateOfficialFare, detectTariffSlot } from "./utils/fareCalculator";

const standIcon = L.divIcon({
  className: "",
  html: `<div style="width:14px;height:14px;border-radius:9999px;background:#2563eb;border:2px solid white;box-shadow:0 2px 6px rgba(0,0,0,0.4)"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

const movingAutoIcon = L.divIcon({
  className: "",
  html: `<div style="width:26px;height:26px;border-radius:9999px;background:#f59e0b;border:3px solid #0f172a;display:flex;align-items:center;justify-content:center;font-size:13px">🛺</div>`,
  iconSize: [26, 26],
  iconAnchor: [13, 13],
});

export default function PassengerDashboard({ session, onLogout }) {
  const [pickup, setPickup] = useState(PREPAID_STANDS[0]);
  const [drop, setDrop] = useState(PREPAID_STANDS[4]);
  const [luggage, setLuggage] = useState(0);
  const [slotOverride, setSlotOverride] = useState("AUTO");
  const [routeInfo, setRouteInfo] = useState({
    distanceKm: 1.4,
    polyline: [
      [PREPAID_STANDS[0].lat, PREPAID_STANDS[0].lng],
      [PREPAID_STANDS[4].lat, PREPAID_STANDS[4].lng],
    ],
    source: "OSRM Road Network",
  });
  const [activeTrip, setActiveTrip] = useState(null);
  const [livePos, setLivePos] = useState(null);

  useEffect(() => {
    fetchRouteDistance(pickup, drop).then(setRouteInfo);
  }, [pickup, drop]);

  useEffect(() => {
    if (!activeTrip || routeInfo.polyline.length < 2) return;
    let i = 0;
    setLivePos(routeInfo.polyline[0]);
    const timer = setInterval(() => {
      i += 1;
      if (i >= routeInfo.polyline.length) {
        clearInterval(timer);
        return;
      }
      setLivePos(routeInfo.polyline[i]);
    }, 300);
    return () => clearInterval(timer);
  }, [activeTrip, routeInfo.polyline]);

  const activeSlot = useMemo(
    () => detectTariffSlot(DEFAULT_FARE_CONFIG, new Date(), slotOverride),
    [slotOverride]
  );

  const fare = useMemo(
    () =>
      calculateOfficialFare({
        distanceKm: routeInfo.distanceKm,
        luggageCount: luggage,
        config: DEFAULT_FARE_CONFIG,
        slot: activeSlot,
      }),
    [routeInfo.distanceKm, luggage, activeSlot]
  );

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
          <span className="font-bold">Passenger Dashboard — {session.name}</span>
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
            <h2 className="font-bold text-lg">1-Tap Fair-Price Booking</h2>

            <div>
              <label className="text-xs font-semibold text-slate-600">Pickup</label>
              <select
                className="w-full mt-1 border rounded-lg px-3 py-2"
                value={pickup.id}
                onChange={(e) => setPickup(PREPAID_STANDS.find((s) => s.id === e.target.value))}
              >
                {PREPAID_STANDS.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="text-xs font-semibold text-slate-600">Destination</label>
              <select
                className="w-full mt-1 border rounded-lg px-3 py-2"
                value={drop.id}
                onChange={(e) => setDrop(PREPAID_STANDS.find((s) => s.id === e.target.value))}
              >
                {PREPAID_STANDS.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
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
                <span className="font-semibold">{fare.distanceKm} km</span>
              </div>
              <div className="flex justify-between">
                <span>Base Fare</span>
                <span>₹{fare.baseFare}</span>
              </div>
              <div className="flex justify-between">
                <span>Extra Distance</span>
                <span>₹{fare.extraDistanceFare}</span>
              </div>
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
                  onClick={() => window.alert(`SOS sent for ${activeTrip.id}`)}
                  className="flex items-center gap-1 bg-red-600 text-white px-2.5 py-1 rounded-lg text-xs font-bold"
                >
                  <Siren className="w-3.5 h-3.5" /> SOS
                </button>
              </div>
              <p className="text-sm font-bold">{activeTrip.driverName} • {activeTrip.vehicleNo}</p>
              <p className="text-xs text-slate-600">{activeTrip.pickup} → {activeTrip.drop}</p>
            </div>
          )}
        </div>

        <div className="lg:col-span-7 bg-white rounded-xl border overflow-hidden h-[460px]">
          <div className="px-4 py-2 border-b text-sm font-bold flex items-center gap-1.5">
            <MapPin className="w-4 h-4 text-blue-600" /> Live Shivamogga Map
          </div>
          <MapContainer center={SHIVAMOGGA_CENTER} zoom={14} className="h-full w-full">
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {PREPAID_STANDS.map((s) => (
              <Marker key={s.id} position={[s.lat, s.lng]} icon={standIcon}>
                <Popup>{s.name}</Popup>
              </Marker>
            ))}
            <Polyline positions={routeInfo.polyline} color="#2563eb" weight={4} />
            {livePos && <Marker position={livePos} icon={movingAutoIcon} />}
          </MapContainer>
        </div>
      </main>
    </div>
  );
}
