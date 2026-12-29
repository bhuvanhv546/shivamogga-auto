import { useEffect, useState } from "react";
import L from "leaflet";
import {
  MapContainer,
  TileLayer,
  Marker,
  Popup,
  Polyline,
  Circle,
  CircleMarker,
  Tooltip,
  useMap,
  useMapEvents,
} from "react-leaflet";
import { Link } from "react-router-dom";
import { API_URL, socket } from "../api";
import ReceiptModal from "./ReceiptModal";

function MapClickHandler({ onMapClick }) {
  useMapEvents({
    click(e) {
      onMapClick(e.latlng.lat, e.latlng.lng);
    },
  });
  return null;
}

function FitRouteBounds({ coords }) {
  const map = useMap();
  useEffect(() => {
    if (coords && coords.length > 1) {
      map.fitBounds(coords, { padding: [40, 40] });
    }
  }, [coords, map]);
  return null;
}

function getDistanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

export default function PassengerDashboard({ user }) {
  const [stands, setStands] = useState([]);
  const [allStands, setAllStands] = useState([]);
  const [nearbyStands, setNearbyStands] = useState([]);

  const [drivers, setDrivers] = useState([]);
  const [search, setSearch] = useState("");
  const [pickup, setPickup] = useState({ name: "KSRTC Bus Stand", lat: 13.9309, lng: 75.5698 });
  const [drop, setDrop] = useState({ name: "Kuvempu University", lat: 13.7327, lng: 75.6327 });
  const [pickupQuery, setPickupQuery] = useState("KSRTC Bus Stand");
  const [dropQuery, setDropQuery] = useState("Kuvempu University");
  const [pickupSuggestions, setPickupSuggestions] = useState([]);
  const [dropSuggestions, setDropSuggestions] = useState([]);

  const [mapStep, setMapStep] = useState("pickup");
  const [showRoutePopup, setShowRoutePopup] = useState(false);

  const [waitingMins, setWaitingMins] = useState(0);
  const [luggageKg, setLuggageKg] = useState(0);
  const [passengerCount, setPassengerCount] = useState(1);
  const [routeCoords, setRouteCoords] = useState([]);
  const [distanceKm, setDistanceKm] = useState(2.5);
  const [fare, setFare] = useState(null);
  const [trip, setTrip] = useState(null);
  const [showReceipt, setShowReceipt] = useState(false);
  const [driverPos, setDriverPos] = useState(null);
  const [speedKmh, setSpeedKmh] = useState(0);
  const [trafficLevel, setTrafficLevel] = useState("MODERATE");
  const [complaint, setComplaint] = useState({
    category: "Overcharging / Asked Extra Money",
    description: "",
  });
  const [complaintMsg, setComplaintMsg] = useState("");

  useEffect(() => {
    fetch(`${API_URL}/api/stands`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data)) setAllStands(data);
      })
      .catch(() => setAllStands([]));
  }, []);

  useEffect(() => {
    fetch(`${API_URL}/api/stands?q=${encodeURIComponent(search)}`)
      .then((r) => r.json())
      .then((data) => setStands(Array.isArray(data) ? data : []))
      .catch(() => setStands([]));
  }, [search]);

  useEffect(() => {
    if (!allStands.length) return;
    const within5km = allStands
      .map((s) => ({
        ...s,
        distanceKm: getDistanceKm(pickup.lat, pickup.lng, Number(s.lat), Number(s.lng)),
      }))
      .filter((s) => s.distanceKm <= 5)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    setNearbyStands(within5km);
  }, [allStands, pickup.lat, pickup.lng]);

  useEffect(() => {
    fetch(`${API_URL}/api/drivers/available`)
      .then((r) => r.json())
      .then((data) => setDrivers(Array.isArray(data) ? data : []))
      .catch(() => setDrivers([]));
  }, []);

  const searchPlaces = async (query, setter) => {
    const cleanQuery = (query || "").trim().toLowerCase();
    if (cleanQuery.length < 1) return setter([]);

    const localMatches = allStands
      .filter(
        (s) =>
          s.name.toLowerCase().includes(cleanQuery) ||
          (s.area && s.area.toLowerCase().includes(cleanQuery))
      )
      .map((s) => ({
        name: s.name,
        fullName: `${s.area} (Prepaid Auto Stand)`,
        lat: Number(s.lat),
        lng: Number(s.lng),
      }));

    setter(localMatches);

    if (cleanQuery.length < 2) return;
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=in&q=${encodeURIComponent(
          `${cleanQuery}, Shivamogga, Karnataka`
        )}`
      );
      const data = await res.json();
      const osmMatches = data.map((p) => ({
        name: p.display_name.split(",").slice(0, 2).join(", "),
        fullName: p.display_name,
        lat: parseFloat(p.lat),
        lng: parseFloat(p.lon),
      }));

      const seen = new Set(localMatches.map((m) => m.name.toLowerCase()));
      const combined = [...localMatches];
      for (const item of osmMatches) {
        if (!seen.has(item.name.toLowerCase())) {
          seen.add(item.name.toLowerCase());
          combined.push(item);
        }
      }
      setter(combined);
    } catch {
      setter(localMatches);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      if (pickupQuery.trim().toLowerCase() !== pickup.name.trim().toLowerCase()) {
        searchPlaces(pickupQuery, setPickupSuggestions);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [pickupQuery, pickup.name, allStands]);

  useEffect(() => {
    const t = setTimeout(() => {
      if (dropQuery.trim().toLowerCase() !== drop.name.trim().toLowerCase()) {
        searchPlaces(dropQuery, setDropSuggestions);
      }
    }, 250);
    return () => clearTimeout(t);
  }, [dropQuery, drop.name, allStands]);

  useEffect(() => {
    const fetchRoute = async () => {
      try {
        const res = await fetch(
          `https://router.project-osrm.org/route/v1/driving/${pickup.lng},${pickup.lat};${drop.lng},${drop.lat}?overview=full&geometries=geojson`
        );
        const data = await res.json();
        if (data.routes?.[0]) {
          setDistanceKm((data.routes[0].distance / 1000).toFixed(2));
          setRouteCoords(data.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]));
        }
      } catch {
        setRouteCoords([
          [pickup.lat, pickup.lng],
          [drop.lat, drop.lng],
        ]);
      }
    };
    fetchRoute();
  }, [pickup, drop]);

  const recalcFare = () => {
    fetch(`${API_URL}/api/fare/calculate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ distanceKm, waitingMins, luggageKg, passengerCount }),
    })
      .then((r) => r.json())
      .then(setFare)
      .catch(() => setFare(null));
  };

  useEffect(() => {
    recalcFare();
  }, [distanceKm, waitingMins, luggageKg, passengerCount]);

  // Listen for live official fare changes made by Traffic Police
  useEffect(() => {
    const handleFareUpdate = () => recalcFare();
    socket.on("fare:updated", handleFareUpdate);
    return () => socket.off("fare:updated", handleFareUpdate);
  }, [distanceKm, waitingMins, luggageKg, passengerCount]);

  // Live driver tracking, traffic updates & booking status updates
  useEffect(() => {
    if (!trip?.trip_ref) return;
    socket.emit("join:trip", trip.trip_ref);
    socket.on("driver:moved", (pos) => {
      setDriverPos([pos.lat, pos.lng]);
      if (pos.speedKmh != null) setSpeedKmh(pos.speedKmh);
      if (pos.trafficLevel) setTrafficLevel(pos.trafficLevel);
    });
    socket.on("trip:updated", (updatedTrip) => {
      setTrip((prev) => ({ ...prev, ...updatedTrip }));
    });
    return () => {
      socket.off("driver:moved");
      socket.off("trip:updated");
    };
  }, [trip?.trip_ref]);

  // Two-way live GPS: Passenger shares live position with assigned driver
  useEffect(() => {
    if (!trip?.trip_ref || (trip.status !== "ACCEPTED" && trip.status !== "ONGOING")) return;
    if (!navigator.geolocation) return;

    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        socket.emit("passenger:location", {
          tripRef: trip.trip_ref,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 3000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [trip?.trip_ref, trip?.status]);

  const reverseGeocode = async (lat, lng) => {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}`
      );
      const data = await res.json();
      if (data?.display_name) {
        return data.display_name.split(",").slice(0, 2).join(", ");
      }
    } catch {
      // Fallback
    }
    return `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
  };

  const handleMapClick = async (lat, lng) => {
    const label = await reverseGeocode(lat, lng);
    if (mapStep === "pickup" || mapStep === null) {
      setPickup({ name: label, lat, lng });
      setPickupQuery(label);
      setPickupSuggestions([]);
      setMapStep("drop");
      setShowRoutePopup(false);
    } else {
      setDrop({ name: label, lat, lng });
      setDropQuery(label);
      setDropSuggestions([]);
      setMapStep(null);
      setShowRoutePopup(true);
    }
  };

  const useCurrentLocation = () => {
    if (!navigator.geolocation) return alert("Geolocation not supported in this browser.");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const { latitude, longitude } = pos.coords;
        const loc = {
          name: `My GPS (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`,
          lat: latitude,
          lng: longitude,
        };
        setPickup(loc);
        setPickupQuery(loc.name);
        setPickupSuggestions([]);
        setMapStep("drop");
      },
      () => alert("Please allow location access to use your current GPS position."),
      { enableHighAccuracy: true }
    );
  };

  const bookAuto = async () => {
    const res = await fetch(`${API_URL}/api/trips`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        passengerId: user.id,
        passengerName: user.name,
        passengerPhone: user.phone,
        pickupName: pickup.name,
        pickupLat: pickup.lat,
        pickupLng: pickup.lng,
        dropName: drop.name,
        dropLat: drop.lat,
        dropLng: drop.lng,
        distanceKm,
        waitingMins,
        luggageKg,
        passengerCount,
      }),
    });
    const data = await res.json();
    if (!res.ok) return alert(data.error || "Could not create booking.");
    setTrip(data.trip);
    setShowReceipt(true);
  };

  const cancelBooking = async () => {
    if (!trip?.id) return;
    const res = await fetch(`${API_URL}/api/trips/${trip.id}/cancel`, {
      method: "POST",
    });
    const data = await res.json();
    if (res.ok) setTrip(data.trip);
  };

  const triggerSOS = () => {
    socket.emit("sos:alert", {
      tripRef: trip?.trip_ref || "NO-ACTIVE-TRIP",
      passengerName: user.name,
      passengerPhone: user.phone,
      vehicleNo: trip?.auto_number || "N/A",
      lat: driverPos ? driverPos[0] : pickup.lat,
      lng: driverPos ? driverPos[1] : pickup.lng,
    });
    alert("Emergency SOS alert sent to Traffic Police!");
  };

  const submitComplaint = async (e) => {
    e.preventDefault();
    const res = await fetch(`${API_URL}/api/complaints`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        driverId: trip?.driver_id,
        tripId: trip?.id,
        passengerName: user.name,
        passengerPhone: user.phone,
        category: complaint.category,
        description: complaint.description,
        source: "APP",
      }),
    });
    const data = await res.json();
    setComplaintMsg(`Complaint logged: ${data.complaint.complaint_ref}`);
    setComplaint({ category: "Overcharging / Asked Extra Money", description: "" });
  };

  const paxCount = Math.max(1, Number(fare?.passengerCount || passengerCount) || 1);
  const perPersonAmount =
    fare?.perPersonFare != null
      ? Number(fare.perPersonFare)
      : Number(((Number(fare?.totalFare) || 0) / paxCount).toFixed(2));

  const isHeadingToPickup = trip?.status === "ACCEPTED";
  const isHeadingToDrop = trip?.status === "ONGOING";
  const targetLat = isHeadingToPickup ? Number(trip?.pickup_lat) : Number(trip?.drop_lat);
  const targetLng = isHeadingToPickup ? Number(trip?.pickup_lng) : Number(trip?.drop_lng);

  const liveDistanceRemainingKm =
    driverPos && (isHeadingToPickup || isHeadingToDrop)
      ? getDistanceKm(driverPos[0], driverPos[1], targetLat, targetLng)
      : null;

  const trafficMultiplier =
    trafficLevel === "HEAVY" ? 1.6 : trafficLevel === "MODERATE" ? 1.25 : 1.0;

  const effectiveSpeedKmh = speedKmh > 5 ? speedKmh : 22;
  const liveEtaMins =
    liveDistanceRemainingKm != null
      ? Math.max(1, Math.ceil((liveDistanceRemainingKm / effectiveSpeedKmh) * 60 * trafficMultiplier))
      : null;

  return (
    <div className="container">
      {/* FULL-WIDTH BIG UBER-STYLE MAP */}
      <div className="card" style={{ position: "relative", padding: 14 }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
            marginBottom: 8,
          }}
        >
          <h3 style={{ margin: 0, color: "#fbbf24" }}>Live Interactive Map & Tracking</h3>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <span className="badge ACTIVE">Speed: {speedKmh} km/h</span>
            <span className="badge PENDING">Traffic: {trafficLevel}</span>
            {liveEtaMins != null && (
              <span className="badge ACTIVE" style={{ background: "#f59e0b", color: "#0f172a" }}>
                ETA: ~{liveEtaMins} min
              </span>
            )}
            <button
              type="button"
              className="secondary"
              style={{ padding: "4px 10px", fontSize: 12 }}
              onClick={() => {
                setMapStep("pickup");
                setShowRoutePopup(false);
              }}
            >
              Reset Pins
            </button>
          </div>
        </div>

        <p style={{ fontSize: 12, color: "#fbbf24", margin: "0 0 8px" }}>
          {mapStep === "pickup" && "Step 1: Click anywhere on the map to set your Start (Pickup) point."}
          {mapStep === "drop" && "Step 2: Now click anywhere on the map to set your Destination point."}
          {mapStep === null && "Route plotted! Blue circles highlight prepaid auto stands within 5 km."}
        </p>

        <div
          className="map-box"
          style={{
            height: 520,
            width: "100%",
            position: "relative",
            borderRadius: 12,
            overflow: "hidden",
            border: "1px solid #334155",
          }}
        >
          <MapContainer center={[pickup.lat, pickup.lng]} zoom={13} style={{ height: "100%", width: "100%" }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            <MapClickHandler onMapClick={handleMapClick} />
            <FitRouteBounds coords={routeCoords} />

            <Circle
              center={[pickup.lat, pickup.lng]}
              radius={5000}
              pathOptions={{
                color: "#38bdf8",
                weight: 2,
                dashArray: "6 6",
                fillColor: "#38bdf8",
                fillOpacity: 0.08,
              }}
            />

            {nearbyStands.map((s) => (
              <CircleMarker
                key={`nearby-${s.id}`}
                center={[Number(s.lat), Number(s.lng)]}
                radius={10}
                pathOptions={{
                  color: "#f59e0b",
                  weight: 3,
                  fillColor: "#38bdf8",
                  fillOpacity: 0.85,
                }}
              >
                <Tooltip direction="top" offset={[0, -8]} permanent>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>
                    {s.name} ({s.distanceKm.toFixed(1)} km)
                  </span>
                </Tooltip>
                <Popup>
                  <strong>{s.name}</strong>
                  <br />
                  {s.area} · {s.distanceKm.toFixed(2)} km away
                  <br />
                  <button
                    type="button"
                    style={{ marginTop: 6, padding: "4px 8px", fontSize: 11 }}
                    onClick={() => {
                      setPickup({ name: s.name, lat: Number(s.lat), lng: Number(s.lng) });
                      setPickupQuery(s.name);
                      setPickupSuggestions([]);
                      setMapStep("drop");
                    }}
                  >
                    Set as Pickup
                  </button>
                </Popup>
              </CircleMarker>
            ))}

            <Marker position={[pickup.lat, pickup.lng]}>
              <Popup>
                <strong>Start (Pickup):</strong> {pickup.name}
              </Popup>
            </Marker>
            <Marker position={[drop.lat, drop.lng]}>
              <Popup>
                <strong>Destination:</strong> {drop.name}
                <br />
                Distance: <strong>{distanceKm} km</strong>
                <br />
                Each Person: <strong>₹{perPersonAmount}</strong>
                <br />
                Total ({paxCount} pax): <strong>₹{fare?.totalFare ?? 0}</strong>
              </Popup>
            </Marker>
            {drivers.map((d) => (
              <Marker key={d.id} position={[d.current_lat || 13.9299, d.current_lng || 75.5681]}>
                <Popup>
                  <strong>{d.name}</strong>
                  <br />
                  {d.auto_number}
                  <br />
                  {d.phone}
                  <br />
                  {d.is_available ? "Available" : "Offline"}
                </Popup>
              </Marker>
            ))}
            {driverPos && (
              <Marker position={driverPos}>
                <Popup>
                  Assigned Auto (Live) — {speedKmh} km/h · Traffic: {trafficLevel}
                  {liveEtaMins != null && (
                    <>
                      <br />
                      ETA: ~{liveEtaMins} min
                    </>
                  )}
                </Popup>
              </Marker>
            )}
            {routeCoords.length > 0 && (
              <Polyline positions={routeCoords} color="#f59e0b" weight={5} />
            )}
          </MapContainer>

          {/* Floating Uber-Style Live ETA Overlay */}
          {(isHeadingToPickup || isHeadingToDrop) && (
            <div
              style={{
                position: "absolute",
                top: 12,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 1000,
                background: "rgba(15, 23, 42, 0.94)",
                border: "1px solid #38bdf8",
                borderRadius: 12,
                padding: "8px 16px",
                color: "#f8fafc",
                fontSize: 13,
                boxShadow: "0 6px 20px rgba(0,0,0,0.45)",
                textAlign: "center",
              }}
            >
              <strong style={{ color: "#38bdf8" }}>
                {isHeadingToPickup ? "Auto Arriving at Pickup" : "On the Way to Destination"}
              </strong>
              {liveDistanceRemainingKm != null ? (
                <div style={{ marginTop: 2 }}>
                  <strong>{liveDistanceRemainingKm.toFixed(2)} km</strong> left ·{" "}
                  <strong>{effectiveSpeedKmh} km/h</strong> ·{" "}
                  <strong style={{ color: "#fbbf24" }}>ETA ~{liveEtaMins} min</strong>
                </div>
              ) : (
                <div style={{ marginTop: 2, color: "#94a3b8" }}>Waiting for driver GPS...</div>
              )}
            </div>
          )}

          {showRoutePopup && fare && (
            <div
              style={{
                position: "absolute",
                bottom: 12,
                left: 12,
                right: 12,
                zIndex: 1000,
                background: "rgba(15, 23, 42, 0.95)",
                border: "1px solid #f59e0b",
                borderRadius: 10,
                padding: "10px 14px",
                boxShadow: "0 6px 24px rgba(0,0,0,0.5)",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div>
                  <div style={{ fontSize: 12, color: "#94a3b8" }}>
                    {pickup.name} → {drop.name}
                  </div>
                  <div style={{ fontSize: 15, marginTop: 2 }}>
                    <strong>{fare.distanceKm} km</strong> ·{" "}
                    <span style={{ color: "#38bdf8" }}>₹{perPersonAmount}/person</span> ·{" "}
                    <strong style={{ color: "#fbbf24" }}>Total ₹{fare.totalFare}</strong>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" style={{ padding: "6px 10px", fontSize: 12 }} onClick={bookAuto}>
                    Book Now
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: "6px 10px", fontSize: 12 }}
                    onClick={() => setShowRoutePopup(false)}
                  >
                    Hide
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* BOOKING & FARE CALCULATOR CARD */}
      <div className="card">
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 8,
          }}
        >
          <h3 style={{ marginTop: 0, marginBottom: 8 }}>Book Prepaid Auto & Fare Calculator</h3>
          <span className="badge ACTIVE" style={{ background: "#0369a1", color: "#e0f2fe" }}>
            {nearbyStands.length} Stands within 5 km
          </span>
        </div>

        <label>Quick-Pick Nearby Prepaid Auto Stands</label>
        <input
          placeholder="Filter stands (e.g., KSRTC, McGann, Railway)..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
          {stands.map((s) => (
            <button
              key={s.id}
              type="button"
              className="secondary"
              style={{ fontSize: 12, padding: "6px 10px" }}
              onClick={() => {
                setPickup({ name: s.name, lat: Number(s.lat), lng: Number(s.lng) });
                setPickupQuery(s.name);
                setPickupSuggestions([]);
                setMapStep("drop");
              }}
            >
              {s.name}
            </button>
          ))}
        </div>

        <div className="grid-2">
          <div>
            <label>Pickup Point</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder="Search stand or area..."
                value={pickupQuery}
                onChange={(e) => setPickupQuery(e.target.value)}
                style={{ flex: 1, marginBottom: 6 }}
              />
              <button type="button" className="secondary" onClick={useCurrentLocation} style={{ height: 40, marginTop: 6 }}>
                GPS
              </button>
              <button
                type="button"
                className={mapStep === "pickup" ? "success" : "secondary"}
                onClick={() => {
                  setMapStep("pickup");
                  setShowRoutePopup(false);
                }}
                style={{ height: 40, marginTop: 6 }}
              >
                Pin Start
              </button>
            </div>
            {pickupSuggestions.length > 0 && (
              <div
                style={{
                  background: "#0f172a",
                  border: "1px solid #f59e0b",
                  borderRadius: 8,
                  marginBottom: 10,
                  maxHeight: 160,
                  overflowY: "auto",
                }}
              >
                {pickupSuggestions.map((s, i) => (
                  <div
                    key={i}
                    onClick={() => {
                      setPickup(s);
                      setPickupQuery(s.name);
                      setPickupSuggestions([]);
                      setMapStep("drop");
                    }}
                    style={{
                      padding: "8px 12px",
                      cursor: "pointer",
                      borderBottom: "1px solid #334155",
                      fontSize: 13,
                    }}
                  >
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: 11, color: "#94a3b8" }}>{s.fullName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label>Destination Point</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder="Search destination..."
                value={dropQuery}
                onChange={(e) => setDropQuery(e.target.value)}
                style={{ flex: 1, marginBottom: 6 }}
              />
              <button
                type="button"
                className={mapStep === "drop" ? "success" : "secondary"}
                onClick={() => {
                  setMapStep("drop");
                  setShowRoutePopup(false);
                }}
                style={{ height: 40, marginTop: 6 }}
              >
                Pin End
              </button>
            </div>
            {dropSuggestions.length > 0 && (
              <div
                style={{
                  background: "#0f172a",
                  border: "1px solid #f59e0b",
                  borderRadius: 8,
                  marginBottom: 10,
                  maxHeight: 160,
                  overflowY: "auto",
                }}
              >
                {dropSuggestions.map((s, i) => (
                  <div
                    key={i}
                    onClick={() => {
                      setDrop(s);
                      setDropQuery(s.name);
                      setDropSuggestions([]);
                      setShowRoutePopup(true);
                    }}
                    style={{
                      padding: "8px 12px",
                      cursor: "pointer",
                      borderBottom: "1px solid #334155",
                      fontSize: 13,
                    }}
                  >
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: 11, color: "#94a3b8" }}>{s.fullName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 8 }}>
          <div>
            <label>Waiting (mins)</label>
            <input type="number" min="0" value={waitingMins} onChange={(e) => setWaitingMins(e.target.value)} />
          </div>
          <div>
            <label>Luggage (kg)</label>
            <input type="number" min="0" value={luggageKg} onChange={(e) => setLuggageKg(e.target.value)} />
          </div>
        </div>
        <label>Number of Passengers (each pays the official per-person fare)</label>
        <input type="number" min="1" max="6" value={passengerCount} onChange={(e) => setPassengerCount(e.target.value)} />

        {fare && (
          <div style={{ background: "#1e293b", padding: 12, borderRadius: 8, marginBottom: 12, border: "1px solid #334155" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span>
                <strong>Distance:</strong> {fare.distanceKm} km
              </span>
              <span>
                <strong style={{ color: "#fbbf24" }}>
                  Locked Fare ({paxCount} {paxCount === 1 ? "person" : "persons"}): ₹{fare.totalFare}
                </strong>
              </span>
            </div>

            <div style={{ fontSize: 12, color: "#cbd5e1", marginTop: 6 }}>
              Official Police Rate — Base ({fare.baseDistanceKm || 1.7} km): ₹{fare.baseFare} · Extra km (₹{fare.perKmRate || 12}/km): ₹{fare.extraKmFare} · Waiting: ₹{fare.waitingFare} · Luggage: ₹{fare.luggageFare}
            </div>

            <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid #334155" }}>
              <div style={{ fontSize: 12, color: "#94a3b8", marginBottom: 4 }}>
                <strong>Fare Split Breakdown (₹{perPersonAmount} each):</strong>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {Array.from({ length: paxCount }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: "#0f172a",
                      border: "1px solid #38bdf8",
                      color: "#e2e8f0",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 13,
                    }}
                  >
                    Person {idx + 1}: <strong style={{ color: "#38bdf8" }}>₹{perPersonAmount}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 8 }}>
          <button style={{ flex: 1 }} onClick={bookAuto}>
            Book Prepaid Auto & Notify Drivers
          </button>
          <button className="danger" onClick={triggerSOS}>
            SOS
          </button>
        </div>
      </div>

      {trip && (
        <div className="card" style={{ border: "1px solid #f59e0b" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <h3 style={{ marginTop: 0, color: "#fbbf24" }}>
                Booking Details — {trip.trip_ref}{" "}
                <span
                  className={`badge ${
                    trip.status === "CANCELLED"
                      ? "REJECTED"
                      : trip.status === "ACCEPTED" || trip.status === "ONGOING" || trip.status === "COMPLETED"
                      ? "ACTIVE"
                      : "PENDING"
                  }`}
                  style={{ marginLeft: 8 }}
                >
                  {trip.status}
                </span>
              </h3>
              <p style={{ margin: "4px 0" }}>
                <strong>Driver Name:</strong> {trip.driver_name || "Waiting for driver to accept..."}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Contact:</strong> {trip.driver_phone || "Pending"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Auto Number:</strong> {trip.auto_number || "Pending"} | <strong>Reg No:</strong> {trip.vehicle_reg_no || "-"}
              </p>
              <p style={{ margin: "4px 0" }}>
                <strong>Total Fare (Locked):</strong> ₹{trip.total_fare}
              </p>

              {(isHeadingToPickup || isHeadingToDrop) && (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#0f172a", border: "1px solid #38bdf8", fontSize: 13, color: "#e2e8f0" }}>
                  <strong style={{ color: "#38bdf8" }}>
                    {isHeadingToPickup ? "Auto Arriving at Pickup" : "Trip in Progress — Heading to Destination"}
                  </strong>
                  <div style={{ marginTop: 4 }}>
                    {liveDistanceRemainingKm != null ? (
                      <>
                        Remaining: <strong>{liveDistanceRemainingKm.toFixed(2)} km</strong> · Speed:{" "}
                        <strong>{effectiveSpeedKmh} km/h</strong> · Traffic: <strong>{trafficLevel}</strong> ·{" "}
                        <strong style={{ color: "#fbbf24" }}>ETA: ~{liveEtaMins} min</strong>
                      </>
                    ) : (
                      <span>Waiting for driver&apos;s live GPS signal...</span>
                    )}
                  </div>
                </div>
              )}

              {trip.status === "COMPLETED" && (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "rgba(22, 163, 74, 0.2)", border: "1px solid #16a34a", fontSize: 13, color: "#4ade80", fontWeight: 700 }}>
                  Trip Completed — You have reached your destination!
                </div>
              )}
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <button onClick={() => setShowReceipt(true)}>View Receipt</button>
              {trip.status !== "CANCELLED" && trip.status !== "COMPLETED" && (
                <button type="button" className="danger" onClick={cancelBooking}>
                  Cancel Booking
                </button>
              )}
              {trip.qr_token && (
                <Link to={`/verify/${trip.qr_token}`}>
                  <button className="secondary" type="button">
                    Verify QR / Report
                  </button>
                </Link>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Verified Prepaid Auto Drivers ({drivers.length})</h3>
        {drivers.length === 0 ? (
          <p style={{ color: "#cbd5e1" }}>No approved drivers found yet.</p>
        ) : (
          <div className="grid-2">
            {drivers.map((d) => (
              <div
                key={d.id}
                style={{ display: "flex", gap: 12, alignItems: "center", background: "#1e293b", padding: 12, borderRadius: 10, border: "1px solid #334155" }}
              >
                <img
                  src={d.photo_url || `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(d.name)}`}
                  alt={d.name}
                  style={{ width: 64, height: 64, borderRadius: 10, objectFit: "cover", background: "#0f172a" }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <strong>{d.name}</strong>
                    <span className={`badge ${d.is_available ? "ACTIVE" : "PENDING"}`}>
                      {d.is_available ? "AVAILABLE" : "OFFLINE"}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: "#cbd5e1", marginTop: 4 }}>
                    Phone: <strong>{d.phone}</strong> · Auto: <strong>{d.auto_number}</strong>
                    <br />
                    Reg: {d.vehicle_reg_no} · DL: {d.dl_number}
                  </div>
                  {d.qr_token && (
                    <div style={{ marginTop: 8 }}>
                      <Link to={`/verify/${d.qr_token}`}>
                        <button type="button" className="secondary" style={{ padding: "6px 10px", fontSize: 12 }}>
                          View QR Details / Report
                        </button>
                      </Link>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Report Overcharging / Complaint</h3>
        <form onSubmit={submitComplaint} className="grid-2">
          <div>
            <label>Complaint Reason</label>
            <select value={complaint.category} onChange={(e) => setComplaint({ ...complaint, category: e.target.value })}>
              <option>Overcharging / Asked Extra Money</option>
              <option>Refusal of Service</option>
              <option>Rude Behavior</option>
              <option>Unsafe Driving</option>
            </select>
          </div>
          <div>
            <label>Description</label>
            <input required placeholder="Describe what happened..." value={complaint.description} onChange={(e) => setComplaint({ ...complaint, description: e.target.value })} />
          </div>
          <button type="submit" className="danger">Submit Complaint to Traffic Police</button>
          {complaintMsg && <p style={{ color: "#4ade80", fontWeight: 600 }}>{complaintMsg}</p>}
        </form>
      </div>

      {showReceipt && <ReceiptModal trip={trip} onClose={() => setShowReceipt(false)} />}
    </div>
  );
}
