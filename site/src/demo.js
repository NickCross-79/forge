// The run on the homepage. It follows Forge's scheduling rules: a job starts
// once everything it needs has finished and a slot is free, in file order, and
// a failed or skipped job means the jobs that need it are skipped.
const JOBS = [
  { name: 'install', stage: 'install', needs: [], cmd: 'npm ci', time: 0.9 },
  { name: 'lint', stage: 'check', needs: ['install'], cmd: 'npm run lint', time: 0.7 },
  { name: 'test', stage: 'check', needs: ['install'], cmd: 'npm test', time: 1.6 },
  { name: 'typecheck', stage: 'check', needs: ['install'], cmd: 'npm run typecheck', time: 1.5 },
  { name: 'build', stage: 'build', needs: ['lint', 'test', 'typecheck'], cmd: 'npm run build', time: 1.2 },
  { name: 'package', stage: 'package', needs: ['build'], cmd: 'tar -czf web-app.tgz dist', time: 0.4 },
];
const SCALE = 6.5; // seconds across the whole chart, so faster runs look shorter

function schedule(slots, testsFail) {
  const done = {};
  const running = [];
  let waiting = [...JOBS];
  let now = 0;
  while (waiting.length || running.length) {
    for (const job of [...waiting]) {
      if (!job.needs.every((n) => done[n])) continue;
      const blocker = job.needs.find((n) => done[n].status !== 'success');
      if (blocker) {
        const why = done[blocker].status === 'failed' ? 'failed' : 'was skipped';
        done[job.name] = { ...job, start: now, end: now, status: 'skipped', detail: `dependency "${blocker}" ${why}` };
      } else if (running.length < slots) {
        running.push({ ...job, start: now, end: now + job.time });
      } else continue;
      waiting = waiting.filter((j) => j !== job);
    }
    if (!running.length) continue;
    running.sort((a, b) => a.end - b.end);
    const job = running.shift();
    now = job.end;
    const failed = testsFail && job.name === 'test';
    done[job.name] = { ...job, status: failed ? 'failed' : 'success', detail: failed ? 'job "test" failed: exit status 1' : '' };
  }
  return { jobs: JOBS.map((j) => done[j.name]), total: now };
}

const $ = (id) => document.getElementById(id);
const bars = $('bars');
const term = $('term');
const seconds = (s) => (s < 1 ? `${Math.round(s * 1000)}ms` : `${s.toFixed(1)}s`);

bars.innerHTML = `${JOBS.map((j) => `<div class="row" data-job="${j.name}"><span class="row-name">${j.name}<small>${j.needs.length ? `needs ${j.needs.join(', ')}` : 'starts first'}</small></span><span class="track"><span class="bar"></span><span class="took"></span></span></div>`).join('')}<div class="scale">${[0, 1, 2, 3, 4, 5, 6].map((t) => `<span style="left:${(t / SCALE) * 100}%">${t}s</span>`).join('')}</div>`;
const rows = Object.fromEntries([...bars.querySelectorAll('.row')].map((r) => [r.dataset.job, r]));

function line(text, kind) {
  const el = document.createElement('span');
  if (kind) el.className = kind;
  el.textContent = `${text}\n`;
  return el;
}

function summary({ jobs, total }) {
  const ok = jobs.every((j) => j.status === 'success');
  const mark = { success: '✔', failed: '✘', skipped: '–' };
  return [
    line(''),
    ...jobs.map((j) => line(`${mark[j.status]}  ${j.name.padEnd(11)}${j.status.padEnd(9)}${j.status === 'skipped' ? '–' : seconds(j.time)}`, `t-${j.status}`)),
    line(''),
    line(`${ok ? '✔' : '✘'} run ${ok ? 'success' : 'failed'} in ${total.toFixed(1)}s`, ok ? 't-success' : 't-failed'),
  ];
}

let frame;
function run(instant) {
  cancelAnimationFrame(frame);
  const slots = Number(document.querySelector('[name=jobs]:checked').value);
  const plan = schedule(slots, $('break').checked);
  const pending = plan.jobs.filter((j) => j.status !== 'skipped').sort((a, b) => a.start - b.start);
  term.replaceChildren(line(`$ forge run pipeline.yml -j ${slots}`, 't-cmd'), line(`${JOBS.length} job(s), concurrency ${slots}, isolated workspaces`), line(''));
  $('outcome').textContent = 'Running the pipeline…';

  const draw = (now) => {
    while (pending.length && pending[0].start <= now) {
      const j = pending.shift();
      term.append(line(`${j.name.padEnd(10)}│ $ ${j.cmd}`));
    }
    for (const j of plan.jobs) {
      const row = rows[j.name];
      const state = now < j.start || (j.status === 'skipped' && now < j.end) ? 'waiting' : now < j.end ? 'running' : j.status;
      row.dataset.state = state;
      const bar = row.querySelector('.bar');
      bar.style.left = `${(j.start / SCALE) * 100}%`;
      bar.style.width = `${(Math.max(0, Math.min(now, j.end) - j.start) / SCALE) * 100}%`;
      const took = row.querySelector('.took');
      took.style.left = `${(Math.min(Math.max(now, j.start), j.end) / SCALE) * 100}%`;
      took.textContent = { waiting: '', running: '', success: seconds(j.time), failed: 'failed', skipped: 'skipped' }[state];
    }
  };
  const finish = () => {
    draw(plan.total);
    term.append(...summary(plan));
    term.scrollTop = term.scrollHeight;
    const skipped = plan.jobs.filter((j) => j.status === 'skipped').length;
    $('outcome').textContent = skipped
      ? `The tests failed, so Forge skipped the ${skipped} jobs that depend on them.`
      : `With ${slots === 1 ? 'one job' : `up to ${slots} jobs`} at once, this takes ${plan.total.toFixed(1)} seconds.`;
  };
  if (instant) return finish();
  const began = performance.now();
  const tick = (t) => {
    const now = Math.max(0, (t - began) / 1000);
    if (now >= plan.total) return finish();
    draw(now);
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}

const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
$('run').addEventListener('click', () => run(still));
for (const input of document.querySelectorAll('#rig input')) input.addEventListener('change', () => run(still));
run(still);
