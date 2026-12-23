import { useEffect } from "react";
import { HashRouter, Link, NavLink, Navigate, Route, Routes, useLocation } from "react-router-dom";
import { DataProvider } from "./data";
import { useDataset } from "./dataContext";
import DriversPage from "./pages/DriversPage";
import DriverProfilePage from "./pages/DriverProfilePage";
import HomePage from "./pages/HomePage";
import RacesPage, { RaceDetail } from "./pages/RacesPage";
import SeasonsPage from "./pages/SeasonsPage";
import { latestSeason } from "./stats";

function ScrollToTop() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    if (new URLSearchParams(search).get("compare") === "1") return;
    window.scrollTo(0, 0);
  }, [pathname, search]);
  return null;
}

function LegacyRace() {
  const dataset = useDataset();
  const { pathname } = useLocation();
  const id = pathname.slice(1);
  if (dataset.racesById.has(id)) return <Navigate to={`/races/${id}`} replace />;
  return (
    <div className="state">
      Page not found. <Link to="/">Back home</Link>
    </div>
  );
}

function LatestSeason() {
  const dataset = useDataset();
  return <Navigate to={`/seasons/${latestSeason(dataset)}`} replace />;
}

function Shell() {
  const links = [
    ["/", "Home"],
    ["/races", "Races"],
    ["/drivers", "Drivers"],
    ["/seasons", "Seasons"],
  ];
  return (
    <div className="app">
      <ScrollToTop />
      <header className="topbar">
        <Link className="brand link" to="/">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}f1-car.svg`} alt="" />
          <span className="brand-lockup">
            <span className="brand-name">Parc Fermé</span>
            <span className="brand-speed" aria-hidden="true" />
          </span>
        </Link>
        <nav className="main-nav" aria-label="Sections">
          {links.map(([to, label]) => (
            <NavLink key={to} to={to} end={to === "/"} className={({ isActive }) => (isActive ? "nav-link active" : "nav-link")}>
              {label}
            </NavLink>
          ))}
        </nav>
      </header>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/races" element={<RacesPage />} />
        <Route path="/races/:id" element={<RaceDetail />} />
        <Route path="/drivers" element={<DriversPage />} />
        <Route path="/drivers/:driverId" element={<DriverProfilePage />} />
        <Route path="/seasons" element={<LatestSeason />} />
        <Route path="/seasons/:year" element={<SeasonsPage />} />
        <Route path="*" element={<LegacyRace />} />
      </Routes>
      <footer className="footer">Data from Jolpica-F1 via FastF1. Unofficial and not associated with Formula 1 companies.</footer>
    </div>
  );
}

export default function App() {
  return (
    <HashRouter>
      <DataProvider>
        <Shell />
      </DataProvider>
    </HashRouter>
  );
}
