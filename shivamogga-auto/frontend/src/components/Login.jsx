import { useEffect, useMemo, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { API_URL, socket } from "../api";

const SHIVAMOGGA_CENTER = [13.9299, 75.5681];

const FALLBACK_STANDS = [
  { id: 1, name: "Shivamogga Bus Stand", area: "Old Town", lat: 13.9304, lng: 75.5681 },
  { id: 2, name: "Shivamogga Railway Station", area: "Station Road", lat: 13.9329, lng: 75.5806 },
  { id: 3, name: "Gopi Circle", area: "Durgigudi", lat: 13.9316, lng: 75.5637 },
  { id: 4, name: "McGann Hospital", area: "Sagar Road", lat: 13.9384, lng: 75.5734 },
  { id: 5, name: "Vinoba Nagara", area: "Vinoba Nagara", lat: 13.9493, lng: 75.5529 },
  { id: 6, name: "JNNCE College", area: "Savalanga Road", lat: 13.9681, lng: 75.5791 },
];

function getDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return Number((R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)))).toFixed(2));
}

function AutoFitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    const valid = (points || []).filter(
      (p) => Array.isArray(p) && !isNaN(p[0]) && !isNaN(p[1])
    );
    if (valid.length >= 2) {
      map.fitBounds(valid, { padding: [40, 40], maxZoom: 16 });
    }
  }, [map, JSON.stringify(points)]);
  return null;
}

const standIcon = L.divIcon({
  className: "",
  html: `<div style="width:12px;height:12px;border-radius:9999px;background:#fbbf24;border:2px solid #000"></div>`,
  iconSize: [12, 12],
  iconAnchor: [6, 6],
});

const driverIcon = L.divIcon({
  className: "",
  html: `<div style="width:14px;height:14px;border-radius:9999px;background:#22c55e;border:2px solid #fff"></div>`,
  iconSize: [14, 14],
  iconAnchor: [7, 7],
});

export default function PassengerDashboard({ user, onLogout }) {
  const [stands, setStands] = useState(FALLBACK_STANDS);
  const [drivers, setDrivers] = useState([]);
  const [pickup, setPickup] = useState(FALLBACK_STANDS[0]);
  const [drop, setDrop] = useState(FALLBACK_STANDS[3]);
  const [passengerCount, setPassengerCount] = useState(1);
  const [waitingMins, setWaitingMins] = useState(0);
  const [luggageKg, setLuggageKg] = useState(0);
  const [passengerPos, setPassengerPos] = useState(null);
  const [activeTrip, setActiveTrip] = useState(null);
  const [driverLivePos, setDriverLivePos] = useState(null);
  const [booking, setBooking] = useState(false);

  // Load real stands and active drivers from backend
  useEffect(() => {
    fetch(`${API_URL}/api/stands`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data) && data.length > 0) {
          setStands(data);
          setPickup(data[0]);
          setDrop(data[Math.min(1, data.length - 1)]);
        }
      })
      .catch(() => {});

    fetch(`${API_URL}/api/police/drivers`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) {
          setDrivers(data.filter((d) => d.status === "ACTIVE"));
        }
      })
      .catch(() => {});
  }, []);

  // Listen to live driver locations via Socket.IO
  useEffect(() => {
    const handleDriverMoved = ({ driverId, lat, lng }) => {
      setDrivers((prev) =>
        prev.map((d) => (d.id === driverId ? { ...d, lat, lng } : d))
      );
      if (activeTrip && activeTrip.driver_id === driverId) {
        setDriverLivePos([lat, lng]);
      }
    };

    const handleTripAccepted = (trip) => {
      if (activeTrip && trip.id === activeTrip.id) {
        setActiveTrip((prev) => ({ ...prev, ...trip }));
      }
    };

    socket.on("driver:moved", handleDriverMoved);
    socket.on("trip:accepted", handleTripAccepted);
    return () => {
      socket.off("driver:moved", handleDriverMoved);
      socket.off("trip:accepted", handleTripAccepted);
    };
  }, [activeTrip]);

  // Share live passenger GPS during an active trip
  useEffect(() => {
    if (!activeTrip || !navigator.geolocation) return;
    socket.emit("join:trip", activeTrip.trip_ref);
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        setPassengerPos([latitude, longitude]);
        socket.emit("passenger:location", {
          tripRef: activeTrip.trip_ref,
          lat: latitude,
          lng: longitude,
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000 }
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [activeTrip?.trip_ref]);

  const distanceKm = useMemo(
    () =>
      pickup && drop
        ? Math.max(0.5, getDistanceKm(Number(pickup.lat), Number(pickup.lng), Number(drop.lat), Number(drop.lng)))
        : 0.5,
    [pickup, drop]
  );

  const fare = useMemo(() => {
    const baseFare = 36;
    const baseKm = 1.7;
    const extraKm = Math.max(0, distanceKm - baseKm);
    const extraFare = Math.round(extraKm * 18);
    const waitingFare = Math.max(0, waitingMins - 5) * 2;
    const luggageFare = luggageKg > 20 ? Math.ceil((luggageKg - 20) / 10) * 10 : 0;
    const total = baseFare + extraFare + waitingFare + luggageFare;
    return {
      baseFare,
      extraFare,
      waitingFare,
      luggageFare,
      total,
      perPerson: Math.round(total / Math.max(1, passengerCount)),
    };
  }, [distanceKm, waitingMins, luggageKg, passengerCount]);

  const bookTrip = async () => {
    setBooking(true);
    try {
      const res = await fetch(`${API_URL}/api/trips`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          passengerName: user?.name || "Passenger",
          passengerPhone: user?.phone || "",
          pickupName: pickup.name,
          pickupLat: Number(pickup.lat),
          pickupLng: Number(pickup.lng),
          dropName: drop.name,
          dropLat: Number(drop.lat),
          dropLng: Number(drop.lng),
          distanceKm,
          passengerCount,
          totalFare: fare.total,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        alert(data.error || "Could not book trip.");
        return;
      }
      const created = data.trip || data;
      setActiveTrip(created);
      if (created.trip_ref) socket.emit("join:trip", created.trip_ref);
    } catch {
      alert("Network error while booking ride.");
    } finally {
      setBooking(false);
    }
  };

  const triggerSOS = () => {
    const lat = passengerPos ? passengerPos[0] : Number(pickup.lat);
    const lng = passengerPos ? passengerPos[1] : Number(pickup.lng);
    socket.emit("sos:alert", {
      tripRef: activeTrip?.trip_ref || "PRE-TRIP",
      passengerName: user?.name || "Passenger",
      lat,
      lng,
    });
    alert(`SOS Emergency alert sent!\nLocation: ${lat.toFixed(4)}, ${lng.toFixed(4)}`);
  };

  const routePoints =
    pickup && drop
      ? [
          [Number(pickup.lat), Number(pickup.lng)],
          [Number(drop.lat), Number(drop.lng)],
        ]
      : [];

  return (
    <div className="container">
      <div className="card" style={{ border: "1.5px solid #f59e0b" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, color: "#fbbf24" }}>Shivamogga Prepaid Auto</h2>
            <p style={{ margin: "4px 0 0", fontSize: 13, color: "#d4d4d4" }}>
              {user?.name || "Passenger"} · PASSENGER
              {user?.registration_id ? ` · ${user.registration_id}` : ""}
            </p>
          </div>
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="danger" onClick={triggerSOS}>
              SOS Emergency
            </button>
            {onLogout && (
              <button type="button" className="secondary" onClick={onLogout}>
                Logout
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Map */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Live Map &amp; Prepaid Auto Stands</h3>
        <p style={{ fontSize: 12, color: "#a3a3a3", marginTop: 0 }}>
          Stands ({stands.length}) · Live Autos ({drivers.length}) · Pickup · Drop
        </p>
        <div className="map-box" style={{ height: 420, width: "100%", borderRadius: 10, overflow: "hidden" }}>
          <MapContainer center={SHIVAMOGGA_CENTER} zoom={14} style={{ height: "100%", width: "100%" }}>
            <TileLayer
              attribution="&copy; OpenStreetMap &copy; CARTO"
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />
            <AutoFitBounds points={routePoints} />
            {stands.map((s) => (
              <Marker key={s.id} position={[Number(s.lat), Number(s.lng)]} icon={standIcon}>
                <Popup>
                  <strong>{s.name}</strong>
                  <br />
                  <button
                    type="button"
                    style={{ marginTop: 6, fontSize: 11, padding: "3px 8px" }}
                    onClick={() => setPickup(s)}
                  >
                    Set as Pickup
                  </button>
                </Popup>
              </Marker>
            ))}
            {drivers
              .filter((d) => d.lat != null && d.lng != null)
              .map((d) => (
                <Marker key={d.id} position={[Number(d.lat), Number(d.lng)]} icon={driverIcon}>
                  <Popup>
                    <strong>{d.name}</strong>
                    <br />
                    {d.stand_name || "Live Auto"}
                  </Popup>
                </Marker>
              ))}
            {driverLivePos && (
              <Marker position={driverLivePos} icon={driverIcon}>
                <Popup><strong>Your Assigned Driver (Live)</strong></Popup>
              </Marker>
            )}
            {passengerPos && (
              <Marker position={passengerPos}>
                <Popup><strong>Your Live GPS</strong></Popup>
              </Marker>
            )}
            {routePoints.length === 2 && <Polyline positions={routePoints} color="#f59e0b" weight={4} />}
          </MapContainer>
        </div>
      </div>

      {/* Booking Form */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Book a Prepaid Auto</h3>

        <label style={{ fontSize: 13 }}>Pickup Stand</label>
        <select
          value={pickup?.id || ""}
          onChange={(e) => {
            const found = stands.find((s) => String(s.id) === e.target.value);
            if (found) setPickup(found);
          }}
        >
          {stands.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <label style={{ fontSize: 13 }}>Drop Location</label>
        <select
          value={drop?.id || ""}
          onChange={(e) => {
            const found = stands.find((s) => String(s.id) === e.target.value);
            if (found) setDrop(found);
          }}
        >
          {stands.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <div>
            <label style={{ fontSize: 12 }}>Passengers</label>
            <input
              type="number"
              min={1}
              max={3}
              value={passengerCount}
              onChange={(e) => setPassengerCount(Number(e.target.value))}
            />
          </div>
          <div>
            <label style={{ fontSize: 12 }}>Waiting (mins)</label>
            <input
              type="number"
              min={0}
              value={waitingMins}
              onChange={(e) => setWaitingMins(Number(e.target.value))}
            />
          </div>
          <div>
            <label style={{ fontSize: 12 }}>Luggage (kg)</label>
            <input
              type="number"
              min={0}
              value={luggageKg}
              onChange={(e) => setLuggageKg(Number(e.target.value))}
            />
          </div>
        </div>

        <div style={{ borderTop: "1px solid #2e2e2e", marginTop: 12, paddingTop: 12, fontSize: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span>Estimated Distance</span>
            <strong>{distanceKm} km</strong>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span>Base Fare (up to 1.7 km)</span>
            <span>₹{fare.baseFare}</span>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
            <span>Extra Distance Fare</span>
            <span>₹{fare.extraFare}</span>
          </div>
          {fare.waitingFare > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span>Waiting Charge</span>
              <span>₹{fare.waitingFare}</span>
            </div>
          )}
          {fare.luggageFare > 0 && (
            <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
              <span>Luggage Charge</span>
              <span>₹{fare.luggageFare}</span>
            </div>
          )}
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 17, fontWeight: 700, color: "#fbbf24", marginTop: 8 }}>
            <span>Total Fare</span>
            <span>₹{fare.total}</span>
          </div>
          {passengerCount > 1 && (
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#a3a3a3", marginTop: 4 }}>
              <span>Split ({passengerCount} pax)</span>
              <span>₹{fare.perPerson} / person</span>
            </div>
          )}
        </div>

        <button type="button" onClick={bookTrip} disabled={booking} style={{ width: "100%", marginTop: 14 }}>
          {booking ? "Booking..." : `Book Auto — ₹${fare.total}`}
        </button>

        {activeTrip && (
          <div style={{ marginTop: 14, padding: 12, background: "#141414", border: "1px solid #22c55e", borderRadius: 8 }}>
            <strong style={{ color: "#4ade80" }}>Booking Active: {activeTrip.trip_ref}</strong>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              Status: <span className="badge ACTIVE">{activeTrip.status}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
