// Discord Components V2, shared by the Windows watcher, GitHub Actions and offline preview.
export const REPO = 'Nagaraaa/Survie-Releases';
export const BASE = 'https://github.com/' + REPO + '/releases';
export const LATEST = 'https://api.github.com/repos/' + REPO + '/releases/latest';
export const BANNER = new URL('./banner.jpg', import.meta.url);

export function publicRelease(r) {
  return r?.draft === false && r.prerelease === false && Number.isSafeInteger(r.id) && r.id > 0
    && typeof r.tag_name === 'string' && /^v\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(r.tag_name)
    && r.html_url === BASE + '/tag/' + r.tag_name
    && typeof r.published_at === 'string' && Number.isFinite(Date.parse(r.published_at));
}

export function gameArchive(r) {
  if (!publicRelease(r) || !Array.isArray(r.assets)) return;
  const asset = name => r.assets.find(a => a?.name === name && a.state === 'uploaded'
    && Number.isSafeInteger(a.size) && a.size > 0
    && a.browser_download_url === BASE + '/download/' + r.tag_name + '/' + name);
  if (asset('SurvieLauncher.exe') && asset('version.json')) {
    return asset('Survie-' + r.tag_name.slice(1) + '.zip');
  }
}

// Treat the plain-text release notes as input, never as Discord commands or links.
function notes(body) {
  const clean = String(body ?? '').slice(0, 100000)
    .replace(/<!--[\s\S]*?(?:-->|$)/g, '').replace(/\r/g, '');
  const lines = [];
  let fenced = false, inList = false, section = null;
  for (const raw of clean.split('\n')) {
    const row = raw.trim();
    if (/^(?:~~~|\x60{3})/.test(row)) { fenced = !fenced; continue; }
    if (fenced || !row || /^[-=*_]{3,}$|^download survielauncher\.exe|^\*\*full changelog/i.test(row)) continue;
    if (/^#{1,6}\s/.test(row)) {
      const header = row.replace(/^[#\s]+/,'');
      section = /problèmes connus|bugs connus|known issues|limitations|encore à corriger/i.test(header) ? known :
        /correctifs|corrections|bug fixes|fixed/i.test(header) ? fixes : null;
      inList = false;
      continue;
    }
    const bullet = /^(?:[-*+•]|\d+[.)])\s+/;
    const point = row.replace(bullet, '').replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
      .replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
      .replace(/[*_\x60~|\\#<>\[\]]/g, '').replace(/(?:https?:\/\/|www\.|discord\.gg\/)\S+/gi, '')
      .replace(/@/g, '＠').replace(/\s+/g,' ').trim();
    if (!point) continue;
    if (inList && !bullet.test(row) && /^\s+/.test(raw)) lines[lines.length-1] += ' ' + point;
    else lines.push(section === known ? known + ' — ' + point : section === fixes ? 'Correctif — ' + point : point);
    inList = bullet.test(row);
  }
  return [...new Set(lines)];
}

// Pick complete sentences first. For long lists mark the excerpt at a word boundary.
function excerpt(text, max) {
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  const end = [...cut.matchAll(/[.?!](?=\s)/g)].at(-1)?.index;
  if (end >= 28) return cut.slice(0, end + 1);
  const split = Math.max(cut.lastIndexOf(', '), cut.lastIndexOf(' ;'));
  const boundary = split > max * .55 ? split : cut.lastIndexOf(' ');
  return (boundary > 0 ? cut.slice(0,boundary) : cut.replace(/[\uD800-\uDBFF]$/, '')).trimEnd() + '…';
}

const topics = [
  ['Problèmes connus', /^(?:encore à corriger|probl[eè]mes? connus?|bugs? connus?|limitations?|known issues?)\s*[:–—-]?\s*/i],
  ['Sauvegardes', /^(?:les mondes des versions|attention.{0,12}sauvegarde)|(?:monde|sauvegarde).{0,100}(?:ne s['’]ouvr|incompatible)|incompatible.{0,40}(?:monde|sauvegarde)/i],
  ['Correctifs', /^(?:corrig[ée]|correctif|fix(?:ed)?\b|correction|résolution d['’]un bug)/i],
  ['Véhicules', /garage|scénic|defender|batterie|véhicule|voiture|moteur|pneus?|treuil|roues?/i],
  ['Armes et équipement', /armes?\b|munitions?|recharg|fusil|pistolet|visée|inventaire|molette|hache|équipement/i],
  ['Construction', /construc|poutre|façade|toit|panneaux solaires|fondation|mur[s ]|chantiers?/i],
  ['Survie', /blessure|faim|soif|fatigue|soins|saignement|le sang/i],
  ['Exploration', /forêt|vallée|arbre|sous-bois|rivière|feuilles|route|ponts?|camping|village|sentier|berge/i],
  ['Interface et options', /menu|options?|dlss|fps|écran|graphique|résolution/i],
];
const known = 'Problèmes connus';
const fixes = 'Correctifs';
const saves = 'Sauvegardes';

function classify(line) {
  const [label, pattern] = topics.find(([,re]) => re.test(line)) ?? ['En jeu'];
  const point = label === known ? line.replace(pattern, '') : line;
  return {label, point:point ? point[0].toLocaleUpperCase('fr') + point.slice(1) : line};
}

function spotlight(rows) {
  const groups = new Map();
  for (const {label,point} of rows) {
    if (!groups.has(label)) groups.set(label,[]);
    groups.get(label).push(point);
  }
  const main = [...groups.keys()].filter(k => ![known,fixes,saves].includes(k));
  // Preserve the lead of the changelog and favour its most represented themes.
  const sorted = main.slice(2).sort((a,b) => groups.get(b).length - groups.get(a).length);
  const keys = [saves, ...main.slice(0,2), ...sorted, fixes, known].filter(k => groups.has(k)).slice(0,3);
  const picked = keys.map(label => ({label,point:groups.get(label)[0]}));
  if (keys.length === 1 && rows.length > 1) return [{label:keys[0],point:groups.get(keys[0]).slice(0,2).join(' ')}];
  return picked;
}

const text = content => ({type:10, content});
const button = (label,url) => ({type:2, style:5, label, url});
const section = (label, lines) => ({label, expanded:false, components:[text(lines.map(s => '• ' + s).join('\n'))]});
const length = value => value.content?.length ?? 0;

export function createCard(r, expandable = true) {
  const archive = gameArchive(r);
  if (!archive) throw new Error('Version incomplète ou non publique.');
  const size = archive.size >= 1e9 ? [1e9,'Go'] : [1e6,'Mo'];
  const amount = new Intl.NumberFormat('fr-FR',{maximumFractionDigits:2}).format(archive.size/size[0]);
  const date = new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Brussels',dateStyle:'long'}).format(new Date(r.published_at));
  const rows = notes(r.body).map(classify);
  const featured = spotlight(rows);
  const items = [];
  const changes = rows.filter(x => ![known,fixes].includes(x.label)).map(x=>x.point);
  if (changes.length) items.push(section(changes.length === 1 ? 'Détail du changement' : 'Les ' + changes.length + ' changements', changes));
  for (const label of [fixes,known]) {
    const lines = rows.filter(x=>x.label === label).map(x=>x.point);
    if (lines.length) items.push(section(label, lines));
  }
  const title = 'Mise à jour ' + r.tag_name.slice(1);
  const meta = 'Pré-alpha   •   ' + date + '   •   ' + amount + ' ' + size[1];
  const parts = [
    {type:12, items:[{media:{url:'attachment://banner.jpg'}, description:'Projet S — Notes de version. Deux survivants devant une ferme sous la pluie.'}]},
    text('## ' + title + '\n-# ' + meta),
    ...featured.map(({label,point}) => text('**' + label + '**\n' + excerpt(point, label === saves ? 230 : 140)))
  ];
  const extra = rows.length > featured.length || featured.some(x => x.point.length > 140);
  // Budget includes headings, labels, footer, and all folded text. Never cut the full log silently.
  const total = parts.reduce((n,x)=>n+length(x),0) + items.reduce((n,x)=>n+x.label.length+length(x.components[0]),0);
  const folded = expandable && extra && total <= 3890;
  if (folded) parts.push({type:24,items});
  if (!folded && extra && rows.some(x=>x.label===known) && !featured.some(x=>x.label===known)) {
    parts.push(text('**Problèmes connus**\n' + excerpt(rows.find(x=>x.label===known).point, 130)));
  }
  parts.push({type:14, divider:true, spacing:1},
    text('-# Ouvre le lanceur pour mettre le jeu à jour.'),
    {type:1,components:[button('Lanceur Windows', BASE + '/latest/download/SurvieLauncher.exe'), button('Notes complètes', r.html_url)]});
  return {
    flags:32768,
    allowed_mentions:{parse:[]},
    components:[{type:17,accent_color:0xF5AE62, components:parts}],
    attachments:[{id:0,filename:'banner.jpg'}]
  };
}
