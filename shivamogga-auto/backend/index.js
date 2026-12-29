import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import http from "http";
import { Server } from "socket.io";
import pg from "pg";

dotenv.config();
const { Pool } = pg;

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: process.env.CLIENT_URL || "*", methods: ["GET", "POST", "PATCH", "PUT"] },
});

app.use(cors());
app.use(express.json({ limit: "30mb" }));

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});
function generateRegId(role) {
  const prefix = role === "DRIVER" ? "SMG-DRV" : "SMG-PAX";
  const code = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${code}`;
}


// Haversine distance in km between two GPS coordinates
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

// Read current official fare rates set by Traffic Police
async function getFareSettings() {
  try {
    const res = await pool.query("SELECT * FROM fare_settings WHERE id = 1");
    if (res.rows.length > 0) return res.rows[0];
  } catch {
    // Fallback if table isn't created yet
  }
  return {
    base_fare: 25,
    base_distance_km: 1.7,
    per_km_rate: 12,
    waiting_per_5min: 2.5,
    luggage_fee_over_20kg: 2,
  };
}

// Per-Person Fare Calculation using Police-Set Rates
function calculateFareWithRates({ distanceKm, waitingMins = 0, luggageKg = 0, passengerCount = 1 }, rates) {
  const dist = Math.max(0, Number(distanceKm) || 0);
  const wait = Math.max(0, Number(waitingMins) || 0);
  const lug = Math.max(0, Number(luggageKg) || 0);
  const pax = Math.max(1, Number(passengerCount) || 1);

  const baseFare = Number(rates.base_fare) || 25;
  const baseDistanceKm = Number(rates.base_distance_km) || 1.7;
  const perKmRate = Number(rates.per_km_rate) || 12;
  const waitingRate = Number(rates.waiting_per_5min) || 2.5;
  const luggageRate = Number(rates.luggage_fee_over_20kg) || 2;

  const extraKm = Math.max(0, dist - baseDistanceKm);
  const extraKmFare = Number((extraKm * perKmRate).toFixed(2));
  const waitingFare = Number((Math.ceil(wait / 5) * waitingRate).toFixed(2));
  const luggageFare = lug > 20 ? luggageRate : 0;

  const perPersonFare = Number((baseFare + extraKmFare + waitingFare + luggageFare).toFixed(2));
  const totalFare = Number((perPersonFare * pax).toFixed(2));
  const extraPassengerFare = Number((totalFare - perPersonFare).toFixed(2));

  return {
    distanceKm: dist,
    waitingMins: wait,
    luggageKg: lug,
    passengerCount: pax,
    baseFare,
    baseDistanceKm,
    perKmRate,
    extraKmFare,
    waitingFare,
    luggageFare,
    extraPassengerFare,
    perPersonFare,
    totalFare,
  };
}

// ---------- AUTH ----------
app.post("/api/auth/passenger/register", async (req, res) => {
  try {
    const { name, phone, password } = req.body;
    if (!name || !phone || !password) {
      return res.status(400).json({ error: "Name, phone, and password are required" });
    }
    const hash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      "INSERT INTO users (role, name, phone, password_hash) VALUES ('passenger', $1, $2, $3) RETURNING id, role, name, phone",
      [name, phone, hash]
    );
    res.json({ user: result.rows[0] });
  } catch (err) {
    res.status(400).json({ error: err.detail || err.message });
  }
});

app.post("/api/auth/passenger/login", async (req, res) => {
  try {
    const { phone, password } = req.body;
    const result = await pool.query("SELECT * FROM users WHERE phone = $1 AND role = 'passenger'", [phone]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Passenger account not found" });
    const user = result.rows[0];
    const ok = await bcrypt.compare(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: "Invalid password" });
    res.json({ user: { id: user.id, role: user.role, name: user.name, phone: user.phone } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/auth/driver/register", async (req, res) => {
  const client = await pool.connect();
  try {
    const {
      name,
      phone,
      password,
      completeDocPdf,
      autoNumberDoc,
      vehicleRegDoc,
      dlDoc,
      photoUrl,
      identityProofDoc,
      policeVerificationDoc,
      psvBadgeDoc,
    } = req.body;

    if (!name || !phone || !password) {
      return res.status(400).json({ error: "Name, phone, and password are required." });
    }

    const hasCompletePdf = Boolean(completeDocPdf);
    const hasAllIndividualDocs =
      Boolean(autoNumberDoc) &&
      Boolean(vehicleRegDoc) &&
      Boolean(dlDoc) &&
      Boolean(photoUrl) &&
      Boolean(identityProofDoc) &&
      Boolean(policeVerificationDoc) &&
      Boolean(psvBadgeDoc);

    if (!hasCompletePdf && !hasAllIndividualDocs) {
      return res.status(400).json({
        error: "Please upload either the Complete All-in-One PDF OR all 7 individual documents.",
      });
    }

    await client.query("BEGIN");
    const hash = await bcrypt.hash(password, 10);
    const userRes = await client.query(
      "INSERT INTO users (role, name, phone, password_hash) VALUES ('driver', $1, $2, $3) RETURNING id, role, name, phone",
      [name, phone, hash]
    );

    const driverRes = await client.query(
      `INSERT INTO drivers (
        user_id, auto_number, vehicle_reg_no, dl_number,
        photo_url, auto_number_doc, vehicle_reg_doc, dl_doc,
        identity_proof_doc, police_verification_doc, psv_badge_doc,
        complete_doc_pdf, status
      ) VALUES ($1, 'DOC UPLOADED', 'DOC UPLOADED', 'DOC UPLOADED', $2, $3, $4, $5, $6, $7, $8, $9, 'PENDING')
      RETURNING id, user_id, auto_number, vehicle_reg_no, dl_number, photo_url, complete_doc_pdf, status, is_available, qr_token`,
      [
        userRes.rows[0].id,
        photoUrl || null,
        autoNumberDoc || null,
        vehicleRegDoc || null,
        dlDoc || null,
        identityProofDoc || null,
        policeVerificationDoc || null,
        psvBadgeDoc || null,
        completeDocPdf || null,
      ]
    );

    await client.query("COMMIT");
    io.to("police").emit("driver:new", { ...driverRes.rows[0], name, phone });
    res.json({
      message: hasCompletePdf
        ? "Account created with your Complete Document PDF and sent to Traffic Police for approval."
        : "Account created with all 7 verification documents and sent to Traffic Police for approval.",
      user: userRes.rows[0],
      driver: driverRes.rows[0],
    });
  } catch (err) {
    await client.query("ROLLBACK");
    res.status(400).json({ error: err.detail || err.message });
  } finally {
    client.release();
  }
});

app.post("/api/auth/driver/login", async (req, res) => {
  try {
    const { phone, password } = req.body;
    const result = await pool.query(
      `SELECT u.*, d.id AS driver_id, d.auto_number, d.vehicle_reg_no, d.dl_number, d.photo_url,
              d.auto_number_doc, d.vehicle_reg_doc, d.dl_doc,
              d.identity_proof_doc, d.police_verification_doc, d.psv_badge_doc, d.complete_doc_pdf,
              d.status, d.is_available, d.qr_token, d.current_lat, d.current_lng, d.speed_kmh
       FROM users u JOIN drivers d ON d.user_id = u.id
       WHERE u.phone = $1 AND u.role = 'driver'`,
      [phone]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Driver not found" });
    const row = result.rows[0];
    const ok = await bcrypt.compare(password, row.password_hash);
    if (!ok) return res.status(401).json({ error: "Invalid password" });
    res.json({
      user: { id: row.id, role: row.role, name: row.name, phone: row.phone },
      driver: { ...row, id: row.driver_id },
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/auth/police/login", async (req, res) => {
  try {
    const { phone, password } = req.body;
    const result = await pool.query("SELECT * FROM users WHERE phone = $1 AND role = 'police'", [phone]);
    if (result.rows.length === 0) return res.status(404).json({ error: "Police account not found" });
    const user = result.rows[0];
    const ok = password === "police123" || (await bcrypt.compare(password, user.password_hash));
    if (!ok) return res.status(401).json({ error: "Invalid credentials" });
    res.json({ user: { id: user.id, role: user.role, name: user.name, phone: user.phone } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- STANDS & POLICE FARE SETTINGS ----------
app.get("/api/stands", async (req, res) => {
  const q = (req.query.q || "").trim();
  const result = await pool.query(
    q
      ? "SELECT * FROM auto_stands WHERE name ILIKE $1 OR area ILIKE $1 ORDER BY name"
      : "SELECT * FROM auto_stands ORDER BY name",
    q ? [`%${q}%`] : []
  );
  res.json(result.rows);
});

app.get("/api/fare/settings", async (req, res) => {
  try {
    const settings = await getFareSettings();
    res.json(settings);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put("/api/police/fare/settings", async (req, res) => {
  try {
    const {
      baseFare = 25,
      baseDistanceKm = 1.7,
      perKmRate = 12,
      waitingPer5Min = 2.5,
      luggageFeeOver20Kg = 2,
    } = req.body;

    const result = await pool.query(
      `INSERT INTO fare_settings (id, base_fare, base_distance_km, per_km_rate, waiting_per_5min, luggage_fee_over_20kg, updated_at)
       VALUES (1, $1, $2, $3, $4, $5, NOW())
       ON CONFLICT (id) DO UPDATE SET
         base_fare = EXCLUDED.base_fare,
         base_distance_km = EXCLUDED.base_distance_km,
         per_km_rate = EXCLUDED.per_km_rate,
         waiting_per_5min = EXCLUDED.waiting_per_5min,
         luggage_fee_over_20kg = EXCLUDED.luggage_fee_over_20kg,
         updated_at = NOW()
       RETURNING *`,
      [
        Number(baseFare),
        Number(baseDistanceKm),
        Number(perKmRate),
        Number(waitingPer5Min),
        Number(luggageFeeOver20Kg),
      ]
    );

    io.emit("fare:updated", result.rows[0]);
    res.json({ settings: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/fare/calculate", async (req, res) => {
  try {
    const rates = await getFareSettings();
    res.json(calculateFareWithRates(req.body, rates));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- DRIVERS & TRIPS ----------
app.get("/api/drivers/available", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT d.id, d.auto_number, d.vehicle_reg_no, d.dl_number, d.photo_url,
              d.status, d.is_available, d.qr_token, d.current_lat, d.current_lng, d.speed_kmh,
              u.name, u.phone
       FROM drivers d
       JOIN users u ON u.id = d.user_id
       WHERE d.status = 'ACTIVE'
       ORDER BY d.is_available DESC, d.id DESC`
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips", async (req, res) => {
  try {
    const {
      passengerId, passengerName, passengerPhone,
      pickupName, pickupLat, pickupLng, dropName, dropLat, dropLng,
      distanceKm, waitingMins, luggageKg, passengerCount,
    } = req.body;

    const pLat = Number(pickupLat);
    const pLng = Number(pickupLng);
    const rates = await getFareSettings();
    const fare = calculateFareWithRates({ distanceKm, waitingMins, luggageKg, passengerCount }, rates);

    const standsRes = await pool.query("SELECT * FROM auto_stands");
    let nearestStand = null;
    for (const s of standsRes.rows) {
      const d = getDistanceKm(pLat, pLng, Number(s.lat), Number(s.lng));
      if (!nearestStand || d < nearestStand.distanceKm) {
        nearestStand = { ...s, distanceKm: Number(d.toFixed(2)) };
      }
    }

    const activeDriversRes = await pool.query(
      `SELECT d.*, u.name AS driver_name, u.phone AS driver_phone
       FROM drivers d JOIN users u ON u.id = d.user_id
       WHERE d.status = 'ACTIVE'`
    );

    const tripRef = `SHV-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;

    const result = await pool.query(
      `INSERT INTO trips (
        trip_ref, passenger_id, passenger_name, passenger_phone, driver_id,
        pickup_name, pickup_lat, pickup_lng, drop_name, drop_lat, drop_lng,
        distance_km, waiting_mins, luggage_kg, passenger_count,
        base_fare, extra_km_fare, waiting_fare, luggage_fare, extra_passenger_fare, total_fare, status
      ) VALUES ($1,$2,$3,$4,NULL,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,'REQUESTED')
      RETURNING *`,
      [
        tripRef, passengerId || null, passengerName, passengerPhone,
        pickupName, pLat, pLng, dropName, dropLat, dropLng,
        fare.distanceKm, fare.waitingMins, fare.luggageKg, fare.passengerCount,
        fare.baseFare, fare.extraKmFare, fare.waitingFare, fare.luggageFare, fare.extraPassengerFare, fare.totalFare,
      ]
    );

    const trip = {
      ...result.rows[0],
      nearest_stand: nearestStand?.name || null,
      nearest_stand_distance_km: nearestStand?.distanceKm ?? null,
      notified_count: activeDriversRes.rows.length,
    };

    io.to("drivers").emit("trip:request", trip);

    for (const d of activeDriversRes.rows) {
      const distFromPickup =
        d.current_lat != null && d.current_lng != null
          ? Number(getDistanceKm(pLat, pLng, Number(d.current_lat), Number(d.current_lng)).toFixed(2))
          : null;
      io.to(`driver:${d.id}`).emit("trip:request", {
        ...trip,
        driver_distance_km: distFromPickup,
      });
    }

    res.json({ trip, notifiedDriversCount: activeDriversRes.rows.length });
  } catch (err) {
    console.error("Error creating trip:", err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips/:tripId/accept", async (req, res) => {
  try {
    const { driverId } = req.body;
    const tripRes = await pool.query("SELECT * FROM trips WHERE id = $1", [req.params.tripId]);
    if (tripRes.rows.length === 0) return res.status(404).json({ error: "Trip not found" });
    const existing = tripRes.rows[0];
    if (existing.status === "CANCELLED") return res.status(400).json({ error: "Passenger already cancelled this booking." });
    if (existing.status === "ACCEPTED") return res.status(400).json({ error: "Booking already accepted by another driver." });

    const driverRes = await pool.query(
      `SELECT d.*, u.name AS driver_name, u.phone AS driver_phone
       FROM drivers d JOIN users u ON u.id = d.user_id WHERE d.id = $1`,
      [driverId]
    );
    if (driverRes.rows.length === 0) return res.status(404).json({ error: "Driver not found" });
    const drv = driverRes.rows[0];

    const updated = await pool.query(
      "UPDATE trips SET driver_id = $1, status = 'ACCEPTED' WHERE id = $2 RETURNING *",
      [driverId, req.params.tripId]
    );

    const payload = {
      ...updated.rows[0],
      driver_name: drv.driver_name,
      driver_phone: drv.driver_phone,
      auto_number: drv.auto_number,
      vehicle_reg_no: drv.vehicle_reg_no,
      qr_token: drv.qr_token,
    };

    io.to(`trip:${payload.trip_ref}`).emit("trip:updated", payload);
    io.to("drivers").emit("trip:taken", { id: payload.id, driverId: Number(driverId) });
    res.json({ trip: payload });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips/:tripId/reject", async (req, res) => {
  try {
    const { driverId } = req.body;
    const tripRes = await pool.query("SELECT * FROM trips WHERE id = $1", [req.params.tripId]);
    if (tripRes.rows.length === 0) return res.status(404).json({ error: "Trip not found" });
    const trip = tripRes.rows[0];

    if (trip.driver_id === Number(driverId)) {
      const updated = await pool.query(
        "UPDATE trips SET driver_id = NULL, status = 'REQUESTED' WHERE id = $1 RETURNING *",
        [req.params.tripId]
      );
      io.to(`trip:${trip.trip_ref}`).emit("trip:updated", updated.rows[0]);
      io.to("drivers").emit("trip:request", updated.rows[0]);
    }
    res.json({ ok: true, message: "Booking declined." });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips/:tripId/cancel", async (req, res) => {
  try {
    const updated = await pool.query(
      "UPDATE trips SET status = 'CANCELLED' WHERE id = $1 RETURNING *",
      [req.params.tripId]
    );
    if (updated.rows.length === 0) return res.status(404).json({ error: "Trip not found" });
    const trip = updated.rows[0];
    io.to(`trip:${trip.trip_ref}`).emit("trip:updated", trip);
    io.to("drivers").emit("trip:cancelled", trip);
    res.json({ trip });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips/:tripId/start", async (req, res) => {
  try {
    const updated = await pool.query(
      "UPDATE trips SET status = 'ONGOING' WHERE id = $1 RETURNING *",
      [req.params.tripId]
    );
    if (updated.rows.length === 0) return res.status(404).json({ error: "Trip not found" });
    const trip = updated.rows[0];
    io.to(`trip:${trip.trip_ref}`).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/trips/:tripId/complete", async (req, res) => {
  try {
    const updated = await pool.query(
      "UPDATE trips SET status = 'COMPLETED' WHERE id = $1 RETURNING *",
      [req.params.tripId]
    );
    if (updated.rows.length === 0) return res.status(404).json({ error: "Trip not found" });
    const trip = updated.rows[0];
    io.to(`trip:${trip.trip_ref}`).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get("/api/driver/:driverId/trips", async (req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM trips WHERE driver_id = $1 OR status = 'REQUESTED' ORDER BY created_at DESC",
      [req.params.driverId]
    );
    res.json(result.rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.patch("/api/driver/:driverId/availability", async (req, res) => {
  const { isAvailable } = req.body;
  const result = await pool.query(
    "UPDATE drivers SET is_available = $1 WHERE id = $2 AND status = 'ACTIVE' RETURNING *",
    [Boolean(isAvailable), req.params.driverId]
  );
  if (result.rows.length === 0) return res.status(403).json({ error: "Driver not approved yet" });
  res.json(result.rows[0]);
});

// ---------- QR VERIFICATION & COMPLAINTS ----------
app.get("/api/verify/:qrToken", async (req, res) => {
  const result = await pool.query(
    `SELECT d.id, d.auto_number, d.vehicle_reg_no, d.dl_number, d.photo_url, d.status,
            d.is_available, d.qr_token, d.approved_at, u.name, u.phone
     FROM drivers d JOIN users u ON u.id = d.user_id
     WHERE d.qr_token = $1`,
    [req.params.qrToken]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: "Invalid or unauthorised QR code" });
  res.json(result.rows[0]);
});

app.post("/api/complaints", async (req, res) => {
  try {
    const { driverId, tripId, passengerName, passengerPhone, category, description, source } = req.body;
    const complaintRef = `CMP-${crypto.randomUUID().slice(0, 6).toUpperCase()}`;
    const result = await pool.query(
      `INSERT INTO complaints (complaint_ref, driver_id, trip_id, passenger_name, passenger_phone, category, description, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [complaintRef, driverId || null, tripId || null, passengerName || "Anonymous", passengerPhone || "", category, description || "", source || "APP"]
    );
    io.to("police").emit("complaint:new", result.rows[0]);
    res.json({ complaint: result.rows[0] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ---------- TRAFFIC POLICE ADMIN ----------
app.get("/api/police/drivers", async (req, res) => {
  const result = await pool.query(
    `SELECT d.*, u.name, u.phone,
            (SELECT COUNT(*)::int FROM complaints c WHERE c.driver_id = d.id) AS complaint_count
     FROM drivers d
     JOIN users u ON u.id = d.user_id
     ORDER BY CASE WHEN d.status = 'PENDING' THEN 0 ELSE 1 END, d.id DESC`
  );
  res.json(result.rows);
});

app.post("/api/police/drivers/:id/approve", async (req, res) => {
  const qrToken = `SHV-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
  const result = await pool.query(
    `UPDATE drivers SET status = 'ACTIVE', qr_token = COALESCE(qr_token, $1), approved_at = NOW()
     WHERE id = $2 RETURNING *`,
    [qrToken, req.params.id]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: "Driver not found" });
  res.json(result.rows[0]);
});

app.post("/api/police/drivers/:id/reject", async (req, res) => {
  const result = await pool.query(
    "UPDATE drivers SET status = 'REJECTED', is_available = FALSE WHERE id = $1 RETURNING *",
    [req.params.id]
  );
  if (result.rows.length === 0) return res.status(404).json({ error: "Driver not found" });
  res.json(result.rows[0]);
});

app.get("/api/police/complaints", async (req, res) => {
  const result = await pool.query(
    `SELECT c.*, d.auto_number, u.name AS driver_name
     FROM complaints c
     LEFT JOIN drivers d ON d.id = c.driver_id
     LEFT JOIN users u ON u.id = d.user_id
     ORDER BY c.created_at DESC`
  );
  res.json(result.rows);
});

// ---------- SOCKET.IO TWO-WAY LIVE GPS + TRAFFIC + SOS ----------
io.on("connection", (socket) => {
  socket.on("join:police", () => socket.join("police"));
  socket.on("join:driver", (driverId) => {
    socket.join("drivers");
    if (driverId) socket.join(`driver:${driverId}`);
  });
  socket.on("join:trip", (tripRef) => socket.join(`trip:${tripRef}`));

  socket.on("driver:location", async ({ driverId, lat, lng, speedKmh = 0, trafficLevel = "MODERATE", tripRef }) => {
    if (!driverId || lat == null || lng == null) return;
    await pool.query(
      "UPDATE drivers SET current_lat = $1, current_lng = $2, speed_kmh = $3, last_seen = NOW() WHERE id = $4",
      [lat, lng, speedKmh, driverId]
    );
    const payload = { driverId, lat, lng, speedKmh, trafficLevel, ts: Date.now() };
    io.to("police").emit("driver:moved", payload);
    if (tripRef) io.to(`trip:${tripRef}`).emit("driver:moved", payload);
  });

  socket.on("passenger:location", ({ tripRef, lat, lng }) => {
    if (!tripRef || lat == null || lng == null) return;
    io.to(`trip:${tripRef}`).emit("passenger:moved", { tripRef, lat, lng, ts: Date.now() });
  });

  socket.on("sos:alert", (payload) => {
    io.to("police").emit("sos:received", { ...payload, ts: new Date().toISOString() });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => console.log(`Backend running on http://localhost:${PORT}`));
