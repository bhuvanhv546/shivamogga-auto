import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Marker, Popup } from "react-leaflet";
import { API_URL, socket } from "../api";

export default function PoliceDashboard() {
  const [drivers, setDrivers] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [sosAlerts, setSosAlerts] = useState([]);
  const [selectedDriver, setSelectedDriver] = useState(null);
  const [selectedComplaint, setSelectedComplaint] = useState(null);
  const [zoomDoc, setZoomDoc] = useState(null);

  const isPdfDataUrl = (src) =>
    typeof src === "string" && src.startsWith("data:application/pdf");

  const loadData = () => {
    fetch(`${API_URL}/api/police/drivers`)
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data) ? data : [];
        setDrivers(list);
        setSelectedDriver((prev) =>
          prev ? list.find((d) => d.id === prev.id) || prev : null
        );
      })
      .catch(() => setDrivers([]));

    fetch(`${API_URL}/api/police/complaints`)
      .then((r) => r.json())
      .then((data) => setComplaints(Array.isArray(data) ? data : []))
      .catch(() => setComplaints([]));
  };

  useEffect(() => {
    loadData();
    socket.emit("join:police");
    socket.on("driver:new", loadData);
    socket.on("complaint:new", loadData);
    socket.on("sos:received", (alert) => setSosAlerts((prev) => [alert, ...prev]));
    socket.on("driver:moved", ({ driverId, lat, lng, speedKmh }) => {
      setDrivers((prev) =>
        prev.map((d) =>
          d.id === driverId ? { ...d, current_lat: lat, current_lng: lng, speed_kmh: speedKmh } : d
        )
      );
    });
    return () => {
      socket.off("driver:new");
      socket.off("complaint:new");
      socket.off("sos:received");
      socket.off("driver:moved");
    };
  }, []);

  const act = async (id, action) => {
    await fetch(`${API_URL}/api/police/drivers/${id}/${action}`, { method: "POST" });
    loadData();
  };

  const formatDate = (iso) => {
    if (!iso) return "Just now";
    try {
      return new Date(iso).toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return iso;
    }
  };

  const renderDocCard = (title, src) => (
    <div
      style={{
        background: "#1e293b",
        border: "1px solid #334155",
        borderRadius: 10,
        padding: 10,
        textAlign: "center",
      }}
    >
      <div style={{ fontSize: 12, color: "#fbbf24", fontWeight: 700, marginBottom: 8 }}>
        {title}
      </div>
      {!src ? (
        <div
          style={{
            height: 150,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: "#64748b",
            fontSize: 12,
            background: "#0f172a",
            borderRadius: 8,
          }}
        >
          No file uploaded
        </div>
      ) : isPdfDataUrl(src) ? (
        <div
          style={{
            height: 150,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            background: "#0f172a",
            borderRadius: 8,
            border: "1px solid #334155",
          }}
        >
          <span style={{ color: "#fbbf24", fontWeight: 700, fontSize: 15 }}>PDF Document</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button
              type="button"
              className="secondary"
              style={{ padding: "5px 10px", fontSize: 11 }}
              onClick={() => setZoomDoc({ title, src })}
            >
              Preview PDF
            </button>
            <a
              href={src}
              download={`${title.replace(/\s+/g, "_")}.pdf`}
              style={{
                background: "#f59e0b",
                color: "#0f172a",
                padding: "5px 10px",
                borderRadius: 6,
                fontSize: 11,
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Download
            </a>
          </div>
        </div>
      ) : (
        <img
          src={src}
          alt={title}
          onClick={() => setZoomDoc({ title, src })}
          title="Click to zoom"
          style={{
            width: "100%",
            height: 150,
            objectFit: "cover",
            borderRadius: 8,
            cursor: "pointer",
            background: "#0f172a",
          }}
        />
      )}
    </div>
  );

  return (
    <div className="container">
      {sosAlerts.length > 0 && (
        <div
          className="card"
          style={{ border: "2px solid #dc2626", background: "rgba(127, 29, 29, 0.85)" }}
        >
          <h3 style={{ marginTop: 0 }}>LIVE SOS EMERGENCY ALERTS</h3>
          {sosAlerts.map((a, i) => (
            <div key={i} style={{ marginBottom: 8 }}>
              <strong>{a.passengerName}</strong> ({a.passengerPhone}) — Trip: {a.tripRef} | Auto:{" "}
              {a.vehicleNo} | Location: {a.lat?.toFixed(4)}, {a.lng?.toFixed(4)}
            </div>
          ))}
        </div>
      )}

      <div className="card">
        <h3>Live GPS Monitoring of Auto Drivers (Shivamogga)</h3>
        <div className="map-box">
          <MapContainer
            center={[13.9299, 75.5681]}
            zoom={12}
            style={{ height: "100%", width: "100%" }}
          >
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {drivers
              .filter((d) => d.status === "ACTIVE")
              .map((d) => (
                <Marker key={d.id} position={[d.current_lat || 13.9299, d.current_lng || 75.5681]}>
                  <Popup>
                    <strong>{d.name}</strong>
                    <br />
                    {d.phone}
                    <br />
                    Speed: {d.speed_kmh || 0} km/h
                    <br />
                    {d.is_available ? "Available" : "Offline"}
                  </Popup>
                </Marker>
              ))}
          </MapContainer>
        </div>
      </div>

      <div className="card">
        <h3 style={{ marginTop: 0 }}>Driver Registration Approvals & Badge Control ({drivers.length})</h3>
        <p style={{ fontSize: 12, color: "#94a3b8", marginTop: 0 }}>
          Click on any driver&apos;s profile to inspect documents. Drivers with &gt;10 complaints are flagged for badge withdrawal.
        </p>
        {drivers.map((d) => {
          const isPhotoPdf = isPdfDataUrl(d.photo_url);
          const avatarSrc =
            !isPhotoPdf && d.photo_url
              ? d.photo_url
              : `https://api.dicebear.com/9.x/avataaars/svg?seed=${encodeURIComponent(d.name)}`;
          const cCount = Number(d.complaint_count) || 0;
          const overLimit = cCount > 10;

          return (
            <div
              key={d.id}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                borderBottom: "1px solid #334155",
                padding: "10px 0",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div
                onClick={() => setSelectedDriver(d)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 12,
                  minWidth: 260,
                  flex: 1,
                  cursor: "pointer",
                }}
              >
                <img
                  src={avatarSrc}
                  alt={d.name}
                  style={{
                    width: 56,
                    height: 56,
                    minWidth: 56,
                    minHeight: 56,
                    borderRadius: 10,
                    objectFit: "cover",
                    background: "#0f172a",
                    border: overLimit ? "2px solid #dc2626" : "1px solid #f59e0b",
                  }}
                />
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                  <div>
                    <strong style={{ fontSize: 14, color: "#f8fafc" }}>{d.name}</strong>{" "}
                    <span className={`badge ${d.status}`} style={{ marginLeft: 6 }}>
                      {d.status === "REJECTED" ? "BADGE WITHDRAWN / REJECTED" : d.status}
                    </span>
                    {d.complete_doc_pdf && (
                      <span
                        className="badge ACTIVE"
                        style={{ marginLeft: 6, background: "#0369a1", color: "#e0f2fe" }}
                      >
                        COMPLETE PDF
                      </span>
                    )}
                    {overLimit && (
                      <span
                        className="badge REJECTED"
                        style={{ marginLeft: 6, background: "#dc2626", color: "#fff" }}
                      >
                        ⚠ {cCount} COMPLAINTS (&gt;10)
                      </span>
                    )}
                  </div>
                  <div style={{ color: "#cbd5e1" }}>
                    Phone: <strong>{d.phone}</strong> · Complaints:{" "}
                    <strong style={{ color: overLimit ? "#f87171" : "#38bdf8" }}>{cCount}</strong>
                  </div>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  className="secondary"
                  style={{ padding: "6px 12px", fontSize: 12 }}
                  onClick={() => setSelectedDriver(d)}
                >
                  View Profile & Docs
                </button>
                {d.status !== "ACTIVE" && (
                  <button
                    className="success"
                    style={{ padding: "6px 12px", fontSize: 12 }}
                    onClick={() => act(d.id, "approve")}
                  >
                    Approve & Generate QR
                  </button>
                )}
                {d.status !== "REJECTED" && (
                  <button
                    className="danger"
                    style={{ padding: "6px 12px", fontSize: 12 }}
                    onClick={() => act(d.id, "reject")}
                  >
                    {d.status === "ACTIVE" ? "Withdraw Badge / Reject" : "Reject"}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Readable Passenger & QR Complaints Section */}
      <div className="card">
        <h3 style={{ marginTop: 0 }}>Passenger & QR Complaints ({complaints.length})</h3>
        {complaints.length === 0 ? (
          <p style={{ color: "#cbd5e1" }}>No complaints yet.</p>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {complaints.map((c) => (
              <div
                key={c.id}
                onClick={() => setSelectedComplaint(c)}
                style={{
                  background: "#1e293b",
                  border: "1px solid #334155",
                  borderLeft: "4px solid #f59e0b",
                  borderRadius: 10,
                  padding: "14px 16px",
                  cursor: "pointer",
                }}
              >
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
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <strong style={{ color: "#fbbf24", fontSize: 15 }}>{c.complaint_ref}</strong>
                    <span
                      className="badge"
                      style={{ background: "#0369a1", color: "#e0f2fe", fontSize: 11 }}
                    >
                      {c.source || "APP"}
                    </span>
                    <strong style={{ color: "#f8fafc", fontSize: 14 }}>{c.category}</strong>
                  </div>
                  <button
                    type="button"
                    className="secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedComplaint(c);
                    }}
                  >
                    Read Full Complaint
                  </button>
                </div>

                <div
                  style={{
                    color: "#f1f5f9",
                    fontSize: 14,
                    lineHeight: 1.6,
                    background: "#0f172a",
                    padding: "10px 12px",
                    borderRadius: 8,
                    marginBottom: 8,
                    whiteSpace: "pre-wrap",
                  }}
                >
                  {c.description || "No description provided."}
                </div>

                <div style={{ fontSize: 12, color: "#cbd5e1", display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <span>
                    <strong>Driver:</strong> {c.driver_name || "Unassigned"}{" "}
                    {c.auto_number ? `(${c.auto_number})` : ""}
                  </span>
                  <span>
                    <strong>Passenger:</strong> {c.passenger_name || "Anonymous"}{" "}
                    {c.passenger_phone ? `(${c.passenger_phone})` : ""}
                  </span>
                  <span>
                    <strong>Time:</strong> {formatDate(c.created_at)}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Full Complaint Reader Modal */}
      {selectedComplaint && (
        <div
          onClick={() => setSelectedComplaint(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9998,
            padding: 16,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 600, width: "100%", border: "1px solid #f59e0b" }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <h3 style={{ margin: 0, color: "#fbbf24" }}>
                Complaint Details — {selectedComplaint.complaint_ref}
              </h3>
              <button className="secondary" onClick={() => setSelectedComplaint(null)}>
                Close
              </button>
            </div>

            <div style={{ fontSize: 14, lineHeight: 1.8, color: "#e2e8f0", marginBottom: 12 }}>
              <div><strong>Category:</strong> {selectedComplaint.category}</div>
              <div><strong>Source:</strong> {selectedComplaint.source || "APP"}</div>
              <div><strong>Date & Time:</strong> {formatDate(selectedComplaint.created_at)}</div>
              <div>
                <strong>Reported Driver:</strong> {selectedComplaint.driver_name || "Unassigned"}{" "}
                {selectedComplaint.auto_number ? `(${selectedComplaint.auto_number})` : ""}
              </div>
              <div>
                <strong>Passenger:</strong> {selectedComplaint.passenger_name || "Anonymous"}{" "}
                {selectedComplaint.passenger_phone ? `(${selectedComplaint.passenger_phone})` : ""}
              </div>
            </div>

            <label style={{ color: "#fbbf24", fontWeight: 700 }}>Full Complaint Message</label>
            <div
              style={{
                background: "#0f172a",
                border: "1px solid #334155",
                borderRadius: 8,
                padding: 14,
                fontSize: 15,
                lineHeight: 1.7,
                color: "#f8fafc",
                whiteSpace: "pre-wrap",
                marginTop: 6,
              }}
            >
              {selectedComplaint.description || "No description provided."}
            </div>

            <div style={{ marginTop: 16, display: "flex", justifyContent: "flex-end", gap: 8 }}>
              {selectedComplaint.driver_id && (
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    act(selectedComplaint.driver_id, "reject");
                    setSelectedComplaint(null);
                  }}
                >
                  Withdraw Driver Badge / Reject
                </button>
              )}
              <button className="secondary" onClick={() => setSelectedComplaint(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Driver Profile & Documents Modal */}
      {selectedDriver && (
        <div
          onClick={() => setSelectedDriver(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.8)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9998,
            padding: 16,
            overflowY: "auto",
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 820, width: "100%", maxHeight: "90vh", overflowY: "auto" }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                flexWrap: "wrap",
                gap: 8,
                marginBottom: 12,
              }}
            >
              <div>
                <h3 style={{ margin: 0, color: "#fbbf24" }}>
                  {selectedDriver.name}{" "}
                  <span className={`badge ${selectedDriver.status}`} style={{ marginLeft: 6 }}>
                    {selectedDriver.status === "REJECTED"
                      ? "BADGE WITHDRAWN / REJECTED"
                      : selectedDriver.status}
                  </span>
                </h3>
                <div style={{ fontSize: 13, color: "#cbd5e1", marginTop: 4 }}>
                  Phone: <strong>{selectedDriver.phone}</strong> · Complaints:{" "}
                  <strong
                    style={{
                      color: (Number(selectedDriver.complaint_count) || 0) > 10 ? "#f87171" : "#38bdf8",
                    }}
                  >
                    {selectedDriver.complaint_count || 0}
                  </strong>
                </div>
              </div>
              <button className="secondary" onClick={() => setSelectedDriver(null)}>
                Close
              </button>
            </div>

            {selectedDriver.complete_doc_pdf ? (
              <div style={{ marginBottom: 16 }}>
                {renderDocCard("Complete All-in-One Document PDF", selectedDriver.complete_doc_pdf)}
              </div>
            ) : (
              <div className="grid-2">
                {renderDocCard("Driver Passport Photo", selectedDriver.photo_url)}
                {renderDocCard("Auto Number / Plate", selectedDriver.auto_number_doc)}
                {renderDocCard("Vehicle Registration (RC)", selectedDriver.vehicle_reg_doc)}
                {renderDocCard("Driving Licence (DL)", selectedDriver.dl_doc)}
                {renderDocCard("Proof of Identity (Aadhaar / PAN)", selectedDriver.identity_proof_doc)}
                {renderDocCard("Police Verification Certificate", selectedDriver.police_verification_doc)}
                {renderDocCard("PSV Badge", selectedDriver.psv_badge_doc)}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, marginTop: 16, justifyContent: "flex-end" }}>
              {selectedDriver.status !== "ACTIVE" && (
                <button className="success" onClick={() => act(selectedDriver.id, "approve")}>
                  Approve & Generate QR
                </button>
              )}
              {selectedDriver.status !== "REJECTED" && (
                <button className="danger" onClick={() => act(selectedDriver.id, "reject")}>
                  {selectedDriver.status === "ACTIVE" ? "Withdraw Badge / Reject" : "Reject"}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {zoomDoc && (
        <div
          onClick={() => setZoomDoc(null)}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(0,0,0,0.92)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            zIndex: 9999,
            padding: 16,
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ textAlign: "center", maxWidth: 800, width: "100%" }}
          >
            <h3 style={{ marginTop: 0, color: "#fbbf24" }}>{zoomDoc.title}</h3>
            {isPdfDataUrl(zoomDoc.src) ? (
              <iframe
                src={zoomDoc.src}
                title={zoomDoc.title}
                style={{ width: "100%", height: "70vh", border: "none", borderRadius: 8, background: "#fff" }}
              />
            ) : (
              <img
                src={zoomDoc.src}
                alt={zoomDoc.title}
                style={{ maxWidth: "100%", maxHeight: "70vh", borderRadius: 10, objectFit: "contain" }}
              />
            )}
            <div style={{ marginTop: 12, display: "flex", gap: 8, justifyContent: "center" }}>
              <a
                href={zoomDoc.src}
                download={`${zoomDoc.title.replace(/\s+/g, "_")}`}
                style={{
                  background: "#f59e0b",
                  color: "#0f172a",
                  padding: "8px 16px",
                  borderRadius: 8,
                  fontWeight: 700,
                  textDecoration: "none",
                }}
              >
                Download File
              </a>
              <button className="secondary" onClick={() => setZoomDoc(null)}>
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
