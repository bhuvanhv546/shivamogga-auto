import { useState } from "react";
import { Routes, Route, useNavigate } from "react-router-dom";
import ThreeBackground from "./components/ThreeBackground.jsx";
import Login from "./components/Login.jsx";
import PassengerDashboard from "./components/PassengerDashboard.jsx";
import DriverDashboard from "./components/DriverDashboard.jsx";
import PoliceDashboard from "./components/PoliceDashboard.jsx";
import VerifyQR from "./components/VerifyQR.jsx";

export default function App() {
  const [session, setSession] = useState(() => {
    const saved = localStorage.getItem("shv_session");
    return saved ? JSON.parse(saved) : null;
  });
  const navigate = useNavigate();

  const handleLogin = (data) => {
    setSession(data);
    localStorage.setItem("shv_session", JSON.stringify(data));
    if (data.user.role === "passenger") navigate("/passenger");
    if (data.user.role === "driver") navigate("/driver");
    if (data.user.role === "police") navigate("/police");
  };

  const logout = () => {
    setSession(null);
    localStorage.removeItem("shv_session");
    navigate("/");
  };

  return (
    <div>
      <ThreeBackground />
      {session && (
        <div className="topbar no-print">
          <strong>Shivamogga Prepaid Auto — {session.user.role.toUpperCase()}</strong>
          <div>
            <span style={{ marginRight: 12 }}>{session.user.name}</span>
            <button className="secondary" onClick={logout}>Logout</button>
          </div>
        </div>
      )}
      <Routes>
        <Route path="/" element={<Login onLogin={handleLogin} />} />
        <Route path="/passenger" element={session?.user.role === "passenger" ? <PassengerDashboard user={session.user} /> : <Login onLogin={handleLogin} />} />
        <Route path="/driver" element={session?.user.role === "driver" ? <DriverDashboard user={session.user} driver={session.driver} /> : <Login onLogin={handleLogin} />} />
        <Route path="/police" element={session?.user.role === "police" ? <PoliceDashboard user={session.user} /> : <Login onLogin={handleLogin} />} />
        <Route path="/verify/:qrToken" element={<VerifyQR />} />
      </Routes>
    </div>
  );
}
