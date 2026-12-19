// Generates dark profile cards (SVG) for a GitHub profile README.
// Usage:
//   GITHUB_TOKEN=... PROFILE_USER=fidoiy node scripts/generate.mjs
//   node scripts/generate.mjs --mock scripts/mock.json   (offline preview)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT = path.join(ROOT, 'assets');
const W = 900;
const PROJECT_COUNT = 6;

// ---------- theme ----------
const C = {
  bg: '#0a0a0a',
  card: '#0f0f0f',
  border: '#262626',
  text: '#ededed',
  muted: '#a1a1a1',
  dim: '#737373',
  link: '#8ab4f8',
  levels: ['#1a1f2b', '#1f3a5f', '#2f5d8f', '#4a83c4', '#9cc3f5'],
};
const FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Inter, Helvetica, Arial, sans-serif";

// lucide-style icon paths (24x24, stroke)
const ICONS = {
  folder: '<path d="M20 20a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2Z"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  fork: '<circle cx="12" cy="18" r="3"/><circle cx="6" cy="6" r="3"/><circle cx="18" cy="6" r="3"/><path d="M18 9v2c0 .6-.4 1-1 1H7c-.6 0-1-.4-1-1V9"/><path d="M12 12v3"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  calendar: '<rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/>',
  building: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01M16 6h.01M12 6h.01M12 10h.01M12 14h.01M16 10h.01M16 14h.01M8 10h.01M8 14h.01"/>',
  chart: '<path d="M3 3v18h18"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
  code: '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  bookmark: '<path d="m19 21-7-4-7 4V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v16z"/>',
};

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon = (name, x, y, size = 16, color = C.muted) =>
  `<g transform="translate(${x} ${y}) scale(${size / 24})" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[name]}</g>`;
const card = (x, y, w, h) => `<rect x="${x + 0.5}" y="${y + 0.5}" width="${w - 1}" height="${h - 1}" rx="8" fill="${C.card}" stroke="${C.border}"/>`;
const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}">\n${body}\n</svg>\n`;
const title = (name, text, y = 22, right = '') =>
  `${icon(name, 0, y - 14, 18, C.muted)}<text x="28" y="${y}" fill="${C.text}" font-size="18" font-weight="700">${esc(text)}</text>${right}`;
const truncate = (s, n) => (s && s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
// rough width of text in px for pill sizing
const textWidth = (s, size) => [...String(s)].reduce((w, ch) => w + (/[A-Z#@]/.test(ch) ? 0.64 : /[il.,'| ]/.test(ch) ? 0.28 : 0.5), 0) * size;
const fmt = (n) => (n >= 1000 ? (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k' : String(n));

// ---------- data ----------
const QUERY = `query($login: String!) {
  user(login: $login) {
    name login avatarUrl company location websiteUrl createdAt
    followers { totalCount } following { totalCount }
    repositories(first: 100, ownerAffiliations: OWNER, privacy: PUBLIC, orderBy: {field: STARGAZERS, direction: DESC}) {
      totalCount
      nodes {
        name description url isFork stargazerCount forkCount
        primaryLanguage { name color }
        languages(first: 10, orderBy: {field: SIZE, direction: DESC}) { edges { size node { name color } } }
      }
    }
    contributionsCollection {
      contributionCalendar {
        totalContributions
        weeks { contributionDays { date weekday contributionCount contributionLevel } }
      }
    }
  }
}`;

async function fetchData(login, token) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query: QUERY, variables: { login } }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data.user;
}

async function avatarDataUri(url) {
  try {
    const res = await fetch(url + (url.includes('?') ? '&' : '?') + 's=360');
    const type = res.headers.get('content-type') || 'image/png';
    const buf = Buffer.from(await res.arrayBuffer());
    return `data:${type};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

function summarize(u) {
  const own = u.repositories.nodes.filter((r) => !r.isFork);
  const stars = own.reduce((s, r) => s + r.stargazerCount, 0);
  const langs = new Map();
  for (const r of own)
    for (const e of r.languages.edges) {
      const l = langs.get(e.node.name) ?? { name: e.node.name, color: e.node.color || '#8b8b8b', size: 0 };
      l.size += e.size;
      langs.set(e.node.name, l);
    }
  const allLangs = [...langs.values()].sort((a, b) => b.size - a.size);
  const totalBytes = allLangs.reduce((s, l) => s + l.size, 0) || 1;
  let top = allLangs.slice(0, 5);
  const rest = allLangs.slice(5).reduce((s, l) => s + l.size, 0);
  if (rest > 0) top.push({ name: 'Other', color: '#525252', size: rest });
  top = top.map((l) => ({ ...l, pct: (l.size / totalBytes) * 100 }));
  const projects = [...own]
    .sort((a, b) => b.stargazerCount - a.stargazerCount || b.forkCount - a.forkCount)
    .slice(0, PROJECT_COUNT);
  const years = Math.max(1, Math.floor((Date.now() - new Date(u.createdAt)) / (365.25 * 864e5)));
  return { stars, langs: top, langCount: allLangs.length, totalBytes, projects, years };
}

// ---------- cards ----------
function headerSvg(u, s, avatar) {
  const H = 330;
  const cx = 100, cy = 105, r = 90;
  const joined = new Date(u.createdAt).toLocaleString('en-US', { month: 'long', year: 'numeric' });
  const meta = [
    u.company && ['building', u.company.replace(/^@/, '')],
    u.location && ['pin', u.location],
    u.websiteUrl && ['link', u.websiteUrl.replace(/^https?:\/\//, '').replace(/\/$/, '')],
    ['calendar', `Joined ${joined}`],
  ].filter(Boolean);
  const metaSvg = meta
    .map(([ic, text], i) => {
      const x = 240 + (i % 2) * 290, y = 136 + Math.floor(i / 2) * 30;
      return `${icon(ic, x, y - 12, 16)}<text x="${x + 26}" y="${y + 1}" fill="${C.muted}" font-size="15">${esc(truncate(text, 32))}</text>`;
    })
    .join('');
  const fy = 136 + Math.ceil(meta.length / 2) * 30;
  const follow = `${icon('users', 240, fy - 12, 16, C.text)}<text x="266" y="${fy + 1}" font-size="15" fill="${C.muted}"><tspan fill="${C.text}" font-weight="700">${fmt(u.followers.totalCount)}</tspan> followers  ·  <tspan fill="${C.text}" font-weight="700">${fmt(u.following.totalCount)}</tspan> following</text>`;

  const avatarSvg = avatar
    ? `<clipPath id="av"><circle cx="${cx}" cy="${cy}" r="${r}"/></clipPath><image href="${avatar}" x="${cx - r}" y="${cy - r}" width="${r * 2}" height="${r * 2}" clip-path="url(#av)" preserveAspectRatio="xMidYMid slice"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#1f2937"/>`;

  const stats = [
    ['folder', u.repositories.totalCount, 'TOTAL REPOS'],
    ['star', s.stars, 'ALL STARS'],
    ['users', u.followers.totalCount, 'FOLLOWERS'],
    ['clock', s.years, 'YEARS ACTIVE'],
  ];
  const sw = (W - 3 * 16) / 4, sy = 226, sh = 104;
  const statSvg = stats
    .map(([ic, n, label], i) => {
      const x = i * (sw + 16), mid = x + sw / 2;
      return `${card(x, sy, sw, sh)}${icon(ic, mid - 8, sy + 16, 16)}<text x="${mid}" y="${sy + 62}" text-anchor="middle" fill="${C.text}" font-size="30" font-weight="700">${fmt(n)}</text><text x="${mid}" y="${sy + 86}" text-anchor="middle" fill="${C.muted}" font-size="11" letter-spacing="1">${label}</text>`;
    })
    .join('');

  return svg(
    W,
    H,
    `<defs><radialGradient id="glow" cx="50%" cy="50%" r="50%"><stop offset="60%" stop-color="#3b82f6" stop-opacity="0.18"/><stop offset="100%" stop-color="#3b82f6" stop-opacity="0"/></radialGradient></defs>
${card(0, 0, W, 210)}
<circle cx="${cx}" cy="${cy}" r="${r + 14}" fill="url(#glow)"/>
${avatarSvg}
<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#333" stroke-width="3"/>
<text x="240" y="62" fill="${C.text}" font-size="30" font-weight="700">${esc(u.name || u.login)}</text>
<text x="240" y="94" fill="${C.dim}" font-size="18">@${esc(u.login)}</text>
${metaSvg}
${follow}
${statSvg}`
  );
}

function contributionsSvg(cal) {
  const weeks = cal.weeks.slice(-53);
  const cell = 12, gap = 3.4, step = cell + gap;
  const gx = 44, gy = 82, cardY = 40;
  const gridW = weeks.length * step;
  const pad = (W - gx * 2 - gridW) / 2;
  const x0 = gx + Math.max(0, pad);
  const levelIdx = { NONE: 0, FIRST_QUARTILE: 1, SECOND_QUARTILE: 2, THIRD_QUARTILE: 3, FOURTH_QUARTILE: 4 };
  let cells = '', months = '', lastMonth = -1;
  weeks.forEach((w, wi) => {
    const first = w.contributionDays[0];
    const m = new Date(first.date + 'T00:00:00Z').getUTCMonth();
    if (m !== lastMonth) {
      if (wi < weeks.length - 2) months += `<text x="${x0 + wi * step}" y="${gy - 10}" fill="${C.dim}" font-size="10">${new Date(first.date + 'T00:00:00Z').toLocaleString('en-US', { month: 'short', timeZone: 'UTC' })}</text>`;
      lastMonth = m;
    }
    for (const d of w.contributionDays) {
      const lv = levelIdx[d.contributionLevel] ?? 0;
      cells += `<rect x="${x0 + wi * step}" y="${gy + d.weekday * step}" width="${cell}" height="${cell}" rx="2.5" fill="${C.levels[lv]}"><title>${d.contributionCount} on ${d.date}</title></rect>`;
    }
  });
  const days = [['Mon', 1], ['Wed', 3], ['Fri', 5]]
    .map(([t, i]) => `<text x="${x0 - 8}" y="${gy + i * step + 10}" text-anchor="end" fill="${C.dim}" font-size="10">${t}</text>`)
    .join('');
  const legend = C.levels.map((c, i) => `<rect x="${W - 130 + i * 15}" y="${gy + 7 * step + 12}" width="11" height="11" rx="2" fill="${c}"/>`).join('');
  const cardH = gy - cardY + 7 * step + 42;
  const right = `<text x="${W}" y="22" text-anchor="end" font-size="14" fill="${C.muted}"><tspan fill="${C.text}" font-weight="700" font-size="16">${cal.totalContributions}</tspan>  in the last year</text>`;
  return svg(
    W,
    cardY + cardH,
    `${title('chart', 'Contributions', 22, right)}
${card(0, cardY, W, cardH)}
${months}${days}${cells}
<text x="20" y="${gy + 7 * step + 22}" fill="${C.dim}" font-size="11">Last 52 weeks of activity</text>
<text x="${W - 165}" y="${gy + 7 * step + 22}" fill="${C.dim}" font-size="10" text-anchor="end">Less</text>${legend}<text x="${W - 50}" y="${gy + 7 * step + 22}" fill="${C.dim}" font-size="10">More</text>`
  );
}

function pill(x, y, name, color) {
  const w = textWidth(name, 12) + 32;
  return {
    w,
    svg: `<rect x="${x}" y="${y}" width="${w}" height="24" rx="12" fill="${color}" fill-opacity="0.14" stroke="${color}" stroke-opacity="0.45"/><circle cx="${x + 13}" cy="${y + 12}" r="3.5" fill="${color}"/><text x="${x + 22}" y="${y + 16}" font-size="12" fill="${color}">${esc(name)}</text>`,
  };
}

function languagesSvg(s) {
  const cardY = 40, cardH = 190, half = (W - 16) / 2;
  // pills
  let px = 20, py = cardY + 50, pills = '';
  for (const l of s.langs.filter((l) => l.name !== 'Other')) {
    const p = pill(px, py, l.name, l.color);
    if (px + p.w > half - 16) { px = 20; py += 34; }
    const q = pill(px, py, l.name, l.color);
    pills += q.svg;
    px += q.w + 8;
  }
  // donut
  const dx = half + 16, ccx = dx + 90, ccy = cardY + 85, r = 50, sw = 22, circ = 2 * Math.PI * r;
  let off = 0, arcs = '';
  for (const l of s.langs) {
    const len = (l.pct / 100) * circ;
    arcs += `<circle cx="${ccx}" cy="${ccy}" r="${r}" fill="none" stroke="${l.color}" stroke-width="${sw}" stroke-dasharray="${len.toFixed(2)} ${(circ - len).toFixed(2)}" stroke-dashoffset="${(-off).toFixed(2)}" transform="rotate(-90 ${ccx} ${ccy})"/>`;
    off += len;
  }
  const rowH = Math.min(26, 130 / s.langs.length);
  const legendTop = ccy - (s.langs.length * rowH) / 2 + rowH / 2;
  const legend = s.langs
    .map((l, i) => {
      const y = legendTop + i * rowH;
      return `<circle cx="${dx + 200}" cy="${y}" r="5" fill="${l.color}"/><text x="${dx + 214}" y="${y + 5}" fill="${C.text}" font-size="14">${esc(l.name)}</text><text x="${W - 20}" y="${y + 5}" text-anchor="end" fill="${C.muted}" font-size="14">${Math.round(l.pct)}%</text>`;
    })
    .join('');
  const mb = s.totalBytes / 1024 / 1024;
  const size = mb >= 1 ? `${mb.toFixed(1)}MB` : `${Math.round(s.totalBytes / 1024)}KB`;
  return svg(
    W,
    cardY + cardH,
    `${title('code', 'Tech Stack & Languages')}
${card(0, cardY, half, cardH)}
<text x="20" y="${cardY + 30}" fill="${C.muted}" font-size="11" letter-spacing="1">CORE TECHNOLOGIES</text>
${pills}
${card(dx, cardY, half, cardH)}
${arcs}
<text x="${ccx}" y="${ccy + 4}" text-anchor="middle" fill="${C.muted}" font-size="11">${s.langCount} langs</text>
${legend}
<text x="${dx + 20}" y="${cardY + cardH - 16}" fill="${C.dim}" font-size="11">Based on ${size} of code</text>`
  );
}

function projectsTitleSvg() {
  return svg(W, 34, title('bookmark', 'Notable Projects'));
}

function projectSvg(r) {
  const w = 442, h = 100;
  const lang = r.primaryLanguage;
  const p = lang ? pill(0, 0, lang.name, lang.color || '#8b8b8b') : null;
  const pillSvg = p ? `<g transform="translate(${w - p.w - 14} 14)">${p.svg}</g>` : '';
  const maxName = p ? Math.floor((w - p.w - 70) / 8.5) : 40;
  const desc = r.description
    ? `<text x="18" y="58" fill="${C.muted}" font-size="13">${esc(truncate(r.description, 56))}</text>`
    : `<text x="18" y="58" fill="${C.dim}" font-size="13" font-style="italic">No description available for this repository.</text>`;
  return svg(
    w,
    h,
    `${card(0, 0, w, h)}
${icon('folder', 18, 18, 16)}
<text x="44" y="31" fill="${C.link}" font-size="16" font-weight="700">${esc(truncate(r.name, maxName))}</text>
${pillSvg}
${desc}
${icon('star', 18, 72, 14)}<text x="38" y="84" fill="${C.muted}" font-size="13">${fmt(r.stargazerCount)}</text>
${icon('fork', 70, 72, 14)}<text x="90" y="84" fill="${C.muted}" font-size="13">${fmt(r.forkCount)}</text>`
  );
}

// ---------- README ----------
async function updateReadme(projects) {
  const file = path.join(ROOT, 'README.md');
  if (!existsSync(file)) return;
  const md = await readFile(file, 'utf8');
  const rows = [];
  for (let i = 0; i < projects.length; i += 2) {
    rows.push(
      projects
        .slice(i, i + 2)
        .map((r, j) => `<a href="${r.url}"><img src="./assets/project-${i + j + 1}.svg" width="49%" alt="${esc(r.name)}"/></a>`)
        .join('\n')
    );
  }
  const block = `<!-- projects:start -->\n<p align="center">\n${rows.join('\n<br/>\n')}\n</p>\n<!-- projects:end -->`;
  const next = md.replace(/<!-- projects:start -->[\s\S]*?<!-- projects:end -->/, block);
  if (next !== md) await writeFile(file, next);
}

// ---------- main ----------
async function main() {
  const mockIdx = process.argv.indexOf('--mock');
  let user, avatar;
  if (mockIdx > -1) {
    user = JSON.parse(await readFile(path.resolve(process.argv[mockIdx + 1]), 'utf8'));
    avatar = null;
  } else {
    const token = process.env.GITHUB_TOKEN;
    const login = process.env.PROFILE_USER;
    if (!token || !login) throw new Error('Set GITHUB_TOKEN and PROFILE_USER');
    user = await fetchData(login, token);
    avatar = await avatarDataUri(user.avatarUrl);
  }
  const s = summarize(user);
  await mkdir(OUT, { recursive: true });
  const files = {
    'header.svg': headerSvg(user, s, avatar),
    'contributions.svg': contributionsSvg(user.contributionsCollection.contributionCalendar),
    'languages.svg': languagesSvg(s),
    'projects-title.svg': projectsTitleSvg(),
  };
  s.projects.forEach((r, i) => (files[`project-${i + 1}.svg`] = projectSvg(r)));
  for (const [name, content] of Object.entries(files)) await writeFile(path.join(OUT, name), content);
  await updateReadme(s.projects);
  console.log(`Generated ${Object.keys(files).length} cards for @${user.login}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
