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

const redStartIcon = L.divIcon({
  className: "",
  html: `<div style="width:18px;height:18px;border-radius:50%;background:#ef4444;border:3px solid #ffffff;box-shadow:0 0 10px rgba(239,68,68,0.95);"></div>`,
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

const redEndIcon = L.divIcon({
  className: "",
  html: `<div style="width:20px;height:20px;border-radius:4px;background:#dc2626;border:3px solid #ffffff;box-shadow:0 0 10px rgba(220,38,38,0.95);"></div>`,
  iconSize: [20, 20],
  iconAnchor: [10, 10],
});

function MapResizeFix() {
  const map = useMap();
  useEffect(() => {
    const t = setTimeout(() => {
      map.invalidateSize();
    }, 200);
    return () => clearTimeout(t);
  }, [map]);
  return null;
}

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

  useEffect(() => {
    const handleStandUpdated = (updatedDriver) => {
      setDrivers((prev) => {
        const exists = prev.find((d) => d.id === updatedDriver.id);
        if (exists) {
          return prev.map((d) => (d.id === updatedDriver.id ? { ...d, ...updatedDriver } : d));
        }
        return [...prev, updatedDriver];
      });
    };
    socket.on("driver:stand_updated", handleStandUpdated);
    return () => socket.off("driver:stand_updated", handleStandUpdated);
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

  useEffect(() => {
    const handleFareUpdate = () => recalcFare();
    socket.on("fare:updated", handleFareUpdate);
    return () => socket.off("fare:updated", handleFareUpdate);
  }, [distanceKm, waitingMins, luggageKg, passengerCount]);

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

  const handleMapClick = (lat, lng) => {
    const tempLabel = `Pinned (${lat.toFixed(4)}, ${lng.toFixed(4)})`;
    if (mapStep === "pickup" || mapStep === null) {
      setPickup({ name: tempLabel, lat, lng });
      setPickupQuery(tempLabel);
      setPickupSuggestions([]);
      setMapStep("drop");
      setShowRoutePopup(false);
      reverseGeocode(lat, lng).then((label) => {
        setPickup((prev) => (prev.lat === lat && prev.lng === lng ? { ...prev, name: label } : prev));
        setPickupQuery((prev) => (prev === tempLabel ? label : prev));
      });
    } else {
      setDrop({ name: tempLabel, lat, lng });
      setDropQuery(tempLabel);
      setDropSuggestions([]);
      setMapStep(null);
      setShowRoutePopup(true);
      reverseGeocode(lat, lng).then((label) => {
        setDrop((prev) => (prev.lat === lat && prev.lng === lng ? { ...prev, name: label } : prev));
        setDropQuery((prev) => (prev === tempLabel ? label : prev));
      });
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
      {/* PASSENGER HEADER WITH REGISTRATION ID */}
      <div
        className="card"
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 8,
          borderColor: "#f59e0b",
        }}
      >
        <div>
          <h2 style={{ margin: 0 }}>Passenger Dashboard — {user?.name}</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "#a3a3a3" }}>
            Phone: <strong>{user?.phone}</strong>
          </p>
        </div>
        <span className="badge PENDING" style={{ fontSize: 12, padding: "6px 12px" }}>
          Reg ID: {user?.registration_id || "Pending"}
        </span>
      </div>

      {/* FULL-WIDTH LIVE MAP */}
      <div className="card" style={{ position: "relative", padding: 16 }}>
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
          <h3 style={{ margin: 0 }}>Live Interactive Map & Tracking</h3>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <span className="badge ACTIVE">Speed: {speedKmh} km/h</span>
            <span className="badge PENDING">Traffic: {trafficLevel}</span>
            {liveEtaMins != null && (
              <span className="badge PENDING">ETA: ~{liveEtaMins} min</span>
            )}
            <button
              type="button"
              className="secondary"
              style={{ padding: "5px 10px", fontSize: 12 }}
              onClick={() => {
                setMapStep("pickup");
                setShowRoutePopup(false);
              }}
            >
              Reset Pins
            </button>
          </div>
        </div>

        <p style={{ fontSize: 12.5, color: "#a3a3a3", margin: "0 0 10px" }}>
          {mapStep === "pickup" && "Step 1: Click anywhere on the map to set your Start (Pickup) point (red circle)."}
          {mapStep === "drop" && "Step 2: Now click anywhere on the map to set your Destination point (red square)."}
          {mapStep === null && "Red path plotted between Start and Destination! Blue circles highlight stands within 5 km."}
        </p>

        <div className="map-box">
          <MapContainer center={[pickup.lat, pickup.lng]} zoom={13} style={{ height: "100%", width: "100%" }}>
            <MapResizeFix />
            <TileLayer
              attribution="&copy; OpenStreetMap &copy; CARTO"
              url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
            />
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
                radius={8}
                pathOptions={{
                  color: "#f59e0b",
                  weight: 2,
                  fillColor: "#38bdf8",
                  fillOpacity: 0.9,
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

            <Marker position={[pickup.lat, pickup.lng]} icon={redStartIcon}>
              <Popup>
                <strong style={{ color: "#ef4444" }}>Start (Pickup):</strong> {pickup.name}
              </Popup>
            </Marker>

            <Marker position={[drop.lat, drop.lng]} icon={redEndIcon}>
              <Popup>
                <strong style={{ color: "#ef4444" }}>Destination:</strong> {drop.name}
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
                <Tooltip direction="top" offset={[0, -28]} permanent>
                  <span style={{ fontSize: 11, fontWeight: 700 }}>
                    {d.name}{d.stand_name ? ` · ${d.stand_name}` : ""}
                  </span>
                </Tooltip>
                <Popup>
                  <strong>{d.name}</strong>
                  <br />
                  {d.stand_name && (
                    <>
                      Stand: <strong>{d.stand_name}</strong>
                      <br />
                    </>
                  )}
                  {d.auto_number} · {d.phone}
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
              <Polyline
                positions={routeCoords}
                pathOptions={{ color: "#ef4444", weight: 6, opacity: 1 }}
              />
            )}
          </MapContainer>

          {(isHeadingToPickup || isHeadingToDrop) && (
            <div
              style={{
                position: "absolute",
                top: 12,
                left: "50%",
                transform: "translateX(-50%)",
                zIndex: 1000,
                background: "#0a0a0a",
                border: "2px solid #ef4444",
                borderRadius: 10,
                padding: "8px 16px",
                color: "#ffffff",
                fontSize: 13,
                textAlign: "center",
              }}
            >
              <strong style={{ color: "#fbbf24" }}>
                {isHeadingToPickup ? "Auto Arriving at Pickup" : "On the Way to Destination"}
              </strong>
              {liveDistanceRemainingKm != null ? (
                <div style={{ marginTop: 2 }}>
                  <strong>{liveDistanceRemainingKm.toFixed(2)} km</strong> left ·{" "}
                  <strong>{effectiveSpeedKmh} km/h</strong> ·{" "}
                  <strong style={{ color: "#f87171" }}>ETA ~{liveEtaMins} min</strong>
                </div>
              ) : (
                <div style={{ marginTop: 2, color: "#a3a3a3" }}>Waiting for driver GPS...</div>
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
                background: "#0a0a0a",
                border: "2px solid #ef4444",
                borderRadius: 10,
                padding: "10px 14px",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <div>
                  <div style={{ fontSize: 12, color: "#a3a3a3" }}>
                    {pickup.name} → {drop.name}
                  </div>
                  <div style={{ fontSize: 15, marginTop: 2, color: "#ffffff" }}>
                    <strong>{fare.distanceKm} km</strong> · ₹{perPersonAmount}/person ·{" "}
                    <strong style={{ color: "#fbbf24" }}>Total ₹{fare.totalFare}</strong>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button type="button" style={{ padding: "6px 12px", fontSize: 12 }} onClick={bookAuto}>
                    Book Now
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: "6px 12px", fontSize: 12 }}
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
            marginBottom: 8,
          }}
        >
          <h3 style={{ margin: 0 }}>Book Prepaid Auto & Fare Calculator</h3>
          <span className="badge PENDING">{nearbyStands.length} Stands within 5 km</span>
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
            <label>Pickup Point (Red Circle)</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder="Search stand or area..."
                value={pickupQuery}
                onChange={(e) => setPickupQuery(e.target.value)}
                style={{ flex: 1, marginBottom: 6 }}
              />
              <button type="button" className="secondary" onClick={useCurrentLocation} style={{ height: 40, marginTop: 2 }}>
                GPS
              </button>
              <button
                type="button"
                className={mapStep === "pickup" ? "danger" : "secondary"}
                onClick={() => {
                  setMapStep("pickup");
                  setShowRoutePopup(false);
                }}
                style={{ height: 40, marginTop: 2 }}
              >
                Pin Start
              </button>
            </div>
            {pickupSuggestions.length > 0 && (
              <div
                style={{
                  background: "#141414",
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
                      borderBottom: "1px solid #2e2e2e",
                      fontSize: 13,
                    }}
                  >
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: 11, color: "#a3a3a3" }}>{s.fullName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label>Destination Point (Red Square)</label>
            <div style={{ display: "flex", gap: 6 }}>
              <input
                placeholder="Search destination..."
                value={dropQuery}
                onChange={(e) => setDropQuery(e.target.value)}
                style={{ flex: 1, marginBottom: 6 }}
              />
              <button
                type="button"
                className={mapStep === "drop" ? "danger" : "secondary"}
                onClick={() => {
                  setMapStep("drop");
                  setShowRoutePopup(false);
                }}
                style={{ height: 40, marginTop: 2 }}
              >
                Pin End
              </button>
            </div>
            {dropSuggestions.length > 0 && (
              <div
                style={{
                  background: "#141414",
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
                      borderBottom: "1px solid #2e2e2e",
                      fontSize: 13,
                    }}
                  >
                    <strong>{s.name}</strong>
                    <div style={{ fontSize: 11, color: "#a3a3a3" }}>{s.fullName}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid-2" style={{ marginTop: 6 }}>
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
          <div style={{ background: "#141414", padding: 14, borderRadius: 8, marginBottom: 14, border: "1px solid #404040" }}>
            <div style={{ display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span>
                <strong>Distance:</strong> {fare.distanceKm} km
              </span>
              <span style={{ color: "#fbbf24" }}>
                <strong>
                  Locked Fare ({paxCount} {paxCount === 1 ? "person" : "persons"}): ₹{fare.totalFare}
                </strong>
              </span>
            </div>

            <div style={{ fontSize: 12.5, color: "#d4d4d4", marginTop: 6 }}>
              Official Police Rate — Base ({fare.baseDistanceKm || 1.7} km): ₹{fare.baseFare} · Extra km (₹{fare.perKmRate || 12}/km): ₹{fare.extraKmFare} · Waiting: ₹{fare.waitingFare} · Luggage: ₹{fare.luggageFare}
            </div>

            <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid #2e2e2e" }}>
              <div style={{ fontSize: 12, color: "#a3a3a3", marginBottom: 4 }}>
                <strong>Fare Split Breakdown (₹{perPersonAmount} each):</strong>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {Array.from({ length: paxCount }).map((_, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: "#000000",
                      border: "1px solid #f59e0b",
                      color: "#fbbf24",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 13,
                    }}
                  >
                    Person {idx + 1}: <strong>₹{perPersonAmount}</strong>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={{ flex: 1 }} onClick={bookAuto}>
            Book Prepaid Auto & Notify Drivers
          </button>
          <button className="danger" onClick={triggerSOS}>
            SOS
          </button>
        </div>
      </div>

      {trip && (
        <div className="card" style={{ border: "2px solid #f59e0b" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
            <div style={{ flex: 1, minWidth: 260 }}>
              <h3 style={{ marginTop: 0 }}>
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
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#141414", border: "1px solid #ef4444", fontSize: 13 }}>
                  <strong style={{ color: "#fbbf24" }}>
                    {isHeadingToPickup ? "Auto Arriving at Pickup" : "Trip in Progress — Heading to Destination"}
                  </strong>
                  <div style={{ marginTop: 4 }}>
                    {liveDistanceRemainingKm != null ? (
                      <>
                        Remaining: <strong>{liveDistanceRemainingKm.toFixed(2)} km</strong> · Speed:{" "}
                        <strong>{effectiveSpeedKmh} km/h</strong> · Traffic: <strong>{trafficLevel}</strong> ·{" "}
                        <strong style={{ color: "#f87171" }}>ETA: ~{liveEtaMins} min</strong>
                      </>
                    ) : (
                      <span>Waiting for driver&apos;s live GPS signal...</span>
                    )}
                  </div>
                </div>
              )}

              {trip.status === "COMPLETED" && (
                <div style={{ marginTop: 10, padding: 10, borderRadius: 8, background: "#052e16", border: "1px solid #22c55e", fontSize: 13, color: "#4ade80", fontWeight: 700 }}>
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
          <p style={{ color: "#a3a3a3" }}>No approved drivers found yet.</p>
        ) : (
          <div className="grid-2">
            {drivers.map((d) => (
              <div
                key={d.id}
                style={{ display: "flex", gap: 12, alignItems: "center", background: "#141414", padding: 12, borderRadius: 10, border: "1px solid #2e2e2e" }}
              >
                <img
                  src={d.photo_url || `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(d.name)}`}
                  alt={d.name}
                  style={{ width: 56, height: 56, borderRadius: 10, objectFit: "cover", background: "#000000", border: "1px solid #f59e0b" }}
                />
                <div style={{ flex: 1 }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                    <strong>{d.name}</strong>
                    <span className={`badge ${d.is_available ? "ACTIVE" : "PENDING"}`}>
                      {d.is_available ? "AVAILABLE" : "OFFLINE"}
                    </span>
                  </div>
                  <div style={{ fontSize: 13, color: "#d4d4d4", marginTop: 4 }}>
                    Reg ID: <strong style={{ color: "#fbbf24" }}>{d.registration_id || "Pending"}</strong>
                    {d.stand_name && (
                      <>
                        <br />
                        Stand: <strong>{d.stand_name}</strong>
                      </>
                    )}
                    <br />
                    Phone: <strong>{d.phone}</strong> · Auto: <strong>{d.auto_number}</strong>
                    <br />
                    Reg: {d.vehicle_reg_no} · DL: {d.dl_number}
                  </div>
                  {d.qr_token && (
                    <div style={{ marginTop: 8 }}>
                      <Link to={`/verify/${d.qr_token}`}>
                        <button type="button" className="secondary" style={{ padding: "5px 10px", fontSize: 12 }}>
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
