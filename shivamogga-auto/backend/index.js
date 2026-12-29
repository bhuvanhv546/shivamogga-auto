require("dotenv").config();
const express = require("express");
const http = require("http");
const cors = require("cors");
const { Server } = require("socket.io");
const { Pool } = require("pg");

const app = express();
const server = http.createServer(app);

const allowedOrigin = process.env.CLIENT_URL || "*";
app.use(cors({ origin: allowedOrigin, credentials: true }));
app.use(express.json());

const io = new Server(server, {
  cors: {
    origin: allowedOrigin,
    methods: ["GET", "POST", "PATCH"],
    credentials: true,
  },
});

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false },
});

let twilioClient = null;
try {
  if (process.env.TWILIO_SID && process.env.TWILIO_AUTH_TOKEN) {
    const twilio = require("twilio");
    twilioClient = twilio(process.env.TWILIO_SID, process.env.TWILIO_AUTH_TOKEN);
  }
} catch {
  twilioClient = null;
}

function generateRegId(role) {
  const prefix = role === "DRIVER" ? "SMG-DRV" : role === "POLICE" ? "SMG-POL" : "SMG-PAX";
  const code = Math.floor(100000 + Math.random() * 900000);
  return `${prefix}-${code}`;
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

// Health check
app.get("/", (_req, res) => {
  res.json({ status: "ok", service: "Shivamogga Prepaid Auto Backend" });
});

// 1. SEND OTP (Passenger, Driver, Police)
app.post("/api/auth/send-otp", async (req, res) => {
  try {
    const { phone, mode } = req.body;
    const cleanPhone = (phone || "").replace(/[^\d+]/g, "").trim();
    if (!/^\+?\d{10,13}$/.test(cleanPhone)) {
      return res.status(400).json({ error: "Enter a valid 10-digit mobile number." });
    }

    const existing = await pool.query("SELECT id, role FROM users WHERE phone = $1", [cleanPhone]);

    if (mode === "SIGNUP" && existing.rows.length > 0) {
      return res.status(409).json({
        error: "An account already exists with this mobile number. Please log in instead.",
      });
    }

    if (mode === "LOGIN" && existing.rows.length === 0) {
      return res.status(404).json({
        error: "No account found for this number. Please create a new account first.",
      });
    }

    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000);

    await pool.query("DELETE FROM otps WHERE phone = $1", [cleanPhone]);
    await pool.query(
      "INSERT INTO otps (phone, otp_code, expires_at) VALUES ($1, $2, $3)",
      [cleanPhone, otp, expiresAt]
    );

    if (twilioClient && process.env.TWILIO_PHONE) {
      const toNumber = cleanPhone.startsWith("+") ? cleanPhone : `+91${cleanPhone}`;
      await twilioClient.messages.create({
        body: `Your Shivamogga Prepaid Auto OTP is: ${otp}. Valid for 5 minutes.`,
        from: process.env.TWILIO_PHONE,
        to: toNumber,
      });
    } else {
      console.log(`[OTP] Phone: ${cleanPhone} | OTP: ${otp}`);
    }

    return res.json({
      message: twilioClient
        ? "OTP sent to your mobile number."
        : `OTP generated! Check Render Logs (Dev OTP: ${otp})`,
    });
  } catch (err) {
    console.error("send-otp error:", err);
    return res.status(500).json({ error: "Failed to send OTP." });
  }
});

// 2. VERIFY OTP & LOGIN / SIGNUP
app.post("/api/auth/verify-otp", async (req, res) => {
  try {
    const {
      phone,
      otp,
      mode,
      name,
      role = "PASSENGER",
      autoNumber,
      vehicleRegNo,
      dlNumber,
    } = req.body;

    const cleanPhone = (phone || "").replace(/[^\d+]/g, "").trim();
    const cleanOtp = (otp || "").replace(/\D/g, "").trim();

    const otpRow = await pool.query(
      "SELECT * FROM otps WHERE phone = $1 AND otp_code = $2 AND expires_at > NOW()",
      [cleanPhone, cleanOtp]
    );

    if (otpRow.rows.length === 0) {
      return res.status(400).json({ error: "Invalid or expired OTP." });
    }

    await pool.query("DELETE FROM otps WHERE phone = $1", [cleanPhone]);

    if (mode === "SIGNUP") {
      const exists = await pool.query("SELECT id FROM users WHERE phone = $1", [cleanPhone]);
      if (exists.rows.length > 0) {
        return res.status(409).json({
          error: "This mobile number is already registered.",
        });
      }

      const registrationId = generateRegId(role);
      const userResult = await pool.query(
        `INSERT INTO users (name, phone, role, registration_id)
         VALUES ($1, $2, $3, $4)
         RETURNING id, name, phone, role, registration_id`,
        [(name || "User").trim(), cleanPhone, role, registrationId]
      );
      const user = userResult.rows[0];

      let driver = null;
      if (role === "DRIVER") {
        const dRes = await pool.query(
          `INSERT INTO drivers (user_id, name, phone, auto_number, vehicle_reg_no, dl_number, registration_id, status)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'PENDING')
           RETURNING *`,
          [
            user.id,
            (name || "Driver").trim(),
            cleanPhone,
            autoNumber || "",
            vehicleRegNo || "",
            dlNumber || "",
            registrationId,
          ]
        );
        driver = dRes.rows[0];
      }

      return res.status(201).json({ user, driver });
    }

    const userRes = await pool.query(
      "SELECT id, name, phone, role, registration_id FROM users WHERE phone = $1",
      [cleanPhone]
    );
    if (userRes.rows.length === 0) {
      return res.status(404).json({ error: "Account not found." });
    }

    const user = userRes.rows[0];
    let driver = null;
    if (user.role === "DRIVER") {
      const dRes = await pool.query("SELECT * FROM drivers WHERE user_id = $1", [user.id]);
      driver = dRes.rows[0] || null;
    }

    return res.json({ user, driver });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({ error: "An account already exists with this mobile number." });
    }
    console.error("verify-otp error:", err);
    return res.status(500).json({ error: "OTP verification failed." });
  }
});

// 3. PREPAID AUTO STANDS
app.get("/api/stands", async (req, res) => {
  try {
    const q = (req.query.q || "").trim().toLowerCase();
    const result = await pool.query("SELECT * FROM auto_stands ORDER BY name ASC");
    const rows = q
      ? result.rows.filter(
          (s) =>
            (s.name && s.name.toLowerCase().includes(q)) ||
            (s.area && s.area.toLowerCase().includes(q))
        )
      : result.rows;
    res.json(rows);
  } catch (err) {
    console.error("stands error:", err);
    res.json([]);
  }
});

// 4. DRIVERS
app.get("/api/drivers/available", async (_req, res) => {
  try {
    const result = await pool.query(
      "SELECT * FROM drivers WHERE status = 'ACTIVE' ORDER BY is_available DESC, id DESC"
    );
    res.json(result.rows);
  } catch (err) {
    console.error("available drivers error:", err);
    res.json([]);
  }
});

app.get("/api/police/drivers", async (_req, res) => {
  try {
    const result = await pool.query("SELECT * FROM drivers ORDER BY id DESC");
    res.json(result.rows);
  } catch (err) {
    console.error("police drivers error:", err);
    res.status(500).json({ error: "Could not fetch drivers." });
  }
});

app.patch("/api/driver/:id/stand-location", async (req, res) => {
  try {
    const { id } = req.params;
    const { standName, lat, lng } = req.body;
    const result = await pool.query(
      `UPDATE drivers
       SET stand_name = $1,
           stand_lat = $2,
           stand_lng = $3,
           current_lat = $2,
           current_lng = $3,
           is_available = TRUE
       WHERE id = $4
       RETURNING *`,
      [standName, Number(lat), Number(lng), id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Driver not found." });
    }
    const updatedDriver = result.rows[0];
    io.emit("driver:stand_updated", updatedDriver);
    return res.json(updatedDriver);
  } catch (err) {
    console.error("stand-location error:", err);
    return res.status(500).json({ error: "Could not save auto stand location." });
  }
});

app.patch("/api/driver/:id/availability", async (req, res) => {
  try {
    const { id } = req.params;
    const { isAvailable } = req.body;
    const result = await pool.query(
      "UPDATE drivers SET is_available = $1 WHERE id = $2 RETURNING *",
      [Boolean(isAvailable), id]
    );
    if (result.rows.length === 0) {
      return res.status(404).json({ error: "Driver not found." });
    }
    res.json(result.rows[0]);
  } catch (err) {
    console.error("availability error:", err);
    res.status(500).json({ error: "Could not update availability." });
  }
});

// 5. FARE CALCULATION
function computeFare({ distanceKm = 0, waitingMins = 0, luggageKg = 0, passengerCount = 1 }) {
  const dist = Math.max(0, Number(distanceKm) || 0);
  const wait = Math.max(0, Number(waitingMins) || 0);
  const lug = Math.max(0, Number(luggageKg) || 0);
  const pax = Math.max(1, Number(passengerCount) || 1);

  const baseDistanceKm = 1.7;
  const baseFare = 36;
  const perKmRate = 12;
  const extraKm = Math.max(0, dist - baseDistanceKm);
  const extraKmFare = Number((extraKm * perKmRate).toFixed(2));
  const waitingFare = Number((wait * 1).toFixed(2));
  const luggageFare = lug > 15 ? Number(((lug - 15) * 2).toFixed(2)) : 0;
  const totalFare = Number((baseFare + extraKmFare + waitingFare + luggageFare).toFixed(2));
  const perPersonFare = Number((totalFare / pax).toFixed(2));

  return {
    distanceKm: Number(dist.toFixed(2)),
    baseDistanceKm,
    baseFare,
    perKmRate,
    extraKmFare,
    waitingFare,
    luggageFare,
    passengerCount: pax,
    perPersonFare,
    totalFare,
  };
}

app.post("/api/fare/calculate", (req, res) => {
  res.json(computeFare(req.body || {}));
});

// 6. TRIPS
app.post("/api/trips", async (req, res) => {
  try {
    const {
      passengerId,
      passengerName,
      passengerPhone,
      pickupName,
      pickupLat,
      pickupLng,
      dropName,
      dropLat,
      dropLng,
      distanceKm,
      waitingMins,
      luggageKg,
      passengerCount,
    } = req.body;

    const fare = computeFare({ distanceKm, waitingMins, luggageKg, passengerCount });
    const tripRef = `SMG-${Math.floor(100000 + Math.random() * 900000)}`;

    const result = await pool.query(
      `INSERT INTO trips (
         trip_ref, passenger_id, passenger_name, passenger_phone,
         pickup_name, pickup_lat, pickup_lng, drop_name, drop_lat, drop_lng,
         distance_km, waiting_mins, luggage_kg, passenger_count, total_fare, status
       ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,'REQUESTED')
       RETURNING *`,
      [
        tripRef,
        passengerId || null,
        passengerName,
        passengerPhone,
        pickupName,
        Number(pickupLat),
        Number(pickupLng),
        dropName,
        Number(dropLat),
        Number(dropLng),
        fare.distanceKm,
        Number(waitingMins) || 0,
        Number(luggageKg) || 0,
        fare.passengerCount,
        fare.totalFare,
      ]
    );

    const trip = result.rows[0];
    io.emit("trip:request", trip);
    res.status(201).json({ trip, fare });
  } catch (err) {
    console.error("create trip error:", err);
    res.status(500).json({ error: "Could not create booking." });
  }
});

app.get("/api/driver/:id/trips", async (req, res) => {
  try {
    const { id } = req.params;
    const result = await pool.query(
      "SELECT * FROM trips WHERE driver_id = $1 OR status = 'REQUESTED' ORDER BY id DESC LIMIT 50",
      [id]
    );
    res.json(result.rows);
  } catch (err) {
    console.error("driver trips error:", err);
    res.json([]);
  }
});

app.post("/api/trips/:id/accept", async (req, res) => {
  try {
    const { id } = req.params;
    const { driverId } = req.body;
    const dRes = await pool.query("SELECT * FROM drivers WHERE id = $1", [driverId]);
    if (dRes.rows.length === 0) return res.status(404).json({ error: "Driver not found." });
    const d = dRes.rows[0];

    const result = await pool.query(
      `UPDATE trips
       SET driver_id = $1, status = 'ACCEPTED'
       WHERE id = $2 AND status = 'REQUESTED'
       RETURNING *`,
      [driverId, id]
    );
    if (result.rows.length === 0) {
      return res.status(409).json({ error: "Trip already accepted or cancelled." });
    }
    const trip = {
      ...result.rows[0],
      driver_name: d.name,
      driver_phone: d.phone,
      auto_number: d.auto_number,
      vehicle_reg_no: d.vehicle_reg_no,
      qr_token: d.qr_token,
    };

    io.emit("trip:taken", { id: Number(id), driverId });
    io.to(trip.trip_ref).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    console.error("accept trip error:", err);
    res.status(500).json({ error: "Could not accept booking." });
  }
});

app.post("/api/trips/:id/reject", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/trips/:id/start", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE trips SET status = 'ONGOING' WHERE id = $1 RETURNING *",
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Trip not found." });
    const trip = result.rows[0];
    io.to(trip.trip_ref).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    console.error("start trip error:", err);
    res.status(500).json({ error: "Could not start trip." });
  }
});

app.post("/api/trips/:id/complete", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE trips SET status = 'COMPLETED' WHERE id = $1 RETURNING *",
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Trip not found." });
    const trip = result.rows[0];
    io.to(trip.trip_ref).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    console.error("complete trip error:", err);
    res.status(500).json({ error: "Could not complete trip." });
  }
});

app.post("/api/trips/:id/cancel", async (req, res) => {
  try {
    const result = await pool.query(
      "UPDATE trips SET status = 'CANCELLED' WHERE id = $1 RETURNING *",
      [req.params.id]
    );
    if (result.rows.length === 0) return res.status(404).json({ error: "Trip not found." });
    const trip = result.rows[0];
    io.emit("trip:cancelled", trip);
    io.to(trip.trip_ref).emit("trip:updated", trip);
    res.json({ trip });
  } catch (err) {
    console.error("cancel trip error:", err);
    res.status(500).json({ error: "Could not cancel trip." });
  }
});

// 7. COMPLAINTS
app.post("/api/complaints", async (req, res) => {
  try {
    const {
      driverId,
      tripId,
      passengerName,
      passengerPhone,
      category,
      description,
      source = "APP",
    } = req.body;
    const complaintRef = `CMP-${Math.floor(100000 + Math.random() * 900000)}`;
    const result = await pool.query(
      `INSERT INTO complaints (complaint_ref, driver_id, trip_id, passenger_name, passenger_phone, category, description, source)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING *`,
      [complaintRef, driverId || null, tripId || null, passengerName, passengerPhone, category, description, source]
    );
    res.status(201).json({ complaint: result.rows[0] });
  } catch (err) {
    console.error("complaint error:", err);
    res.status(500).json({ error: "Could not submit complaint." });
  }
});

// 8. SOCKET.IO
io.on("connection", (socket) => {
  socket.on("join:driver", (driverId) => {
    if (driverId) socket.join(`driver:${driverId}`);
  });

  socket.on("join:trip", (tripRef) => {
    if (tripRef) socket.join(tripRef);
  });

  socket.on("driver:location", async (payload) => {
    const { driverId, lat, lng, speedKmh, trafficLevel, tripRef } = payload || {};
    if (driverId && lat != null && lng != null) {
      try {
        await pool.query(
          "UPDATE drivers SET current_lat = $1, current_lng = $2 WHERE id = $3",
          [Number(lat), Number(lng), driverId]
        );
      } catch {
        // Ignore transient DB errors during high-frequency GPS updates
      }
    }
    if (tripRef) {
      io.to(tripRef).emit("driver:moved", { driverId, lat, lng, speedKmh, trafficLevel });
    }
    io.emit("driver:moved", { driverId, lat, lng, speedKmh, trafficLevel });
  });

  socket.on("passenger:location", ({ tripRef, lat, lng }) => {
    if (tripRef) {
      io.to(tripRef).emit("passenger:moved", { tripRef, lat, lng });
    }
  });

  socket.on("sos:alert", (alertData) => {
    io.emit("sos:alert", { ...alertData, time: new Date().toISOString() });
  });
});

const PORT = process.env.PORT || 5000;
server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
