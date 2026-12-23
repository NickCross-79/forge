import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Empty, ErrorBanner, PageHead, Panel, StatusBadge } from "../components";
import { formatDuration, percent } from "../format";
import { useFetch, useTitle } from "../hooks";

export default function Pipelines() {
  useTitle("Pipelines");
  const navigate = useNavigate();
  const { data, error, loading, reload } = useFetch(() => api.pipelines(), [], 5000);
  const [starting, setStarting] = useState<number | null>(null);
  const [startError, setStartError] = useState<unknown>(null);

  const pipelines = data?.pipelines ?? [];

  const start = async (id: number) => {
    setStarting(id);
    setStartError(null);
    try {
      const { run } = await api.startRun(id, {});
      navigate(`/runs/${run.id}`);
    } catch (err) {
      setStartError(err);
    } finally {
      setStarting(null);
    }
  };

  return (
    <>
      <PageHead title="Pipelines">
        <button className="btn" onClick={reload}>
          Refresh
        </button>
      </PageHead>

      <div className="stack">
        <ErrorBanner error={error ?? startError} />

        <Panel bodyless>
          {pipelines.length === 0 ? (
            <Empty title={loading ? "Loading pipelines…" : "No pipelines registered"}>
              {!loading && (
                <p>
                  Forge learns about a pipeline the first time it runs one. Try{" "}
                  <code>forge run pipeline.yml</code>.
                </p>
              )}
            </Empty>
          ) : (
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Pipeline</th>
                    <th>Last run</th>
                    <th>Runs</th>
                    <th>Success rate</th>
                    <th>Average</th>
                    <th>Source</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pipelines.map((p) => {
                    const finished = p.stats.successes + p.stats.failures;
                    const rate = finished > 0 ? p.stats.successes / finished : 0;
                    return (
                      <tr key={p.id}>
                        <td>
                          <Link to={`/pipelines/${p.id}`} className="name">
                            {p.name}
                          </Link>
                          {p.description && (
                            <div className="muted">{p.description}</div>
                          )}
                        </td>
                        <td>
                          {p.stats.last_status ? (
                            p.stats.last_run_id ? (
                              <Link to={`/runs/${p.stats.last_run_id}`}>
                                <StatusBadge status={p.stats.last_status} />
                              </Link>
                            ) : (
                              <StatusBadge status={p.stats.last_status} />
                            )
                          ) : (
                            <span className="muted">Never run</span>
                          )}
                        </td>
                        <td className="num">{p.stats.runs}</td>
                        <td>
                          {finished > 0 ? (
                            <>
                              {percent(rate)}
                              <div className="meter">
                                <div
                                  className={rate < 0.8 ? "low" : ""}
                                  style={{ width: `${rate * 100}%` }}
                                />
                              </div>
                            </>
                          ) : (
                            <span className="muted">—</span>
                          )}
                        </td>
                        <td className="num">{formatDuration(p.stats.avg_duration_ms)}</td>
                        <td className="mono muted" title={p.source_path}>
                          {p.source_path || "—"}
                        </td>
                        <td className="end">
                          <button
                            className="btn btn-sm"
                            disabled={starting === p.id}
                            onClick={() => void start(p.id)}
                          >
                            {starting === p.id ? "Starting…" : "Run"}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </div>
    </>
  );
}
