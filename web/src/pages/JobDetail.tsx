import { useState } from "react";
import { useParams } from "react-router-dom";
import { api, downloadUrl, type Stream } from "../api";
import { ErrorBanner, Facts, Live, LogViewer, PageHead, Panel, StatusBadge } from "../components";
import { formatBytes, formatDuration, formatTimestamp, isActive } from "../format";
import { useFetch, useLogStream, useTitle } from "../hooks";

export default function JobDetail() {
  const { runId, jobId } = useParams();
  const id = Number(jobId);
  const [stream, setStream] = useState<Stream>("stdout");

  const { data, error } = useFetch(() => api.job(id), [id], 5000);
  const job = data?.job;
  const live = job ? isActive(job.status) : false;

  useTitle(job ? `${job.name} · job` : "Job");

  // A finished job's output is fetched once; a running job's is streamed.
  const stored = useFetch(() => api.jobLogs(id, stream), [id, stream], live ? undefined : 0);
  const storedContent = stored.data?.logs?.map((l) => l.content).join("") ?? "";
  const { content, connected } = useLogStream(id, stream, live, storedContent);

  const attempts = data?.attempts ?? [];
  const artifacts = data?.artifacts ?? [];
  const logRecords = data?.logs ?? [];

  const bytesFor = (s: Stream) => {
    // The log record's byte count is written when the stream closes, so during a
    // run it reads zero. For the stream being watched, the streamed text is the
    // better answer.
    if (live && s === stream && content.length > 0) {
      return new TextEncoder().encode(content).length;
    }
    return logRecords.filter((r) => r.stream === s).reduce((sum, r) => sum + r.bytes, 0);
  };
  const truncated = logRecords.some((r) => r.stream === stream && r.truncated);

  return (
    <>
      <PageHead
        title={job?.name ?? "…"}
        parents={[
          { label: "Runs", to: "/runs" },
          { label: `Run ${runId}`, to: `/runs/${runId}` },
        ]}
      >
        {live && <Live connected={connected} />}
      </PageHead>

      <div className="stack">
        <ErrorBanner error={error} />

        {job?.error && (
          <div className="error-banner">
            <strong>Job failed</strong>
            <div style={{ marginTop: 4 }}>{job.error}</div>
          </div>
        )}

        {job && (
          <Facts
            items={[
              ["Status", <StatusBadge status={job.status} />],
              ["Duration", formatDuration(job.duration_ms)],
              ["Attempts", `${job.attempts} of ${job.max_attempts}`],
              ["Exit code", job.exit_code ?? "—"],
              ["Stage", job.stage],
            ]}
          />
        )}

        <Panel bodyless>
          <div className="tabs">
            <button
              className={`tab${stream === "stdout" ? " active" : ""}`}
              onClick={() => setStream("stdout")}
            >
              stdout
              <span>{formatBytes(bytesFor("stdout"))}</span>
            </button>
            <button
              className={`tab${stream === "stderr" ? " active" : ""}`}
              onClick={() => setStream("stderr")}
            >
              stderr
              <span>{formatBytes(bytesFor("stderr"))}</span>
            </button>
          </div>
          <>
            {truncated && (
              <div className="panel-foot" style={{ borderTop: 0 }}>
                This stream hit the configured size limit and was truncated.
              </div>
            )}
            <LogViewer
              content={content}
              follow={live}
              empty={live ? "Waiting for output…" : "Nothing was printed here."}
            />
          </>
        </Panel>

        {attempts.length > 1 && (
          <Panel title="Attempts" bodyless>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Status</th>
                    <th>Duration</th>
                    <th>Exit</th>
                    <th>Started</th>
                    <th>Error</th>
                  </tr>
                </thead>
                <tbody>
                  {attempts.map((a) => (
                    <tr key={a.id}>
                      <td className="num">{a.number}</td>
                      <td>
                        <StatusBadge status={a.status} />
                      </td>
                      <td className="num">{formatDuration(a.duration_ms)}</td>
                      <td className="num">{a.exit_code ?? "—"}</td>
                      <td className="muted">{formatTimestamp(a.started_at)}</td>
                      <td className="muted">{a.error || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        )}

        {artifacts.length > 0 && (
          <Panel title="Artifacts from this job" bodyless>
            <div className="table-scroll">
              <table className="table">
                <thead>
                  <tr>
                    <th>Path</th>
                    <th>Size</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {artifacts.map((a) => (
                    <tr key={a.id}>
                      <td className="mono">{a.path}</td>
                      <td className="num">{formatBytes(a.size)}</td>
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

        {job && (
          <Panel title="Details">
            <dl className="kv">
              <dt>Executor</dt>
              <dd>
                {job.executor}
                {job.image && <span className="mono muted"> {job.image}</span>}
              </dd>
              <dt>Depends on</dt>
              <dd>{job.needs.length > 0 ? job.needs.join(", ") : "Nothing"}</dd>
              <dt>Allow failure</dt>
              <dd>{job.allow_failure ? "Yes" : "No"}</dd>
              <dt>Manual</dt>
              <dd>{job.manual ? "Yes" : "No"}</dd>
              <dt>Started</dt>
              <dd>{formatTimestamp(job.started_at)}</dd>
              <dt>Finished</dt>
              <dd>{formatTimestamp(job.finished_at)}</dd>
            </dl>
          </Panel>
        )}
      </div>
    </>
  );
}
