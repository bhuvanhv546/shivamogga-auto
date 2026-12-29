import { useEffect, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup, Polyline, useMap } from "react-leaflet";
import { Link } from "react-router-dom";
import { API_URL, socket } from "../api";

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

function AutoFitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (points && points.length > 1) {
      map.fitBounds(points, { padding: [40, 40] });
    }
  }, [points, map]);
  return null;
}

export default function DriverDashboard({ user, driver: initialDriver }) {
  const [driver, setDriver] = useState(initialDriver);
  const [trips, setTrips] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [declinedIds, setDeclinedIds] = useState([]);
  const [activeTab, setActiveTab] = useState("notifications");
  const [gpsStatus, setGpsStatus] = useState("Idle");
  const [checking, setChecking] = useState(false);
  const [trafficLevel, setTrafficLevel] = useState("MODERATE");
  const [simulatingTripId, setSimulatingTripId] = useState(null);
  const [driverLivePos, setDriverLivePos] = useState(null);
  const [liveSpeedKmh, setLiveSpeedKmh] = useState(0);
  const [passengerLocations, setPassengerLocations] = useState({});
  const [standName, setStandName] = useState(initialDriver?.stand_name || "");
  const [savingStand, setSavingStand] = useState(false);
  const [standMsg, setStandMsg] = useState("");
  const simRef = useRef(null);

  useEffect(() => {
    setDriver(initialDriver);
    if (initialDriver?.stand_name) {
      setStandName(initialDriver.stand_name);
    }
  }, [initialDriver]);

  useEffect(() => {
    return () => {
      if (simRef.current) clearInterval(simRef.current);
    };
  }, []);

  const checkStatus = async () => {
    if (!driver?.id) return;
    setChecking(true);
    try {
      const res = await fetch(`${API_URL}/api/police/drivers`);
      const list = await res.json();
      if (Array.isArray(list)) {
        const updated = list.find((d) => d.id === driver.id);
        if (updated) setDriver((prev) => ({ ...prev, ...updated }));
      }
    } catch {
      // Keep current state
    } finally {
      setChecking(false);
    }
  };

  const saveAutoStandLocation = async () => {
    if (!standName.trim()) return alert("Please enter your Auto Stand name.");
    if (!navigator.geolocation) return alert("GPS not supported in this browser.");

    setSavingStand(true);
    setStandMsg("");
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        try {
          const res = await fetch(`${API_URL}/api/driver/${driver.id}/stand-location`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              standName: standName.trim(),
              lat: latitude,
              lng: longitude,
            }),
          });
          const updated = await res.json();
          if (!res.ok) return alert(updated.error || "Could not save location.");
          setDriver((prev) => ({ ...prev, ...updated }));
          setDriverLivePos([latitude, longitude]);
          setStandMsg(`Live on map as "${driver.name}" at ${standName.trim()}!`);
        } catch {
          alert("Network error while saving stand location.");
        } finally {
          setSavingStand(false);
        }
      },
      () => {
        setSavingStand(false);
        alert("Please allow GPS location access to share your stand location.");
      },
      { enableHighAccuracy: true }
    );
  };

  const loadTripsAndNotifications = async () => {
    if (!driver?.id || driver.status !== "ACTIVE") return;
    try {
      const res = await fetch(`${API_URL}/api/driver/${driver.id}/trips`);
      const data = await res.json();
      if (!Array.isArray(data)) return;
      const myTrips = data.filter((t) => t.driver_id === driver.id);
      setTrips(myTrips);
      setNotifications(
        data.filter((t) => t.status === "REQUESTED" && !declinedIds.includes(t.id))
      );
      myTrips
        .filter((t) => t.status === "ACCEPTED" || t.status === "ONGOING")
        .forEach((t) => socket.emit("join:trip", t.trip_ref));
    } catch {
      // Keep current state
    }
  };

  useEffect(() => {
    if (!driver?.id || driver.status !== "ACTIVE") return;

    loadTripsAndNotifications();
    const interval = setInterval(loadTripsAndNotifications, 5000);

    socket.emit("join:driver", driver.id);

    const handleNewRequest = (reqTrip) => {
      if (declinedIds.includes(reqTrip.id)) return;
      setNotifications((prev) => {
        const exists = prev.find((t) => t.id === reqTrip.id);
        if (exists) return prev.map((t) => (t.id === reqTrip.id ? { ...t, ...reqTrip } : t));
        return [reqTrip, ...prev];
      });
    };

    const handleTripTaken = ({ id, driverId }) => {
      if (driverId !== driver.id) {
        setNotifications((prev) => prev.filter((t) => t.id !== id));
      }
    };

    const handleTripCancelled = (cancelled) => {
      setNotifications((prev) => prev.filter((t) => t.id !== cancelled.id));
      setTrips((prev) =>
        prev.map((t) => (t.id === cancelled.id ? { ...t, status: "CANCELLED" } : t))
      );
      if (simulatingTripId === cancelled.id && simRef.current) {
        clearInterval(simRef.current);
        setSimulatingTripId(null);
      }
    };

    const handlePassengerMoved = ({ tripRef, lat, lng }) => {
      setPassengerLocations((prev) => ({ ...prev, [tripRef]: { lat, lng } }));
    };

    const handleDriverMoved = ({ driverId, lat, lng, speedKmh }) => {
      if (driverId === driver.id) {
        setDriverLivePos([lat, lng]);
        if (speedKmh != null) setLiveSpeedKmh(speedKmh);
      }
    };

    socket.on("trip:request", handleNewRequest);
    socket.on("trip:taken", handleTripTaken);
    socket.on("trip:cancelled", handleTripCancelled);
    socket.on("passenger:moved", handlePassengerMoved);
    socket.on("driver:moved", handleDriverMoved);

    return () => {
      clearInterval(interval);
      socket.off("trip:request", handleNewRequest);
      socket.off("trip:taken", handleTripTaken);
      socket.off("trip:cancelled", handleTripCancelled);
      socket.off("passenger:moved", handlePassengerMoved);
      socket.off("driver:moved", handleDriverMoved);
    };
  }, [driver?.id, driver?.status, declinedIds, simulatingTripId]);

  useEffect(() => {
    if (!driver?.id || driver.status !== "ACTIVE" || !driver.is_available || simulatingTripId) {
      if (!simulatingTripId) setGpsStatus("Off");
      return;
    }

    if (!navigator.geolocation) {
      setGpsStatus("GPS not supported");
      return;
    }

    const activeTrip = trips.find((t) => t.status === "ACCEPTED" || t.status === "ONGOING");
    setGpsStatus("Broadcasting live...");
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        const { latitude, longitude, speed } = pos.coords;
        const speedKmh = speed ? Math.round(speed * 3.6) : 22;
        setDriverLivePos([latitude, longitude]);
        setLiveSpeedKmh(speedKmh);
        socket.emit("driver:location", {
          driverId: driver.id,
          lat: latitude,
          lng: longitude,
          speedKmh,
          trafficLevel,
          tripRef: activeTrip?.trip_ref || null,
        });
        setGpsStatus(`Live (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`);
      },
      () => setGpsStatus("Location permission denied"),
      { enableHighAccuracy: true, maximumAge: 3000 }
    );

    return () => navigator.geolocation.clearWatch(watchId);
  }, [driver?.id, driver?.status, driver?.is_available, trips, trafficLevel, simulatingTripId]);

  const simulateDrive = async (trip) => {
    if (simRef.current) {
      clearInterval(simRef.current);
      simRef.current = null;
    }
    if (simulatingTripId === trip.id) {
      setSimulatingTripId(null);
      setGpsStatus("Simulation stopped");
      return;
    }

    socket.emit("join:trip", trip.trip_ref);
    setSimulatingTripId(trip.id);
    const isToPickup = trip.status === "ACCEPTED";
    const startLat = isToPickup ? Number(trip.pickup_lat) - 0.012 : Number(trip.pickup_lat);
    const startLng = isToPickup ? Number(trip.pickup_lng) - 0.012 : Number(trip.pickup_lng);
    const endLat = isToPickup ? Number(trip.pickup_lat) : Number(trip.drop_lat);
    const endLng = isToPickup ? Number(trip.pickup_lng) : Number(trip.drop_lng);

    const steps = 25;
    let step = 0;
    const baseSpeed = trafficLevel === "HEAVY" ? 14 : trafficLevel === "MODERATE" ? 24 : 34;

    setGpsStatus(isToPickup ? "Simulating arrival to pickup..." : "Simulating trip to destination...");

    simRef.current = setInterval(() => {
      step += 1;
      const t = Math.min(1, step / steps);
      const lat = startLat + (endLat - startLat) * t;
      const lng = startLng + (endLng - startLng) * t;
      const speedKmh = Math.max(8, Math.round(baseSpeed + (Math.random() * 6 - 3)));

      setDriverLivePos([lat, lng]);
      setLiveSpeedKmh(speedKmh);
      socket.emit("driver:location", {
        driverId: driver.id,
        lat,
        lng,
        speedKmh,
        trafficLevel,
        tripRef: trip.trip_ref,
      });

      if (step >= steps) {
        clearInterval(simRef.current);
        simRef.current = null;
        setSimulatingTripId(null);
        setGpsStatus(isToPickup ? "Arrived at pickup!" : "Arrived at destination!");
      }
    }, 1500);
  };

  const toggleAvailability = async () => {
    const res = await fetch(`${API_URL}/api/driver/${driver.id}/availability`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !driver.is_available }),
    });
    if (!res.ok) return;
    const updated = await res.json();
    setDriver((prev) => ({ ...prev, ...updated }));
  };

  const acceptBooking = async (tripId) => {
    const res = await fetch(`${API_URL}/api/trips/${tripId}/accept`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ driverId: driver.id }),
    });
    const data = await res.json();
    if (!res.ok) {
      alert(data.error || "Could not accept booking.");
      setNotifications((prev) => prev.filter((t) => t.id !== tripId));
      return;
    }
    setNotifications((prev) => prev.filter((t) => t.id !== tripId));
    setTrips((prev) => [data.trip, ...prev]);
    socket.emit("join:trip", data.trip.trip_ref);
    setActiveTab("rides");
  };

  const declineBooking = async (tripId) => {
    setDeclinedIds((prev) => [...prev, tripId]);
    setNotifications((prev) => prev.filter((t) => t.id !== tripId));
    await fetch(`${API_URL}/api/trips/${tripId}/reject`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ driverId: driver.id }),
    });
  };

  const updateTripStatus = async (tripId, action) => {
    const res = await fetch(`${API_URL}/api/trips/${tripId}/${action}`, { method: "POST" });
    const data = await res.json();
    if (!res.ok) return alert(data.error || "Could not update trip status");
    setTrips((prev) => prev.map((t) => (t.id === tripId ? { ...t, ...data.trip } : t)));
    if (action === "complete" && simRef.current) {
      clearInterval(simRef.current);
      setSimulatingTripId(null);
    }
  };

  if (!driver) {
    return (
      <div className="container">
        <div className="card">
          <h3>No Driver Profile Found</h3>
          <p>Please log in with a registered driver account.</p>
        </div>
      </div>
    );
  }

  if (driver.status === "PENDING") {
    return (
      <div className="container" style={{ maxWidth: 640, marginTop: 32 }}>
        <div className="card" style={{ border: "2px solid #f59e0b", textAlign: "center", padding: "32px 24px" }}>
          <div style={{ fontSize: 44, marginBottom: 8 }}>⏳</div>
          <span className="badge PENDING" style={{ fontSize: 13, padding: "5px 14px", letterSpacing: 1 }}>
            REQUEST PENDING
          </span>
          <h2 style={{ color: "#fbbf24", marginTop: 14, marginBottom: 8 }}>Verification Under Review</h2>
          <p style={{ color: "#a3a3a3", fontSize: 13, marginBottom: 12 }}>
            Reg ID: <strong style={{ color: "#fbbf24" }}>{driver.registration_id || user?.registration_id || "Pending"}</strong>
          </p>
          <p style={{ color: "#d4d4d4", fontSize: 14, lineHeight: 1.6, marginTop: 0 }}>
            Thank you for registering, <strong>{user?.name || driver.name}</strong>. Your
            application and uploaded documents have been submitted to the{" "}
            <strong>Shivamogga Traffic Police</strong> for verification.
          </p>
          <button type="button" onClick={checkStatus} disabled={checking} style={{ minWidth: 200 }}>
            {checking ? "Checking Status..." : "Refresh Approval Status"}
          </button>
        </div>
      </div>
    );
  }

  if (driver.status === "REJECTED") {
    return (
      <div className="container" style={{ maxWidth: 640, marginTop: 32 }}>
        <div className="card" style={{ border: "2px solid #dc2626", textAlign: "center", padding: "32px 24px" }}>
          <span className="badge REJECTED" style={{ fontSize: 13, padding: "5px 14px", letterSpacing: 1 }}>
            BADGE WITHDRAWN / REJECTED
          </span>
          <h2 style={{ color: "#f87171", marginTop: 14, marginBottom: 8 }}>Verification Not Active</h2>
          <p style={{ color: "#d4d4d4", fontSize: 14, lineHeight: 1.6 }}>
            Sorry, <strong>{user?.name || driver.name}</strong>. Your driver verification badge
            has been withdrawn or rejected by the Traffic Police admin.
          </p>
        </div>
      </div>
    );
  }

  const activeTrip = trips.find((t) => t.status === "ACCEPTED" || t.status === "ONGOING");
  const isToPickup = activeTrip?.status === "ACCEPTED";
  const targetLat = activeTrip ? (isToPickup ? Number(activeTrip.pickup_lat) : Number(activeTrip.drop_lat)) : null;
  const targetLng = activeTrip ? (isToPickup ? Number(activeTrip.pickup_lng) : Number(activeTrip.drop_lng)) : null;
  const remainingKm =
    driverLivePos && targetLat != null
      ? getDistanceKm(driverLivePos[0], driverLivePos[1], targetLat, targetLng)
      : null;
  const trafficMultiplier = trafficLevel === "HEAVY" ? 1.6 : trafficLevel === "MODERATE" ? 1.25 : 1.0;
  const effSpeed = liveSpeedKmh > 5 ? liveSpeedKmh : 22;
  const liveEtaMins =
    remainingKm != null ? Math.max(1, Math.ceil((remainingKm / effSpeed) * 60 * trafficMultiplier)) : null;

  const mapPoints = activeTrip
    ? [
        [Number(activeTrip.pickup_lat), Number(activeTrip.pickup_lng)],
        [Number(activeTrip.drop_lat), Number(activeTrip.drop_lng)],
      ]
    : [];

  return (
    <div className="container">
      <div className="card" style={{ border: "1.5px solid #22c55e" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, color: "#fbbf24" }}>
              Driver Dashboard — {user?.name || driver.name}
            </h2>
            <p style={{ margin: "6px 0 0", fontSize: 13, color: "#d4d4d4" }}>
              Reg ID: <strong style={{ color: "#fbbf24" }}>{driver.registration_id || user?.registration_id || "Pending"}</strong> ·{" "}
              Phone: <strong>{user?.phone || driver.phone}</strong> · Status:{" "}
              <span className="badge ACTIVE">{driver.status}</span> · GPS: <strong>{gpsStatus}</strong>
            </p>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select
              value={trafficLevel}
              onChange={(e) => setTrafficLevel(e.target.value)}
              style={{ width: "auto", padding: "6px 10px", fontSize: 12, margin: 0 }}
            >
              <option value="LOW">Traffic: Low</option>
              <option value="MODERATE">Traffic: Moderate</option>
              <option value="HEAVY">Traffic: Heavy</option>
            </select>
            <button
              type="button"
              className={driver.is_available ? "danger" : "success"}
              onClick={toggleAvailability}
            >
              {driver.is_available ? "Go Offline" : "Go Available"}
            </button>
            {driver.qr_token && (
              <Link to={`/verify/${driver.qr_token}`}>
                <button type="button" className="secondary">View My QR Badge</button>
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* SHARE AUTO STAND & LIVE LOCATION */}
      <div className="card" style={{ borderColor: "#38bdf8" }}>
        <h3 style={{ marginTop: 0 }}>Share My Auto Stand & Live Location</h3>
        <p style={{ fontSize: 13, color: "#a3a3a3", marginTop: 0 }}>
          Enter your current auto stand name and share live GPS so passengers see your name on the map.
        </p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <input
            style={{ flex: 1, minWidth: 220, margin: 0 }}
            placeholder="e.g., KSRTC Bus Stand, Gopi Circle..."
            value={standName}
            onChange={(e) => setStandName(e.target.value)}
          />
          <button type="button" onClick={saveAutoStandLocation} disabled={savingStand}>
            {savingStand ? "Sharing GPS..." : "Set Stand & Go Live on Map"}
          </button>
        </div>
        {standMsg && (
          <p style={{ color: "#4ade80", fontSize: 13, marginBottom: 0, marginTop: 8 }}>
            {standMsg}
          </p>
        )}
      </div>

      {activeTrip && (
        <div className="card" style={{ border: "1.5px solid #ef4444", padding: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <h3 style={{ margin: 0, color: "#fbbf24" }}>
              Live Navigation — {isToPickup ? "Heading to Pickup" : "Trip in Progress to Drop"}
            </h3>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <span className="badge ACTIVE">Speed: {effSpeed} km/h</span>
              {remainingKm != null && (
                <span className="badge PENDING">
                  {remainingKm.toFixed(2)} km left · ETA ~{liveEtaMins} min
                </span>
              )}
              <button
                type="button"
                className="secondary"
                style={{ padding: "4px 10px", fontSize: 12 }}
                onClick={() => simulateDrive(activeTrip)}
              >
                {simulatingTripId === activeTrip.id ? "Stop Simulation" : "Simulate Drive"}
              </button>
            </div>
          </div>

          <div className="map-box" style={{ height: 420, width: "100%", borderRadius: 10, overflow: "hidden" }}>
            <MapContainer
              center={[Number(activeTrip.pickup_lat), Number(activeTrip.pickup_lng)]}
              zoom={13}
              style={{ height: "100%", width: "100%" }}
            >
              <TileLayer
                attribution="&copy; OpenStreetMap &copy; CARTO"
                url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
              />
              <AutoFitBounds points={mapPoints} />
              <Marker position={[Number(activeTrip.pickup_lat), Number(activeTrip.pickup_lng)]}>
                <Popup><strong>Pickup:</strong> {activeTrip.pickup_name}</Popup>
              </Marker>
              <Marker position={[Number(activeTrip.drop_lat), Number(activeTrip.drop_lng)]}>
                <Popup><strong>Drop:</strong> {activeTrip.drop_name}</Popup>
              </Marker>
              {driverLivePos && (
                <Marker position={driverLivePos}>
                  <Popup>
                    <strong>Your Auto (Live)</strong><br />
                    {effSpeed} km/h · Traffic: {trafficLevel}
                  </Popup>
                </Marker>
              )}
              {passengerLocations[activeTrip.trip_ref] && (
                <Marker
                  position={[
                    passengerLocations[activeTrip.trip_ref].lat,
                    passengerLocations[activeTrip.trip_ref].lng,
                  ]}
                >
                  <Popup><strong>Passenger Live GPS</strong></Popup>
                </Marker>
              )}
              <Polyline positions={mapPoints} color="#ef4444" weight={5} />
            </MapContainer>
          </div>
        </div>
      )}

      <div className="tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          className={activeTab === "notifications" ? "" : "secondary"}
          onClick={() => {
            setActiveTab("notifications");
            loadTripsAndNotifications();
          }}
        >
          Notifications ({notifications.length})
        </button>
        <button
          type="button"
          className={activeTab === "rides" ? "" : "secondary"}
          onClick={() => {
            setActiveTab("rides");
            loadTripsAndNotifications();
          }}
        >
          My Accepted / Past Rides ({trips.length})
        </button>
      </div>

      {activeTab === "notifications" && (
        <div className="card" style={{ border: "1.5px solid #f59e0b" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginBottom: 12 }}>
            <h3 style={{ margin: 0, color: "#fbbf24" }}>
              Ride Booking Notifications ({notifications.length})
            </h3>
            <button type="button" className="secondary" style={{ padding: "5px 12px", fontSize: 12 }} onClick={loadTripsAndNotifications}>
              Refresh Notifications
            </button>
          </div>

          {notifications.length === 0 ? (
            <p style={{ color: "#a3a3a3" }}>No active booking notifications right now.</p>
          ) : (
            notifications.map((req) => (
              <div
                key={req.id}
                style={{
                  background: "#141414",
                  border: "1px solid #2e2e2e",
                  borderLeft: "4px solid #f59e0b",
                  borderRadius: 10,
                  padding: 14,
                  marginBottom: 10,
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 12,
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, color: "#fbbf24", fontSize: 15 }}>
                    {req.trip_ref} — {req.pickup_name} → {req.drop_name}
                  </div>
                  <div style={{ fontSize: 13, color: "#d4d4d4", marginTop: 4 }}>
                    Passenger: <strong>{req.passenger_name}</strong> ({req.passenger_phone}) ·{" "}
                    Trip Distance: <strong>{req.distance_km} km</strong> · Pax: {req.passenger_count}
                  </div>
                  <div style={{ fontSize: 12, color: "#38bdf8", marginTop: 4 }}>
                    {req.driver_distance_km != null && <span>You are ~{req.driver_distance_km} km from pickup · </span>}
                    {req.nearest_stand && <span>Nearest Stand: {req.nearest_stand}</span>}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <strong style={{ color: "#fbbf24", fontSize: 16, marginRight: 6 }}>₹{req.total_fare}</strong>
                  <button type="button" className="success" onClick={() => acceptBooking(req.id)}>Accept Booking</button>
                  <button type="button" className="danger" onClick={() => declineBooking(req.id)}>Decline</button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "rides" && (
        <div className="card">
          <h3 style={{ marginTop: 0 }}>My Accepted / Past Rides ({trips.length})</h3>
          {trips.length === 0 ? (
            <p style={{ color: "#a3a3a3" }}>No accepted trips yet.</p>
          ) : (
            trips.map((t) => {
              const isActive = t.status === "ACCEPTED" || t.status === "ONGOING";
              const pLoc = passengerLocations[t.trip_ref];
              return (
                <div
                  key={t.id}
                  style={{
                    borderBottom: "1px solid #2e2e2e",
                    padding: "14px 0",
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    flexWrap: "wrap",
                    gap: 12,
                  }}
                >
                  <div>
                    <strong>{t.trip_ref}</strong> — {t.pickup_name} → {t.drop_name}
                    <div style={{ fontSize: 13, color: "#d4d4d4", marginTop: 4 }}>
                      Passenger: <strong>{t.passenger_name}</strong> ({t.passenger_phone}) ·{" "}
                      Distance: {t.distance_km} km · Pax: {t.passenger_count}
                    </div>
                    {pLoc && (
                      <div style={{ fontSize: 12, color: "#38bdf8", marginTop: 4 }}>
                        Live Passenger GPS: <strong>{pLoc.lat.toFixed(4)}, {pLoc.lng.toFixed(4)}</strong>
                      </div>
                    )}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "#fbbf24", fontSize: 16, marginRight: 4 }}>₹{t.total_fare}</strong>
                    <span
                      className={`badge ${
                        t.status === "CANCELLED"
                          ? "REJECTED"
                          : t.status === "COMPLETED" || t.status === "ONGOING" || t.status === "ACCEPTED"
                          ? "ACTIVE"
                          : "PENDING"
                      }`}
                    >
                      {t.status}
                    </span>
                    {isActive && (
                      <button type="button" className="secondary" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => simulateDrive(t)}>
                        {simulatingTripId === t.id ? "Stop Sim" : "Simulate Drive"}
                      </button>
                    )}
                    {t.status === "ACCEPTED" && (
                      <button type="button" className="success" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => updateTripStatus(t.id, "start")}>
                        Start Trip (Picked Up)
                      </button>
                    )}
                    {t.status === "ONGOING" && (
                      <button type="button" className="success" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => updateTripStatus(t.id, "complete")}>
                        Complete Trip
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
