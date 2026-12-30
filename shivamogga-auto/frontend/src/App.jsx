import { useEffect, useState } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Login from "./components/Login";
import PassengerDashboard from "./components/PassengerDashboard";
import DriverDashboard from "./components/DriverDashboard";
import PoliceDashboard from "./components/PoliceDashboard";
import VerifyQR from "./components/VerifyQR";

function loadSession() {
  try {
    const raw = localStorage.getItem("smg_session");
    return raw ? JSON.parse(raw) : null;
  } catch {
    localStorage.removeItem("smg_session");
    return null;
  }
}

export default function App() {
  const [session, setSession] = useState(loadSession);

  useEffect(() => {
    if (session) {
      localStorage.setItem("smg_session", JSON.stringify(session));
    } else {
      localStorage.removeItem("smg_session");
    }
  }, [session]);

  const handleLogin = (data) => {
    if (!data) return;
    const normalized = data.user
      ? { user: data.user, driver: data.driver || null }
      : { user: data, driver: data.driver || null };
    setSession(normalized);
  };

  const handleLogout = () => {
    setSession(null);
    localStorage.removeItem("smg_session");
  };

  const role = (session?.user?.role || "").toUpperCase();

  return (
    <Routes>
      <Route path="/verify/:token" element={<VerifyQR />} />

      <Route
        path="/login"
        element={
          session ? (
            <Navigate
              to={
                role === "DRIVER"
                  ? "/driver"
                  : role === "POLICE" || role === "ADMIN"
                  ? "/police"
                  : "/passenger"
              }
              replace
            />
          ) : (
            <Login onLogin={handleLogin} />
          )
        }
      />

      <Route
        path="/passenger"
        element={
          session ? (
            <PassengerDashboard
              user={session.user}
              session={session.user}
              onLogout={handleLogout}
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      <Route
        path="/driver"
        element={
          session ? (
            <DriverDashboard
              user={session.user}
              driver={session.driver}
              onLogout={handleLogout}
            />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      <Route
        path="/police"
        element={
          session ? (
            <PoliceDashboard user={session.user} onLogout={handleLogout} />
          ) : (
            <Navigate to="/login" replace />
          )
        }
      />

      <Route
        path="*"
        element={
          <Navigate
            to={
              !session
                ? "/login"
                : role === "DRIVER"
                ? "/driver"
                : role === "POLICE" || role === "ADMIN"
                ? "/police"
                : "/passenger"
            }
            replace
          />
        }
      />
    </Routes>
  );
}
