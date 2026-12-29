export default function ReceiptModal({ trip, onClose }) {
  if (!trip) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.65)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 }}>
      <div className="card" style={{ width: 420, maxWidth: "95%" }}>
        <h3 style={{ marginTop: 0, color: "#fbbf24" }}>Official Prepaid Auto Receipt</h3>
        <p><strong>Trip Ref:</strong> {trip.trip_ref}</p>
        <p><strong>Passenger:</strong> {trip.passenger_name} ({trip.passenger_phone})</p>
        <p><strong>Driver:</strong> {trip.driver_name} | {trip.auto_number || "Pending"}</p>
        <p><strong>Route:</strong> {trip.pickup_name} → {trip.drop_name}</p>
        <hr />
        <p>Base Fare (first 1.7 km): <strong>₹{trip.base_fare}</strong></p>
        <p>Additional Distance ({trip.distance_km} km): <strong>₹{trip.extra_km_fare}</strong></p>
        <p>Waiting ({trip.waiting_mins} mins): <strong>₹{trip.waiting_fare}</strong></p>
        <p>Luggage ({trip.luggage_kg} kg): <strong>₹{trip.luggage_fare}</strong></p>
        <p>Extra Passengers ({trip.passenger_count} total): <strong>₹{trip.extra_passenger_fare}</strong></p>
        <h3>Total Fare: ₹{trip.total_fare}</h3>
        <div className="no-print" style={{ display: "flex", gap: 8 }}>
          <button onClick={() => window.print()}>Print Receipt</button>
          <button className="secondary" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
