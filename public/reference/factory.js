'use strict';
const $ = (q) => document.querySelector(q);
const $$ = (q) => [...document.querySelectorAll(q)];
const clamp = (x, min = 0, max = 1) => Math.min(max, Math.max(min, x));
const ease = (x) => x * x * (3 - 2 * x);
const escapeText = (s) => s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const swap = (el, value) => {
  if (el.textContent !== String(value)) el.textContent = value;
};
const write = (el, html) => {
  if (el.lastHTML !== html) {
    el.innerHTML = html;
    el.lastHTML = html;
  }
};
const dot = (text, color = 'green') => `<span class="dot ${color}">${text}</span>`;
const leadNames = ['Daifuku', 'Crumb', 'Matcha', 'Gyoza', 'Katsu'];
const leadRoles = [
  'Listens to users',
  'Pulls the weeds',
  'Leads, writes no code',
  'Asks for proof',
  'Works at night',
];
const factories = ['Outer loop', 'Slop patrol', 'Build loop', 'Proof lab', 'Night shift'];
const teams = [
  [0, 5, 6, 7, 8, 9, 10, 11],
  [1, 8, 10, 7, 5, 6],
  [2, 7, 9, 5, 11, 6, 8, 10, 4],
  [3, 11, 6, 8, 7, 5, 0, 9, 10, 1],
  [4, 0, 9, 7, 3, 6, 5],
];
const pairs = [
  [5, 6],
  [8, 10],
  [7, 9],
  [11, 6],
  [9, 5],
];
const repos = [
  ['poteto/how', '1.3k', 'Explain code before edits'],
  ['poteto/brainmaxxing', '603', 'Lessons that stick'],
  ['cursor/plugins', '28.3k', 'pstack, all her skills'],
  ['verification-skill', '373', 'A map of the whole app', 'poteto/verification-skill-example'],
  ['poteto/noodle', '1.2k', 'Agents from a terminal'],
];
const actions = [
  ['Reading Slack #bugs', 'Reading replies on X', 'Sorting new tickets'],
  ['Deleting old comments', 'Removing a stray timer', 'Adding a lint rule'],
  ['Splitting a big task', 'Restating the goal', 'Briefing a builder'],
  ['Opening the real app', 'Recording a clip', 'Trying to break it'],
  ['Checking the queue', 'Waiting for bedtime', 'Running the night shift'],
  ['Found a crash report', 'Grouping 6 complaints', 'Ranking what to fix'],
  ['Checking imports', 'Blocking useEffect', 'Removing dead code'],
  ['Fixing scroll jumps', 'Running the app', 'Opening a PR'],
  ['Clicking every button', 'Testing slow network', 'Recording a clip'],
  ['Opening a PR', 'Fixing a lost draft', 'Recording proof'],
];
const goals = [
  'Turn user feedback into fixes',
  'Keep the codebase clean',
  'Every PR comes with<br>a video proof',
  'Prove every change in the app',
  'Wake up to fixed bugs,<br>not bug reports',
];
const map = $('#map'),
  board = $('#board'),
  shade = $('#shade'),
  dialog = $('#dialog');
let t = 0,
  playing = true,
  auto = true,
  view = -1,
  overlay = '',
  created = false;
let manualGoal = '',
  zoomed = false,
  approvedAt = -10,
  modalTime = 0,
  baseTime = 0;
let pending = [1, 0, 3, 1, 1],
  model = null,
  prevFrame = 0;
const duration = 28.067;
const lights = '<div class="lights"><i></i><i></i><i></i></div>';
const months = ['Jun', 'Jul', 'Aug', 'Sep', 'Oct'];
const chart = () =>
  `<div class="chart">${months.map((m, i) => `<div><span>${['809', '1,784', '4,203', '5,648', '10,926'][i]}</span><i style="height:${[8, 18, 43, 58, 112][i]}px"></i>${m}</div>`).join('')}</div>`;
const label = (id, action) => `${bot(id, 23)}<span class="work-label" data-label="${action}"></span>`;
function factoryTile(i) {
  if (i === 4 && !created)
    return `<button class="card factory new" data-act="new"><span class="square">${icon('plus', 24)}</span><b>New factory</b><small>What should it do?</small></button>`;
  return `<button class="card factory ${i === 4 ? 'started' : ''}" data-act="board" data-id="${i}">
    <span class="title"><span class="square">${icon('grid')}</span><span><b>${factories[i]}</b><small>Factory · ${teams[i].length} agents</small></span>${icon('go', 18)}</span>
    <span class="crew">${teams[i].map((id) => bot(id, 20, 30)).join('')}</span>
    <span class="status" data-team="${i}"></span><span class="barline">${label([5, 8, 7, 11, 0][i], i + 5)}</span>
    <span class="counter"><b></b> ${['reports read today', 'lint rules live', 'merged today', 'clips recorded today', 'fixed tonight'][i]}</span></button>`;
}
function renderMap() {
  map.innerHTML = `<div class="map-label"><strong>Factory map</strong> <small>5 lead bots · ${created ? '44 agents · 5' : '37 agents · 4'} factories · 5 GitHub repos</small></div>
  <button id="pending" class="action" data-act="clear"></button>
  <div class="stats"><div><b>10,926</b><small>PRs merged in October</small></div><div><b>13x</b><small>more than in June</small></div><div><b>~0.5%</b><small>rolled back</small></div></div>
  <button id="owner" data-act="review"><span class="row"><img class="portrait" alt="" src="assets/profile.png"><span><strong>Lauren Tan</strong><small>Sets the goal,<br>has the last word</small></span></span><span id="owner-wait" class="dot amber"></span></button>
  ${chart()}
  <svg id="wires" width="1834" height="1000" aria-hidden="true"><path stroke="#494949" fill="none" d="M918 239V844M194.5 844V274Q194.5 262 207 262H1629Q1640.5 262 1640.5 274V844M556.5 262V844M1279.5 262V844"/></svg>
  ${[0, 1, 2, 4, 3].map((i) => `<i class="signal" style="color:${colors[i]}"></i>`).join('')}
  <div id="columns">${leadNames
    .map(
      (name, i) => `<div class="stack">
    <button class="card leader" data-id="${i}" data-act="lead">
      <span class="title">${bot(i, 40, 58)}<span><b>${name}</b><small>${leadRoles[i]}</small></span></span>
      <span class="status"><span class="pair">${pairs[i].map((k) => bot(k, 22)).join('')}</span>${i === 4 && !created ? 4 : teams[i].length} agents<span class="fill"></span><span data-count="${i}"></span></span>
      <span class="barline">${label(pairs[i][0], i)}</span>
    </button>${factoryTile(i)}
    <a class="card repo" href="https://github.com/${repos[i][3] || repos[i][0]}" rel="noopener" target="_blank">
      <span class="title"><span class="square">${icon('github', 36)}</span><span><b>${repos[i][0]}</b><small>GitHub · ★ ${repos[i][1]}</small></span></span>
      <span class="barline"><span class="dot">${repos[i][2]}</span></span></a>
    </div>`,
    )
    .join('')}</div>
    <div class="map-note"><span>Merged PRs and rollbacks: Lauren Tan, AI Engineer talk, Nov 2026</span><span>Reverts do not count bugs fixed later</span></div>`;
}
function updateMap(total) {
  const time = t % duration,
    counts = [7, 5, 7, 8, created ? 6 : 2];
  swap($('#pending'), total ? '•  ' + total + ' wait for a yes' : '✓ All approved');
  $('#pending').classList.toggle('clear', !total);
  swap($('#owner-wait'), total ? `Say yes to ${total} changes?` : 'Everything has a yes');
  $('#owner-wait').className = total ? 'dot amber' : 'dot green';
  $$('.signal').forEach((el, i) => {
    const end = [194, 556, 918, 1280, 1641][i],
      dx = end - 918,
      p = ((t * 0.39 + [0.237, 0.61, 0.98, 0.22, 0.001][i]) % 1) * (Math.abs(dx) + 46);
    const x = 918 + Math.sign(dx) * clamp(p - 23, 0, Math.abs(dx));
    const y = 239 + Math.min(23, p) + Math.max(0, p - 23 - Math.abs(dx));
    el.style.transform = `translate(${x - 4.5}px,${y - 3}px)`;
    el.style.opacity = clamp(Math.min(y - 239, 287 - y) * 0.15);
  });
  $$('.work-label').forEach((el) => {
    const n = +el.dataset.label,
      phase = t / 2.45 + [0.25, 0.51, 0.74, 0.09, 0.3, 0.19, 0.53, 0.75, 0.03, 0.08][n];
    swap(el, actions[n][n === 4 && created ? 2 : Math.floor(phase) % 3]);
    el.style.opacity = Math.min(1, (phase % 1) * 12, (1 - (phase % 1)) * 12);
  });
  $$('[data-count]').forEach((el, i) =>
    write(el, dot(counts[i]) + (pending[i] && (i === 2 || i === 3) ? ' ' + dot(1, 'amber') : '')),
  );
  $$('[data-team]').forEach((el, i) =>
    write(
      el,
      dot(counts[i] + ' working') +
        (pending[i] && i > 1 && i < 4
          ? dot(pending[i] + (pending[i] === 1 ? ' needs' : ' need') + ' a yes', 'amber')
          : ''),
    ),
  );
  const metrics = [
    216 + Math.floor(time * 0.92),
    167,
    337 + (model?.index === 2 ? model.merged - 337 : Math.min(11, Math.floor(time * 0.49))),
    403 + Math.floor(time * 0.74),
    model?.index === 4 ? model.merged : 6,
  ];
  $$('.counter b').forEach((el, i) => swap(el, metrics[i]));
}

// Times are seconds from opening the board. A ticket retains its DOM node across lanes.
const buildTitles = [
  'Faster chat switching',
  'Unread badge stuck at 1',
  'Remove stray timers',
  'Keep scroll position',
  'Draw visible messages',
  'Sidebar flickers',
  'Paste image in chat',
  'Cut launch by 100 ms',
  'Toast hides send',
  'Rename a bot',
  'Trim idle memory',
  'Search old chats',
  'Pin a conversation',
  'Retry failed uploads',
];
const nightTitles = [
  'Draft lost on reload',
  'Login loops on Safari',
  'Link opens twice',
  'Log out on every tab',
  'Paste drops new lines',
  'Blurry avatars on 4K',
  'Search forgets filter',
  'Two-step code expires',
  'Tooltip stays open',
  'Scrollbar jumps',
  'Sound plays twice',
  'Improve slow search',
  'Reconnect after sleep',
];
const teamRoles = [
  'Lead',
  'Explorer',
  'Builder 1',
  'Builder 2',
  'Builder 3',
  'App tester',
  'Reviewer',
  'Recorder',
  'Gatekeeper',
];
const duties = [
  'Splitting the work',
  'Reading the code',
  'Writing the fix',
  'Writing the fix',
  'Writing the fix',
  'Clicking through it',
  'Trying to break it',
  'Saving the clip',
  'Nothing waiting',
];
const nightRoles = ['Lead', 'Scout', 'Fixer 1', 'Fixer 2', 'App tester', 'Recorder', 'Gatekeeper'];
const nightDuties = [
  'Handing out bugs',
  'Reading #bugs',
  'Writing the fix',
  'Writing the fix',
  'Clicking through it',
  'Saving the clip',
  'Nothing waiting',
];
function createModel(index) {
  const night = index === 4,
    jobs = [];
  function add(id, title, person, at, work, proof, end, ask = false) {
    jobs.push({ id, title, person, at, work, proof, end, ask, approved: Infinity, lane: -1 });
  }
  if (!night) {
    ['Bot shape picker', 'Delete old theme API', 'New login screen']
      .slice(0, pending[index])
      .forEach((name, i) => add([5010, 5011, 5013][i], name, [0, 0, 1][i], -20, -19, -18, -3 + i, true));
    ['Ban barrel imports', 'Emoji picker focus', 'Type the routines', 'Prove list is steady'].forEach(
      (name, i) => add(5004 + i, name, i % 3, -20, -19, -18, -10 - i),
    );
  }
  // [arrival, start work, begin verification, finish, requires review]
  const times = night
    ? [
        [0.12, 0.86, 1.93, 3.19],
        [0.31, 1.25, 2.34, 3.32, true],
        [0.72, 1.59, 2.94, 4.05],
        [1.24, 2.23, 3.33, 4.17, true],
        [1.76, 3.02, 4.68, 6.13],
        [2.14, 3.42, 5.1, 6.78],
        [2.78, 4.76, 6.45, 8.2],
        [3.3, 5.54, 7.42, 9.25],
        [3.99, 6.71, 8.37, 10.2],
        [4.8, 7.71, 9.51, 11.3],
        [5.58, 8.59, 10.53, 12.61],
        [7.8, 9.4, 11, 13.1],
        [8.6, 10.7, 12, 13.8],
      ]
    : [
        [-8, -6, -0.71, 1.36, true],
        [-8, -6, -0.52, 2.24],
        [-7, -5, 0.91, 3.91, true],
        [-6, -1.1, 2.03, 5.27, true],
        [-5, -0.28, 2.94, 6.1],
        [-4, 1.23, 4.91, 7.6],
        [-3, 2.31, 5.98, 8.5],
        [-2, 3.44, 7.2, 9.6],
        [-1, 4.98, 8.4, 10.8],
        [1.32, 6.22, 9.6, 12.4],
        [2.48, 7.51, 10.8, 13.6],
        [3.56, 8.6, 11.9, 14.7],
        [5.85, 10.2, 13.2, 16],
        [6.8, 11.36, 14.4, 17.1],
      ];
  times.forEach((row, i) =>
    add(
      (night ? 6101 : 5015) + i,
      (night ? nightTitles : buildTitles)[i],
      night ? i % 2 : i === 0 ? 1 : i % 3,
      ...row,
    ),
  );
  const roles = night ? nightRoles : teamRoles;
  const members = (index === 2 ? [2, 7, 9, 5, 11, 3, 8, 6, 4] : teams[index]).map((id, i, arr) => [
    id,
    i === arr.length - 1 ? 'Gatekeeper' : roles[i] || 'Researcher',
    i === arr.length - 1 ? 'Nothing waiting' : (night ? nightDuties : duties)[i] || 'Reading feedback',
  ]);
  return { index, night, jobs, members, merged: night ? 0 : 338, review: 0 };
}
function worker(job, lane) {
  if (lane === 2)
    return [5015, 5018, 5020].includes(job.id) || model.night ? [3, 'App tester'] : [8, 'Reviewer'];
  return [[9, 5, 11][job.person], (model.night ? 'Fixer ' : 'Builder ') + (job.person + 1)];
}
function cardHTML(job, lane) {
  const [id, role] = worker(job, lane);
  const description = [
    model.night ? 'Just found' : 'Next up',
    'Writing the fix',
    role === 'Reviewer' ? 'Trying to break it' : 'Clicking through it',
    '',
    '✓ Merged, with proof',
  ][lane];
  return `<b>${job.title}</b><span class="task-meta">${bot(id, 24)}${role}<em>#${job.id}</em></span>
  <blockquote>${description}</blockquote>${lane === 1 || lane === 2 ? `<span class="progress"><i style="background:${colors[id]}"></i></span>` : ''}`;
}
function paintTasks(age, instant = false) {
  const lanes = [[], [], [], [], []],
    { jobs, night, index } = model;
  for (const j of jobs) {
    const k =
      age < j.at
        ? -1
        : age < j.work
          ? 0
          : age < j.proof
            ? 1
            : age < j.end
              ? 2
              : j.ask && age < j.approved
                ? 3
                : 4;
    if (k >= 0) lanes[k].push(j);
  }
  lanes[4].sort(
    (a, b) => Math.max(b.end, b.ask ? b.approved : 0) - Math.max(a.end, a.ask ? a.approved : 0) || a.id - b.id,
  );
  model.merged = lanes[4].length + (night ? 0 : 334);
  model.review = pending[index] = lanes[3].length;
  const counts = $$('.column-head span');
  lanes.forEach((list, lane) => {
    swap(counts[lane], lane === 4 ? model.merged : list.length);
    list.forEach((j, n) => {
      const x = 8 + 295.75 * lane,
        y = n * (lane === 3 ? 47 : 150);
      if (n > 3 && lane !== 3) {
        j.lane = lane;
        if (j.el) {
          j.el.remove();
          j.el = null;
        }
        return;
      }
      const fresh = !j.el,
        moved = j.lane !== lane;
      if (fresh) {
        j.el = document.createElement('button');
        j.el.dataset.act = 'task';
        j.el.dataset.id = j.id;
        $('#cards').append(j.el);
      }
      const el = j.el;
      if (moved || fresh) {
        el.className = 'task' + (lane === 3 ? ' approval' : lane === 4 ? ' merged' : '');
        el.innerHTML = cardHTML(j, lane);
        j.progress = el.querySelector('.progress i');
        el.setAttribute('aria-label', j.title + ' · ' + model.stages[lane]);
      }
      if (fresh || moved || y !== j.y) {
        const target = `translate3d(${x}px,${y}px,0)`;
        el.style.transform = target;
        el.style.zIndex = lane === 3 ? 5 + n : 1;
        if (!instant) {
          const flying = moved && !fresh,
            fromX = fresh ? x : j.x,
            fromY = fresh ? y + 45 : j.y;
          const from = `translate3d(${fromX}px,${fromY}px,0)`;
          const frames = [{ transform: from, opacity: fresh ? 0 : 1 }];
          if (flying)
            frames.push({
              offset: 0.46,
              transform: `translate3d(${fromX + (x - fromX) * 0.45}px,${(fromY + y) * 0.5 - 12}px,0) rotate(${j.id % 2 ? 1.5 : -1.4}deg) scale(1.035)`,
              boxShadow: '0 19px 38px #000b',
            });
          frames.push({ transform: target, opacity: 1 });
          el.getAnimations().forEach((anim) => anim.cancel());
          if (flying) el.style.zIndex = 30 + n;
          const animation = el.animate(frames, {
            duration: flying ? 430 : 300,
            easing: 'cubic-bezier(.33,.04,.24,1)',
            delay: flying && lane === 4 && j.lane === 3 ? n * 55 : 0,
            fill: 'backwards',
          });
          animation.onfinish = () => (el.style.zIndex = lane === 3 ? 5 + n : 1);
        }
        j.x = x;
        j.y = y;
        j.lane = lane;
      }
      if (j.progress) {
        const start = lane === 1 ? j.work : j.proof,
          end = lane === 1 ? j.proof : j.end;
        j.progress.style.transform = `scaleX(${clamp((age - start) / (end - start), 0.04, 1)})`;
      }
    });
  });
}
function enterBoard(index, age = 0, instant = false) {
  view = index;
  model = createModel(index);
  baseTime = t - age;
  approvedAt = -10;
  if (index === 4) created = true;
  const { night, members } = model;
  const stages = (model.stages = [
    night ? 'Found' : 'Planned',
    night ? 'Fixing' : 'Building',
    'Proving',
    'Needs you',
    'Merged',
  ]);
  board.className = 'pane' + (night ? ' night' : '');
  board.innerHTML = `<div class="topline"><button class="back" data-act="map">${icon('back', 20)}Factory map</button>${bot(index, 32, 48)}<h2>${factories[index]}</h2><span class="muted">Factory · ${members.length} agents</span><span class="fill"></span><div id="board-count"></div><button class="primary" id="approve" data-act="approve">Approve all</button></div>
  <aside><small>Goal</small><strong>${night && manualGoal ? escapeText(manualGoal) : goals[index]}</strong>
  <small>Memory</small><div id="memory"></div><small>Working here</small>
  <div id="team">${members.map(([id, role, desc], i) => `<button class="agent" data-act="worker" data-id="${i}">${bot(id, 26, 40)}<span><b>${role}</b><small>${desc}</small></span></button>`).join('')}</div></aside>
  <div id="lanes">${stages.map((name, i) => `<div class="lane ${i === 3 ? 'needs' : ''}"><div class="column-head"><b>${name}</b><span></span></div></div>`).join('')}<div id="cards"></div></div>
  <div class="desk-title">${icon('monitor')}<b>Computers</b><small>4 on, one per agent</small></div><div id="desks">${desktops(night)}</div>`;
  board.hidden = false;
  map.inert = true;
  if (!instant)
    board.animate(
      [
        { transform: 'scale(.75)', opacity: 0 },
        { transform: 'scale(1)', opacity: 1 },
      ],
      { duration: 320, easing: 'cubic-bezier(.17,.84,.2,1)' },
    );
  updateBoard(age, true);
}
function approve(id) {
  for (const job of model.jobs)
    if (job.lane === 3 && (id == null || job.id === id)) job.approved = t - baseTime;
  approvedAt = t;
  updateBoard(t - baseTime);
}
function updateBoard(age, instant = false) {
  paintTasks(age, instant);
  const { night, members, review } = model;
  const busy = night
    ? Math.min(6, Math.max(1, Math.floor(age * 4) + 2), 7 - review)
    : Math.max(1, members.length - (review > 1 ? 2 : 1));
  write(
    $('#board-count'),
    `<span>${leadNames[view]} runs it</span>${dot(busy + ' working')}${review ? dot(review + ' need you', 'amber') : ''}`,
  );
  const approved = t - approvedAt < 1.61;
  $('#approve').disabled = !review || approved;
  $('#approve').classList.toggle('approved', approved);
  swap($('#approve'), approved ? '✓ Approved' : 'Approve all');
  const rules = night
    ? ['Login changes wait for you', 'One bug, one PR', 'No video, no merge']
    : ['Say the goal back first', 'Subtract before you add', 'Prove it in the real app'];
  let extra = age > (night ? 3.06 : 3.15) ? (night ? 'Drafts live on disk' : 'Avoid useEffect') : '';
  if (extra) {
    rules.unshift(extra);
    if (!night) rules.pop();
  }
  write(
    $('#memory'),
    rules
      .map(
        (rule) =>
          `<div class="rule">${icon('check', 19)}${rule}${rule === extra ? '<span class="fill"></span><span class="green">New</span>' : ''}</div>`,
      )
      .join(''),
  );
  const guard = $('.agent:last-child');
  guard.classList.toggle('ask', !!review);
  swap(guard.querySelector('small'), review ? review + ' wait for your yes' : 'Nothing waiting');
  if (night) $$('.agent').forEach((a, i) => (a.style.opacity = clamp((age - i * 0.16) * 4, 0.05, 1)));
  updateScreens(age);
}
function showMap() {
  view = -1;
  board.hidden = true;
  map.inert = false;
  renderMap();
}

function desktops(night) {
  const labels = night
    ? ['#bugs', 'terminal', 'Katsu', 'Night shift']
    : ['Grok Bot app', 'message-list.tsx', 'proof.mp4', 'Merged by month'];
  const ids = night ? [0, 9, 4, 6] : [3, 5, 6, 2];
  const names = night
    ? ['Scout', 'Fixer 1', 'Katsu', 'Recorder']
    : ['App tester', 'Builder 2', 'Recorder', 'Matcha'];
  const jobs = night
    ? ['Reading #bugs', 'Writing the fix', 'Saying the goal back', 'Saving the clips']
    : ['Clicking it', 'Writing the fix', 'Saving the clip', 'Counting PRs'];
  const messages = `<span class="messages ${night ? 'nchat' : ''}"></span>`;
  const code = '<span class="code"></span>';
  const contents = night
    ? [
        '<b class="bug-head"></b><span class="bug-list"></span><span class="tiny-pointer">Scout</span>',
        code,
        messages,
        '<span class="bug-head"><small>While you sleep</small><span class="row"><b class="green"></b><small></small></span></span><span class="bug-list"></span>',
      ]
    : [
        `<span class="chat-rail">${[2, 0, 1, 3].map((id) => bot(id, 26)).join('')}</span>${messages}<span class="placeholder">Message Matcha</span><span class="tiny-pointer">App tester</span>`,
        code,
        `<span class="proof"><span class="proof-label"><b>Before</b><small></small></span><i style="width:75%"></i><i style="width:94%"></i><i style="width:60%"></i></span><span class="timeline"><i></i></span>`,
        `<span class="daily green"><b>0</b>PRs a day</span>${chart()}`,
      ];
  return labels
    .map(
      (
        label,
        i,
      ) => `<div class="desk"><button class="wallpaper" data-act="desk" data-id="${i}" title="${label}"><span class="screen"><span class="barlabel">${lights}${label}</span>${contents[i]}</span></button>
    <span class="desk-label">${bot(ids[i], 24)}<b>${names[i]}</b><small>${jobs[i]}</small></span></div>`,
    )
    .join('');
}
const terminal = [
  '$ pnpm lint',
  '✓ 167 rules, 0 errors',
  '$ pnpm test drafts',
  '✓ draft survives reload',
  '$ record-proof',
  '✓ saved proof.mp4, 0:12',
  '$ open-pr',
  '✓ PR #6101 is up',
];
const snippet = [
  '// only draw what you can see',
  'export function List({ all }) {',
  '  const view = useVisible(all)',
  '  return (',
  '    <List items={view}',
  '      keepScroll />',
  '  )',
  '}',
];
function updateScreens(age) {
  const { night, merged } = model;
  const lines = night ? terminal : snippet;
  const cycle = age % (night ? 10 : 8);
  const messages = night
    ? [
        'My goal, in my own words: a draft survives a reload',
        'Yes, go',
        'Fixed. Here is the video',
        'Merge it',
        'Merged. Next bug',
      ]
    : ['3 bugs are fixed', 'Show me the video', 'Here it is, 12 seconds', 'Ship it'];
  const n = night
    ? [0.8, 2.34, 3.81, 4.82, 6.05].filter((time) => time < cycle).length
    : Math.min(4, 2 + Math.floor(cycle / 1.35));
  const row = $('.messages');
  if (row.dataset.count !== String(n)) {
    row.dataset.count = n;
    row.innerHTML = messages
      .slice(0, n)
      .map((s, i) => `<span class="${i % 2 ? 'reply' : ''}">${s}</span>`)
      .join('');
    row.style.top = (night && n === 5 ? 8 : !night && n === 4 ? 10 : 46) + 'px';
  }
  const partial = lines.join('\n').slice(0, Math.floor(cycle * (night ? 32 : 42)));
  write(
    $('.code'),
    partial
      .split('\n')
      .map((s, i) => {
        const str = escapeText(s);
        if (night) return i % 2 ? `<i>${str}</i>` : str;
        if (i === 0) return `<span style="color:#757982">${str}</span>`;
        return str.replace(
          /(export function|const|return|List|useVisible|view|keepScroll)/g,
          (word) =>
            `<span style="color:${word === 'List' || word === 'useVisible' ? '#78b3ff' : word === 'view' ? '#ffb564' : '#c993fd'}">${word}</span>`,
        );
      })
      .join('\n'),
  );
  const cursor = $('.tiny-pointer');
  cursor.style.left = 170 + 34 * Math.sin(age * 3) + 'px';
  cursor.style.top = (night ? 94 + Math.min(3, Math.floor(age % 5)) * 26 : 131 - 41 * Math.cos(age * 2)) + 'px';
  if (!night) {
    let p = ((age + 0.48) % 5.85) / 5.85;
    $('.proof').classList.toggle('after', p > 0.5);
    swap($('.proof b'), p > 0.5 ? 'After' : 'Before');
    swap($('.proof small'), '● 0:' + String(Math.floor(p * 12 + 1)).padStart(2, '0'));
    $('.timeline i').style.left = p * 100 + '%';
    swap($('.daily b'), Math.round(352 * (1 - Math.pow(1 - clamp(age / 4.05), 3.5))));
    $$('#desks .screen .chart i').forEach(
      (bar, i) => (bar.style.transform = `scaleY(${clamp((age - 0.48 * i) / 1.29, 0.021, 1)})`),
    );
  } else {
    swap($('.bug-head'), 31 - merged + ' open bugs');
    const lists = $$('.bug-list');
    write(
      lists[0],
      ['Draft lost on reload', 'Link opens twice', 'Login loops', 'Log out on tabs', 'Paste drops lines']
        .map(
          (name, i) =>
            `<span class="row ${i === merged - 1 ? 'fixed' : ''}">${name}${i < merged ? '<span class="green">Fixed ✓</span>' : '<small>Open</small>'}</span>`,
        )
        .join(''),
    );
    swap($('.bug-head b'), merged + ' fixed');
    const minutes = (60 + Math.floor(age * 52)) % 720;
    swap(
      $('.bug-head .row small'),
      `${Math.floor(minutes / 60) || 12}:${String(minutes % 60).padStart(2, '0')} AM`,
    );
    write(
      lists[1],
      [
        'Draft lost',
        'Link opens twice',
        'Log out',
        'Login loops',
        'Paste fixed',
        'Blurry avatars',
        'Search filter',
      ]
        .slice(0, merged)
        .reverse()
        .map(
          (name, i) =>
            `<span class="row">${name}<span class="green">0:${12 + ((i + merged) % 3)} video</span></span>`,
        )
        .join(''),
    );
  }
  if (overlay === 'desk') {
    const desk = $('[data-act=desk][data-id="' + dialog.dataset.index + '"]');
    if (desk) write($('#mirror'), desk.innerHTML);
  }
}

const example = "/poteto-mode i'm going to bed. i want everything merged by morning";
function modal(type, title, body, mark = 'grid', kind = 'compact') {
  overlay = type;
  shade.hidden = dialog.hidden = false;
  dialog.className = kind;
  dialog.setAttribute('aria-labelledby', 'heading');
  dialog.innerHTML = `<div class="panel-heading">${icon(mark, kind ? 30 : 40)}<span id="heading">${title}</span>${!kind ? '' : `<button data-act="close" aria-label="Close">${icon('close', 24)}</button>`}</div>${body}`;
  dialog.animate(
    [
      { opacity: 0, transform: 'translate(-50%,-50%) scale(.96)' },
      { opacity: 1, transform: 'translate(-50%,-50%) scale(1)' },
    ],
    { duration: 180, easing: 'ease-out' },
  );
}
function closeModal() {
  dialog.hidden = shade.hidden = true;
  dialog.innerHTML = '';
  overlay = '';
}
function commandString(value) {
  return escapeText(value).replace(/^\/poteto-mode/, '<em>/poteto-mode</em>');
}
function newFactory(demo = false) {
  modal(
    'new',
    'What should this factory do?',
    `<form id="prompt">
    <span id="command" class="typing" ${demo ? '' : 'hidden'}></span>
    <input id="entry" aria-label="Factory goal" maxlength="120" placeholder="Describe the goal for your agents…" autocomplete="off" ${demo ? 'hidden' : ''}>
    <button class="primary" aria-label="Build factory" data-act="submit">${icon('send', 22)}</button>
  </form><div id="details"></div>`,
    'grok',
    '',
  );
  $('#prompt').onsubmit = (e) => {
    e.preventDefault();
    submitGoal();
  };
  if (!demo) $('#entry').focus();
}
function submitGoal() {
  const val = $('#entry').value.trim() || example;
  manualGoal = val === example ? '' : val;
  $('#command').hidden = false;
  $('#entry').hidden = true;
  $('#command').innerHTML = commandString(val);
  modalTime = performance.now();
  overlay = 'building';
  for (const a of $('#dialog').getAnimations()) a.finish();
  updateModal(1.76);
}
function updateModal(age) {
  if (auto) {
    write(
      $('#command'),
      commandString(example.slice(0, Math.floor(clamp((age - 0.19) / 1.52) * example.length))),
    );
  }
  if (age < 1.76) return;
  $('#prompt button').disabled = true;
  $('#command').classList.remove('typing');
  swap($('#heading'), age > 4.59 ? 'Your factory is ready' : 'Building your factory');
  if (age < 2.07) return;
  if (!$('#spec')) {
    const spec = [
      ['target', 'Goal', `<b>${manualGoal ? escapeText(manualGoal) : goals[4]}</b>`],
      [
        'roles',
        'Roles',
        `<div class="bots">${teams[4].map((id) => bot(id, 24, 36)).join('')}</div>7 agents, each with one job`,
      ],
      [
        'branch',
        'Workflow',
        `<div class="tags">${['Found', 'Fixing', 'Proving', 'Needs you', 'Merged'].map((stage, i) => `<span class="${i === 3 ? 'amber' : ''}">${stage}</span>`).join('')}</div>`,
      ],
      [
        'shield',
        'Checks',
        ['Passes 167 lint rules', 'Video proof on every fix']
          .map((s) => `<div class="rule">${icon('check', 18)}${s}</div>`)
          .join(''),
      ],
      [
        'lock',
        'Limits',
        ['Login changes wait for you', 'One bug, one PR']
          .map((s) => `<div class="rule">${icon('check', 18)}${s}</div>`)
          .join(''),
      ],
      ['github', 'Brain', '<div class="brain"><b>pstack</b><small>github.com/cursor/plugins</small></div>'],
    ];
    $('#details').innerHTML =
      `<div id="spec">${spec.map(([symbol, name, content]) => `<div class="spec-card"><div class="row">${icon(symbol, 20)}${name}<span class="green">${icon('check', 19)}</span></div><div>${content}</div></div>`).join('')}</div>
      <div class="endrow row"><small>Runs on Grok Bot with Lauren's own skills</small><button class="primary" disabled data-act="start">Start the factory</button></div>`;
    $('#details').animate(
      [
        { height: '0px', opacity: 0 },
        { height: '498px', opacity: 1 },
      ],
      { duration: 255, easing: 'ease-out' },
    );
  }
  $$('.spec-card').forEach((el, i) => {
    el.classList.toggle('live', age > 2.26 + i * 0.395);
    el.classList.toggle('set', age > 2.58 + i * 0.395);
  });
  $('[data-act=start]').disabled = age <= 4.59;
}
function item(action, id, title, sub, mark = 'grid') {
  return `<button class="item" data-act="${action}" data-id="${id}">${typeof mark === 'number' ? bot(mark, 28, 40) : icon(mark)}<b>${title}</b><small>${sub}</small></button>`;
}
function search() {
  modal(
    'search',
    'Search',
    '<input class="filter" aria-label="Search" placeholder="Search factories, agents and tasks…" autocomplete="off"><div id="results"></div>',
    'search',
  );
  const update = () => {
    const q = $('.filter').value.trim().toLowerCase();
    const all = factories
      .map((name, i) => ['board', i, name, 'Factory', i])
      .concat(leadNames.map((name, i) => ['lead', i, name, leadRoles[i], i]));
    if (view >= 0)
      for (const j of model.jobs)
        if (j.lane >= 0) all.push(['task', j.id, j.title, '#' + j.id, worker(j, j.lane)[0]]);
    $('#results').innerHTML =
      all
        .filter((entry) => entry.slice(2, 4).join(' ').toLowerCase().includes(q))
        .map((entry) => item(...entry))
        .join('') || '<div class="detail">No matches</div>';
  };
  $('.filter').oninput = update;
  update();
  $('.filter').focus();
}
function showPanel(name, id) {
  if (name === 'desk') {
    dialog.dataset.index = id;
    const desk = $$('.desk')[id];
    modal(
      'desk',
      desk.querySelector('.desk-label b').textContent + ' · ' + desk.querySelector('.barlabel').textContent,
      `<div id="mirror">${desk.querySelector('.wallpaper').innerHTML}</div>`,
      'monitor',
      'mirror',
    );
  } else if (name === 'lead') {
    modal(
      name,
      leadNames[id],
      `<div class="detail">${leadRoles[id]}</div><div class="row" style="gap:12px">${teams[id].map((k) => bot(k, 36, 55)).join('')}</div>${item('board', id, factories[id], 'Open factory', id)}`,
      'bot',
    );
  } else if (name === 'task') {
    const job = model.jobs.find((j) => j.id === id);
    if (!job) return;
    const [color, role] = worker(job, job.lane);
    modal(
      'task',
      job.title,
      `<small>#${id} · ${factories[view]}</small>
      <div class="detail">${bot(color, 30)} &nbsp; ${role} &nbsp; · &nbsp; ${model.stages[job.lane]}</div>
      ${item('desk', job.lane >= 2 ? 2 : 1, job.lane >= 2 ? 'Proof' : 'Workspace', 'View computer', 'monitor')}
      ${job.lane === 3 ? `<div class="endrow row"><small>Needs your approval</small><button class="primary" data-act="one" data-id="${id}">Approve</button></div>` : ''}`,
      'branch',
    );
  } else if (name === 'worker') {
    const [color, role, desc] = model.members[id];
    const list = model.jobs.filter((j) => j.lane >= 0 && worker(j, j.lane)[1] === role);
    modal(
      'worker',
      role,
      `<div class="detail">${bot(color, 36)} &nbsp; ${desc}</div>` +
        list.map((j) => item('task', j.id, j.title, model.stages[j.lane], color)).join(''),
      'bot',
    );
  } else if (name === 'agents' || name === 'flows') {
    const leads = name === 'agents';
    modal(
      name,
      leads ? 'Lead bots' : 'Workflows',
      factories
        .map((f, i) =>
          item(
            leads ? 'lead' : 'board',
            i,
            leads ? leadNames[i] : f,
            leads ? leadRoles[i] : leadNames[i] + ' runs it',
            i,
          ),
        )
        .join(''),
      leads ? 'bot' : 'branch',
    );
  } else if (name === 'repos') {
    modal(
      name,
      'GitHub repos',
      repos
        .map(
          ([repo, stars, desc, path]) =>
            `<a class="item" href="https://github.com/${path || repo}" target="_blank" rel="noopener">${icon('github', 30)}<b>${repo}</b><small>${desc}</small>${icon('go')}</a>`,
        )
        .join(''),
      'library',
    );
  } else if (name === 'memory') {
    modal(
      name,
      'Memory',
      view >= 0
        ? $('#memory').innerHTML
        : factories.map((f, i) => item('board', i, f, goals[i].replace('<br>', ' '), i)).join(''),
      'brain',
    );
  } else if (name === 'review') {
    modal(
      name,
      'Review changes',
      factories.map((f, i) => (pending[i] ? item('board', i, f, pending[i] + ' waiting', i) : '')).join('') ||
        '<div class="detail green">Everything has a yes</div>',
      'check',
    );
  } else {
    modal(
      name,
      name === 'about' ? 'About this demo' : 'Playback settings',
      `<div class="detail">Interactive reconstruction of a 28-second unofficial concept. All activity is simulated locally. No agents, repositories or services are connected.</div>
    ${item('restart', 0, 'Replay demo', 'R', 'replay')}${item('zoom', 0, zoomed ? 'Fit to window' : 'Zoom in', 'Z', 'zoom')}${item('full', 0, 'Toggle fullscreen', 'F', 'full')}
    <div class="detail">Space to pause or resume · ⌘K to search · Esc to close</div>`,
      'settings',
    );
  }
}

// Scripted clicks follow the reference. On an actual click control passes to the viewer.
const path = [
  [0, 1132, 802],
  [0.53, 1121, 798],
  [1.47, 1021, 728],
  [1.75, 1021, 728],
  [2.76, 1237, 701],
  [3.25, 1237, 701],
  [4.78, 1811, 133],
  [5.36, 1811, 133],
  [6.28, 1390, 336],
  [7.23, 160, 134],
  [7.76, 159, 134],
  [8.36, 1360, 651],
  [9.1, 1714, 717],
  [9.32, 1714, 717],
  [10.87, 1476, 549],
  [11.15, 1476, 549],
  [12.72, 1597, 844],
  [13.92, 1432, 933],
  [14.8, 1432, 933],
  [15.89, 1262, 700],
  [16.88, 1262, 700],
  [19.32, 1819, 134],
  [19.72, 1819, 134],
  [20.84, 1155, 540],
  [22.08, 178, 132],
  [22.56, 178, 132],
  [23.45, 1405, 460],
  [24.31, 1787, 131],
  [25.02, 1787, 131],
  [26.46, 1121, 398],
  [28.07, 1132, 802],
];
const clicks = [1.68, 5.04, 7.7, 9.3, 11.06, 14.76, 19.5, 22.47, 24.69];
function movePointer() {
  const k = path.findIndex((p) => p[0] > t);
  if (k < 1) return;
  const [a, x, y] = path[k - 1],
    [b, u, v] = path[k],
    p = ease((t - a) / (b - a));
  const press = clicks.some((c) => Math.abs(t - c) < 0.078);
  $('#pointer').style.transform =
    `translate(${x + p * (u - x)}px,${y + p * (v - y)}px) scale(${press ? 0.8 : 1})`;
}
function reset() {
  created = false;
  approvedAt = -10;
  manualGoal = '';
  model = null;
  pending = [1, 0, 3, 1, 1];
  baseTime = 0;
  closeModal();
  showMap();
}
function follow(prev, seek = false) {
  const cross = (moment) => prev < moment && t >= moment;
  if (cross(1.68)) enterBoard(2, t - 1.68, seek);
  if (cross(5.04)) {
    for (const j of model.jobs) if (j.ask && j.end < 3.36) j.approved = 3.36;
    approvedAt = 5.04;
  }
  if (cross(7.7)) {
    model.merged = 343;
    pending[2] = 2;
    showMap();
  }
  if (cross(9.3)) newFactory(true);
  if (t >= 9.3 && t < 14.76) updateModal(t - 9.3);
  if (cross(14.76)) {
    pending[1] = 1;
    closeModal();
    created = true;
    pending[4] = 0;
    renderMap();
    enterBoard(4, t - 14.76, seek);
  }
  if (cross(19.5)) {
    for (const j of model.jobs) if (j.ask && j.end < 4.74) j.approved = 4.74;
    approvedAt = 19.5;
  }
  if (cross(22.47)) {
    model.merged = 6;
    showMap();
    pending = [1, 1, 2, 1, 0];
  }
  if (cross(24.69)) clearAll();
  movePointer();
}
function clearAll() {
  pending.fill(0);
  $$('.factory:not(.new)').forEach((el, i) =>
    el.animate(
      [
        { boxShadow: '0 0 0 transparent' },
        { boxShadow: '0 0 30px #65c59855', borderColor: '#7cc79e' },
        { boxShadow: '0 10px 30px #0008' },
      ],
      { duration: 620, delay: i * 55 },
    ),
  );
}
function refresh(instant = false) {
  if (view >= 0) updateBoard(t - baseTime, instant);
  const total = pending.reduce((a, b) => a + b, 0);
  if (view === -1) updateMap(total);
  swap($('#working'), (created ? 37 : 31) + (Math.sin(t * 1.55) > 0.65 ? 1 : 0) + ' working');
  $('#waiting').className = total ? 'dot amber' : 'green';
  swap($('#waiting'), total ? total + ' need you' : '✓ All clear');
  const sec = clamp(Math.floor(t), 0, 28);
  swap($('#time'), auto ? '0:' + String(sec).padStart(2, '0') + ' / 0:28' : 'Explore');
  $('#seek').value = clamp(t, 0, 28);
  $('#pointer').hidden = !auto;
  write($('[data-act=play]'), icon(auto && playing ? 'pause' : 'play', 17));
}
function gotoTime(sec, play) {
  auto = true;
  playing = play;
  t = sec;
  reset();
  follow(-1, true);
  refresh(true);
  for (const a of $('#stage').getAnimations({ subtree: true })) {
    if (a.effect.getTiming().iterations !== Infinity) a.finish();
    else if (!play) a.pause();
  }
  prevFrame = performance.now();
}
function loop(now) {
  const dt = Math.max(0, Math.min((now - prevFrame) / 1000, 0.1));
  prevFrame = now;
  if (overlay === 'building') {
    updateModal(1.76 + (now - modalTime) / 1000);
    if (now - modalTime > 3000) overlay = 'ready';
  }
  if (playing && (!overlay || auto || overlay === 'desk')) {
    const prev = t;
    t += dt;
    if (auto && t >= duration) {
      reset();
      t = 0;
    }
    if (auto) follow(prev);
    refresh();
  }
  requestAnimationFrame(loop);
}
function resize() {
  const scale = zoomed ? Math.max(1, innerWidth / 1920) : Math.min(innerWidth / 1920, innerHeight / 1200);
  const s = $('#sizer');
  s.style.width = scale * 1920 + 'px';
  s.style.height = scale * 1200 + 'px';
  s.style.top = Math.max(0, (innerHeight - scale * 1200) / 2) + 'px';
  $('#stage').style.transform = `scale(${scale})`;
}
function takeControl() {
  if (!playing)
    for (const a of $('#stage').getAnimations({ subtree: true })) if (a.playState === 'paused') a.play();
  if (auto && overlay === 'new') {
    $('#entry').value = $('#command').textContent;
    $('#entry').hidden = false;
    $('#command').hidden = true;
    $('#prompt button').disabled = false;
    $('#details').innerHTML = '';
    swap($('#heading'), 'What should this factory do?');
  }
  auto = false;
  playing = true;
  $('#pointer').hidden = true;
}
function togglePlaying() {
  if (!auto) gotoTime(0, true);
  else {
    playing = !playing;
    for (const a of $('#stage').getAnimations({ subtree: true })) playing ? a.play() : a.pause();
    refresh();
  }
  showControls();
}
function act(name, id) {
  if (name === 'play') {
    togglePlaying();
    return;
  }
  if (name === 'restart') {
    gotoTime(0, true);
    showControls();
    return;
  }
  if (name === 'zoom' || name === 'full') {
    if (['settings', 'about'].includes(overlay)) closeModal();
    if (name === 'zoom') {
      zoomed = !zoomed;
      resize();
    } else if (document.fullscreenElement) document.exitFullscreen();
    else if (document.documentElement.requestFullscreen)
      document.documentElement.requestFullscreen().catch(() => {
        zoomed = !zoomed;
        resize();
      });
    return;
  }

  if (name === 'start') {
    closeModal();
    takeControl();
    enterBoard(4);
    return;
  }
  takeControl();
  if (name === 'submit') {
    submitGoal();
    return;
  }
  closeModal();
  switch (name) {
    case 'map':
      showMap();
      break;
    case 'board':
      enterBoard(id);
      break;
    case 'new':
      newFactory();
      break;
    case 'clear':
      clearAll();
      break;
    case 'approve':
      approve();
      break;
    case 'one':
      approve(id);
      break;
    case 'close':
      break;
    case 'search':
      search();
      break;
    default:
      showPanel(name, id);
  }
  refresh();
}
let hideTimer;
function showControls() {
  $('#transport').classList.add('on');
  clearTimeout(hideTimer);
  hideTimer = setTimeout(() => $('#transport').classList.remove('on'), 1900);
}
document.addEventListener('pointerdown', (event) => {
  if (auto && overlay === 'new' && event.target.closest('#prompt') && !event.target.closest('button')) {
    takeControl();
    $('#entry').focus();
  }
});
document.addEventListener('click', (event) => {
  if (event.target === shade) {
    act('close');
    return;
  }
  const button = event.target.closest('[data-act]');
  if (!button) return;
  event.preventDefault();
  act(button.dataset.act, Number(button.dataset.id));
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (overlay) act('close');
    else if (view >= 0) act('map');
    return;
  }
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    act('search');
    return;
  }
  if (e.target.matches('input:not([type=range])') || e.altKey || e.metaKey || e.ctrlKey) return;
  const a = { ' ': 'play', r: 'restart', f: 'full', z: 'zoom' }[e.key.toLowerCase()];
  if (a) {
    e.preventDefault();
    act(a);
  }
});
$('#seek').addEventListener('input', (e) => {
  gotoTime(+e.target.value, false);
  showControls();
});
document.addEventListener('pointermove', (e) => {
  if (e.clientY > innerHeight - 68) showControls();
});
window.addEventListener('resize', resize);
$$('[data-icon]').forEach((el) => {
  const name = el.dataset.icon;
  el.innerHTML = icon(name, name === 'grok' ? 44 : name === 'search' ? 20 : 22);
  if (el.title) el.setAttribute('aria-label', el.title);
});
$('#working').className = 'dot';
resize();
reset();
refresh();
document.fonts.ready.then(() => {
  const start = new URLSearchParams(location.search);
  if (start.has('at')) gotoTime(clamp(Number(start.get('at')) || 0, 0, 28), !start.has('pause'));
  prevFrame = performance.now();
  requestAnimationFrame(loop);
});
