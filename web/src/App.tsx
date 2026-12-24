import { Link, NavLink, Navigate, Route, Routes } from "react-router-dom";
import { useFetch } from "./hooks";
import { api } from "./api";
import { pluralise } from "./format";
import Overview from "./pages/Overview";
import Pipelines from "./pages/Pipelines";
import PipelineDetail from "./pages/PipelineDetail";
import RunDetail from "./pages/RunDetail";
import JobDetail from "./pages/JobDetail";
import History from "./pages/History";
import Artifacts from "./pages/Artifacts";
import SettingsPage from "./pages/Settings";

const NAV = [
  { to: "/", label: "Overview", end: true },
  { to: "/pipelines", label: "Pipelines" },
  { to: "/runs", label: "Runs" },
  { to: "/artifacts", label: "Artifacts" },
  { to: "/settings", label: "Settings" },
];

export default function App() {
  // A slow poll of health is the cheapest way to show that the server is alive
  // and whether anything is running.
  const { data: health, error } = useFetch(() => api.health(), [], 5000);
  const activeRuns = health?.active_runs?.length ?? 0;

  return (
    <>
      <div className="band">
        <header className="wrap masthead">
          <Link className="brand" to="/">
            <span className="brand-mark">
              <svg viewBox="4 9 57 46" width="20" height="16" fill="currentColor" aria-hidden="true">
                <path d="M4 9h57c-1.2 10-9.5 15.5-22 15.5h-7V31h14v9.5H32.2c1 5.2 4.8 8 11.8 8.5v6H6v-6c8-.6 12-4.8 12-12.5V22H4z" />
              </svg>
            </span>
            Forge
          </Link>
          {error ? (
            <span className="status st-failed">
              <span className="dot" />
              Can’t reach Forge
            </span>
          ) : activeRuns > 0 ? (
            <Link className="status st-running" to="/runs">
              <span className="dot" />
              {pluralise(activeRuns, "run")} in progress
            </Link>
          ) : null}
        </header>
      </div>

      <nav className="nav" aria-label="Main">
        <div className="wrap">
          {NAV.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end}>
              {item.label}
            </NavLink>
          ))}
        </div>
      </nav>

      <main className="wrap">
        <Routes>
          <Route path="/" element={<Overview />} />
          <Route path="/pipelines" element={<Pipelines />} />
          <Route path="/pipelines/:id" element={<PipelineDetail />} />
          <Route path="/runs" element={<History />} />
          <Route path="/runs/:id" element={<RunDetail />} />
          <Route path="/runs/:runId/jobs/:jobId" element={<JobDetail />} />
          <Route path="/artifacts" element={<Artifacts />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </>
  );
}
