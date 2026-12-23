/** Shared presentational components. */

import { Fragment, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import type { Job, Run, Status } from "./api";
import { formatDuration, isActive, jobSpans, splitLogLines, statusLabel, statusTitle } from "./format";

export function StatusBadge({ status }: { status: Status }) {
  return (
    <span className={`status st-${status}`}>
      <span className="dot" />
      {statusTitle(status)}
    </span>
  );
}

/** Live says whether the page is still receiving events for work in progress. */
export function Live({ connected }: { connected: boolean }) {
  return (
    <span className={`status muted small st-${connected ? "running" : "queued"}`}>
      <span className="dot" />
      {connected ? "Live" : "Reconnecting"}
    </span>
  );
}

export function PageHead({
  title,
  parents,
  children,
}: {
  title: string;
  parents?: { label: string; to: string }[];
  children?: React.ReactNode;
}) {
  return (
    <div className="page-head">
      {parents && (
        <nav className="crumbs" aria-label="Breadcrumb">
          {parents.map((p, i) => (
            <Fragment key={p.to}>
              {i > 0 && <span aria-hidden="true">/</span>}
              <Link to={p.to}>{p.label}</Link>
            </Fragment>
          ))}
        </nav>
      )}
      <h1>{title}</h1>
      <div className="spacer" />
      {children}
    </div>
  );
}

export function Facts({ items }: { items: [label: string, value: React.ReactNode][] }) {
  return (
    <dl className="facts">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Panel({
  title,
  actions,
  children,
  bodyless,
}: {
  title?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  /** bodyless drops the padded body wrapper, for panels holding a full-bleed table. */
  bodyless?: boolean;
}) {
  return (
    <section className="panel">
      {title && (
        <header className="panel-head">
          <h2>{title}</h2>
          <div className="spacer" />
          {actions}
        </header>
      )}
      {bodyless ? children : <div className="panel-body">{children}</div>}
    </section>
  );
}

export function Empty({
  title,
  children,
}: {
  title: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children}
    </div>
  );
}

export function ErrorBanner({ error }: { error: unknown }) {
  if (!error) return null;
  const message = error instanceof Error ? error.message : String(error);
  return (
    <div className="error-banner" role="alert">
      {message}
    </div>
  );
}

/* ---------- timeline ---------- */

/**
 * Timeline lists a run's jobs against the clock: where each bar starts and ends
 * is when that job did, so parallel work and the slow step are both visible.
 */
export function Timeline({ run, jobs }: { run: Run; jobs: Job[] }) {
  const live = isActive(run.status);
  const [now, setNow] = useState(Date.now);

  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [live]);

  const spans = jobSpans(jobs, live ? now : undefined);

  return (
    <div className="timeline">
      <div className="tl-axis" aria-hidden="true">
        <div>
          <span>0s</span>
          <span>{formatDuration(spans.total)}</span>
        </div>
      </div>
      {jobs.map((job) => {
        const span = spans.byName.get(job.name);
        return (
          <Link className="tl-row" key={job.id} to={`/runs/${job.run_id}/jobs/${job.id}`}>
            <span className={`tl-name st-${job.status}`} title={statusLabel(job.status)}>
              <span className="dot" />
              <span>
                <b>{job.name}</b>
                <small>{job.image ? `${job.stage}, in ${job.image}` : job.stage}</small>
              </span>
            </span>
            <span className="tl-track">
              {span && (
                <span
                  className={`tl-bar st-${job.status}`}
                  style={{ left: `${span.left}%`, width: `${span.width}%` }}
                />
              )}
            </span>
            <span className="tl-time">
              {job.status === "success" || job.status === "running"
                ? formatDuration(span?.ms ?? job.duration_ms)
                : statusTitle(job.status)}
              {job.attempts > 1 && <small>{job.attempts} tries</small>}
            </span>
          </Link>
        );
      })}
    </div>
  );
}

/* ---------- job graph ---------- */

const NODE_W = 176;
const NODE_H = 54;
const GAP_X = 56;
const GAP_Y = 14;
const PAD = 12;

/**
 * JobGraph draws the run's DAG as inline SVG.
 *
 * Layout comes from the server's topological layers: each layer is a column, and
 * jobs stack vertically within it. That is enough structure for CI graphs, which
 * are wide and shallow, and it avoids pulling in a graph-layout library for a
 * picture this regular. Edges are drawn as cubic curves between column edges so
 * crossings stay readable.
 */
export function JobGraph({
  layers,
  jobs,
  edges,
}: {
  layers: string[][];
  jobs: Job[];
  edges: { from: string; to: string; implicit: boolean }[];
}) {
  const byName = new Map(jobs.map((j) => [j.name, j]));

  // Position every node up front so edges can be drawn from the same source.
  const pos = new Map<string, { x: number; y: number }>();
  layers.forEach((layer, col) => {
    layer.forEach((name, row) => {
      pos.set(name, {
        x: PAD + col * (NODE_W + GAP_X),
        y: PAD + row * (NODE_H + GAP_Y),
      });
    });
  });

  const tallest = Math.max(1, ...layers.map((l) => l.length));
  const width = PAD * 2 + layers.length * NODE_W + Math.max(0, layers.length - 1) * GAP_X;
  const height = PAD * 2 + tallest * NODE_H + Math.max(0, tallest - 1) * GAP_Y;

  if (layers.length === 0) {
    return <Empty title="No jobs to draw" />;
  }

  return (
    <div className="graph-wrap">
      <svg
        width={width}
        height={height}
        viewBox={`0 0 ${width} ${height}`}
        role="group"
        aria-label="Job dependency graph"
      >
        <defs>
          <marker
            id="arrow"
            viewBox="0 0 8 8"
            refX="7"
            refY="4"
            markerWidth="6"
            markerHeight="6"
            orient="auto-start-reverse"
          >
            <path d="M 0 1 L 7 4 L 0 7 z" fill="var(--rule-strong)" />
          </marker>
        </defs>

        {edges.map((edge, i) => {
          const from = pos.get(edge.from);
          const to = pos.get(edge.to);
          if (!from || !to) return null;
          const x1 = from.x + NODE_W;
          const y1 = from.y + NODE_H / 2;
          const x2 = to.x;
          const y2 = to.y + NODE_H / 2;
          const mid = (x2 - x1) / 2;
          return (
            <path
              key={`${edge.from}-${edge.to}-${i}`}
              className={`graph-edge${edge.implicit ? " implicit" : ""}`}
              d={`M ${x1} ${y1} C ${x1 + mid} ${y1}, ${x2 - mid} ${y2}, ${x2} ${y2}`}
              markerEnd="url(#arrow)"
            />
          );
        })}

        {layers.flatMap((layer) =>
          layer.map((name) => {
            const p = pos.get(name);
            if (!p) return null;
            const job = byName.get(name);
            const status = job?.status ?? "queued";
            const node = (
              <g className={`graph-node st-${status}`} transform={`translate(${p.x}, ${p.y})`}>
                <title>{name}</title>
                <rect width={NODE_W} height={NODE_H} rx={6} />
                <circle cx={17} cy={18.5} r={4.5} />
                <text className="graph-name" x={31} y={23}>
                  {name.length > 18 ? `${name.slice(0, 17)}…` : name}
                </text>
                <text x={31} y={42}>
                  {/* A job with no id belongs to a pipeline, not a run: it has a
                      stage but no outcome yet. */}
                  {!job?.id
                    ? job?.stage
                    : status === "success"
                      ? formatDuration(job.duration_ms)
                      : statusTitle(status)}
                </text>
              </g>
            );
            return job?.id ? (
              <Link
                key={name}
                to={`/runs/${job.run_id}/jobs/${job.id}`}
                aria-label={`${name}, ${statusLabel(status)}`}
              >
                {node}
              </Link>
            ) : (
              <Fragment key={name}>{node}</Fragment>
            );
          }),
        )}
      </svg>
    </div>
  );
}

/* ---------- log viewer ---------- */

/**
 * LogViewer renders captured output with line numbers, highlighting the command
 * echoes that mark the boundary between steps.
 *
 * It follows the tail while the job is running, but stops following as soon as
 * the reader scrolls up — pinning someone to the bottom while they are trying to
 * read an earlier failure is the classic mistake here.
 */
export function LogViewer({
  content,
  follow,
  empty,
}: {
  content: string;
  follow: boolean;
  empty?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const pinned = useRef(true);

  useEffect(() => {
    const el = ref.current;
    if (!el || !follow || !pinned.current) return;
    el.scrollTop = el.scrollHeight;
  }, [content, follow]);

  const onScroll = () => {
    const el = ref.current;
    if (!el) return;
    // A small tolerance keeps rounding from unpinning a view that is at the end.
    pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
  };

  const lines = splitLogLines(content);

  return (
    <div className="logs" ref={ref} onScroll={onScroll}>
      {lines.length === 0 ? (
        <div className="log-empty">{empty ?? "No output captured."}</div>
      ) : (
        lines.map((line) => (
          <div className="log-line" key={line.n}>
            <span className="log-num">{line.n}</span>
            <span className={`log-text${line.command ? " log-cmd" : ""}`}>{line.text || " "}</span>
          </div>
        ))
      )}
    </div>
  );
}

/* ---------- run times ---------- */

type DurationPoint = {
  run_id: number;
  duration_ms: number;
  status: Status;
  pipeline: string;
  number: number;
};

/** DurationBars compares recent run times. Pointing at a bar names its run. */
export function DurationBars({ points }: { points: DurationPoint[] }) {
  const [picked, setPicked] = useState<DurationPoint | null>(null);

  if (points.length === 0) {
    return <div className="muted">No finished runs yet.</div>;
  }
  const max = Math.max(...points.map((p) => p.duration_ms), 1);
  const describe = (p: DurationPoint) =>
    `${p.pipeline} #${p.number}: ${statusLabel(p.status)} in ${formatDuration(p.duration_ms)}`;

  return (
    <>
      <div className="bars" onMouseLeave={() => setPicked(null)}>
        {points.map((p) => (
          <Link
            key={p.run_id}
            to={`/runs/${p.run_id}`}
            className={`bar ${p.status}`}
            aria-label={describe(p)}
            onMouseEnter={() => setPicked(p)}
            onFocus={() => setPicked(p)}
            onBlur={() => setPicked(null)}
          >
            <span style={{ height: `${Math.max(4, (p.duration_ms / max) * 100)}%` }} />
          </Link>
        ))}
      </div>
      <p className="bar-note">
        {picked
          ? describe(picked)
          : points.length === 1
            ? "The last run"
            : `The last ${points.length} runs, newest on the right`}
      </p>
    </>
  );
}
