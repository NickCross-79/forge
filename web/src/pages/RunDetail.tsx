import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api, downloadUrl } from "../api";
import {
  Empty,
  ErrorBanner,
  Facts,
  JobGraph,
  Live,
  PageHead,
  Panel,
  StatusBadge,
  Timeline,
} from "../components";
import { formatBytes, formatDuration, formatRelative, formatTimestamp, isActive } from "../format";
import { useEventStream, useFetch, useTitle } from "../hooks";

export default function RunDetail() {
  const { id } = useParams();
  const runId = Number(id);
  const [actionError, setActionError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  // A slow poll is the safety net; SSE below is what makes the page feel live.
  const { data, error, reload } = useFetch(() => api.run(runId), [runId], 8000);

  const run = data?.run;
  const jobs = data?.jobs ?? [];
  const artifacts = data?.artifacts ?? [];
  const live = run ? isActive(run.status) : false;

  useTitle(run ? `${run.pipeline_name} #${run.number}` : "Run");

  // Every transition on the server wakes this stream, and each wake re-reads the
  // run. That keeps one code path for rendering whether data arrived by poll or
  // by event.
  const onEvent = useCallback(() => reload(), [reload]);
  const { connected } = useEventStream(live ? `/runs/${runId}/events/stream` : null, onEvent, reload);

  const cancel = async () => {
    setBusy(true);
    setActionError(null);
    try {
      await api.cancelRun(runId);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const approve = async (name: string) => {
    setBusy(true);
    setActionError(null);
    try {
      await api.approveJob(runId, name);
      reload();
    } catch (err) {
      setActionError(err);
    } finally {
      setBusy(false);
    }
  };

  const awaiting = jobs.filter((j) => j.status === "awaiting_manual");
  const failed = jobs.filter((j) => j.status === "failed");

  return (
    <>
      <PageHead
        title={run ? `${run.pipeline_name} #${run.number}` : "…"}
        parents={[{ label: "Runs", to: "/runs" }]}
      >
        {live && <Live connected={connected} />}
        {live && (
          <button className="btn btn-danger" disabled={busy} onClick={() => void cancel()}>
            Cancel run
          </button>
        )}
      </PageHead>

      <div className="stack">
        <ErrorBanner error={error ?? actionError} />

        {awaiting.length > 0 && (
          <div className="notice">
            <span>
              {awaiting.length === 1
                ? `Job "${awaiting[0]!.name}" is waiting for approval.`
                : `${awaiting.length} jobs are waiting for approval.`}
            </span>
            <div className="spacer" />
            <div className="row">
              {awaiting.map((job) => (
                <button
                  key={job.id}
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => void approve(job.name)}
                >
                  Approve {job.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {run?.error && failed.length > 0 && (
          <div className="error-banner">
            <strong>{failed.length === 1 ? "One job failed" : `${failed.length} jobs failed`}</strong>
            <div>
              {failed.map((job) => (
                <div key={job.id}>
                  <Link className="link" to={`/runs/${runId}/jobs/${job.id}`}>
                    {job.name}
                  </Link>{" "}
                  {job.exit_code != null ? `exited with code ${job.exit_code}` : job.error}
                </div>
              ))}
            </div>
          </div>
        )}

        {run && (
          <Facts
            items={[
              ["Status", <StatusBadge status={run.status} />],
              ["Duration", formatDuration(run.duration_ms)],
              ["Started", formatRelative(run.started_at)],
              ["Started from", run.trigger],
              ["Files kept", artifacts.length > 0 ? `${artifacts.length} (${formatBytes(artifacts.reduce((sum, a) => sum + a.size, 0))})` : "None"],
            ]}
          />
        )}

        {run && (
          <Panel title="Jobs" bodyless>
            {jobs.length === 0 ? <Empty title="No jobs" /> : <Timeline run={run} jobs={jobs} />}
          </Panel>
        )}

        {data?.layers && data.layers.length > 0 && (
          <Panel title="Job graph" bodyless>
            <JobGraph layers={data.layers} jobs={jobs} edges={data.edges ?? []} />
          </Panel>
        )}

        {artifacts.length > 0 && (
          <Panel title="Artifacts" bodyless>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Job</th>
                    <th>Path</th>
                    <th>Size</th>
                    <th>SHA-256</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {artifacts.map((a) => (
                    <tr key={a.id}>
                      <td className="muted">{a.job_name}</td>
                      <td className="mono">{a.path}</td>
                      <td className="num">{formatBytes(a.size)}</td>
                      <td className="mono muted" title={a.sha256}>
                        {a.sha256.slice(0, 12)}
                      </td>
                      <td className="end">
                        <a className="btn btn-sm" href={downloadUrl(a.id)} download>
                          Download
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {run && (
          <Panel title="Details">
            <dl className="kv">
              <dt>Run ID</dt>
              <dd className="mono">{run.id}</dd>
              <dt>Pipeline</dt>
              <dd>
                <Link to={`/pipelines/${run.pipeline_id}`} className="link">
                  {run.pipeline_name}
                </Link>
              </dd>
              <dt>Created</dt>
              <dd>{formatTimestamp(run.created_at)}</dd>
              <dt>Started</dt>
              <dd>{formatTimestamp(run.started_at)}</dd>
              <dt>Finished</dt>
              <dd>{formatTimestamp(run.finished_at)}</dd>
              <dt>Workspace</dt>
              <dd className="mono muted">{run.work_dir}</dd>
            </dl>
          </Panel>
        )}
      </div>
    </>
  );
}
