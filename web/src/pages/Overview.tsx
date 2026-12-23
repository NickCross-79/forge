import { Link } from "react-router-dom";
import { api } from "../api";
import {
  DurationBars,
  Empty,
  ErrorBanner,
  PageHead,
  Panel,
  StatusBadge,
  Timeline,
} from "../components";
import { formatBytes, formatDuration, formatRelative, percent } from "../format";
import { useFetch, useTitle } from "../hooks";

export default function Overview() {
  useTitle("Overview");

  // The overview is a live board, so it polls; individual run pages use SSE for
  // anything finer-grained than this.
  const metrics = useFetch(() => api.metrics(), [], 3000);
  const recent = useFetch(() => api.runs({ limit: 8 }), [], 3000);

  const totals = metrics.data?.totals;
  const process = metrics.data?.process;
  const durations = metrics.data?.durations ?? [];
  const runs = recent.data?.runs ?? [];

  const latestId = runs[0]?.id;
  const latest = useFetch(
    async () => (latestId ? api.run(latestId) : undefined),
    [latestId],
    3000,
  );
  const latestRun = latest.data?.run;

  const executors = Object.entries(process?.executor_runs ?? {});

  return (
    <>
      <PageHead title="Overview" />

      <div className="stack">
        <ErrorBanner error={metrics.error} />

        {recent.data && runs.length === 0 && (
          <Panel bodyless>
            <Empty title="Nothing has run yet">
              <p>
                Start one from your project folder with <code>forge run pipeline.yml</code>.
              </p>
            </Empty>
          </Panel>
        )}

        {latestRun && (
          <Panel
            title={`Latest run: ${latestRun.pipeline_name} #${latestRun.number}`}
            bodyless
            actions={
              <>
                <StatusBadge status={latestRun.status} />
                <Link to={`/runs/${latestRun.id}`} className="btn btn-sm">
                  Open run
                </Link>
              </>
            }
          >
            <Timeline run={latestRun} jobs={latest.data?.jobs ?? []} />
          </Panel>
        )}

        {runs.length > 0 && (
          <div className="split">
            <Panel
              title="Recent runs"
              bodyless
              actions={
                <Link to="/runs" className="btn btn-sm">
                  View all
                </Link>
              }
            >
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Run</th>
                      <th>Status</th>
                      <th>Duration</th>
                      <th>Started</th>
                      <th>From</th>
                    </tr>
                  </thead>
                  <tbody>
                    {runs.map((run) => (
                      <tr key={run.id}>
                        <td>
                          <Link to={`/runs/${run.id}`} className="name">
                            {run.pipeline_name} #{run.number}
                          </Link>
                        </td>
                        <td>
                          <StatusBadge status={run.status} />
                        </td>
                        <td className="num">{formatDuration(run.duration_ms)}</td>
                        <td className="muted num">{formatRelative(run.started_at)}</td>
                        <td className="muted">{run.trigger}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>

            <div className="stack" style={{ padding: 0 }}>
              <Panel title="Run times">
                <DurationBars points={durations} />
                <dl className="kv ends" style={{ marginTop: 20 }}>
                  <dt>Average</dt>
                  <dd>{formatDuration(totals?.avg_run_duration_ms)}</dd>
                  <dt>Longest</dt>
                  <dd>{formatDuration(totals?.max_run_duration_ms)}</dd>
                  <dt>Passed</dt>
                  <dd>
                    {totals?.runs_succeeded ?? 0} of {totals?.runs_total ?? 0} (
                    {percent(totals?.success_rate)})
                  </dd>
                  <dt>Files kept</dt>
                  <dd>
                    {totals?.artifact_count ?? 0} ({formatBytes(totals?.artifact_bytes)})
                  </dd>
                </dl>
              </Panel>

              <Panel title="Since Forge started">
                <dl className="kv ends">
                  <dt>Up for</dt>
                  <dd>{formatDuration((process?.uptime_seconds ?? 0) * 1000)}</dd>
                  <dt>Jobs now</dt>
                  <dd>
                    {process?.active_jobs ?? 0} running, {process?.queued_jobs ?? 0} queued
                  </dd>
                  <dt>Jobs started</dt>
                  <dd>{process?.jobs_started ?? 0}</dd>
                  <dt>Retried</dt>
                  <dd>{process?.jobs_retried ?? 0}</dd>
                  <dt>Skipped</dt>
                  <dd>{process?.jobs_skipped ?? 0}</dd>
                  {executors.length > 0 && (
                    <>
                      <dt>Ran in</dt>
                      <dd>{executors.map(([name, count]) => `${name} ${count}`).join(", ")}</dd>
                    </>
                  )}
                </dl>
              </Panel>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
