import {readFile} from 'node:fs/promises';
import {BANNER, createCard} from './card.mjs';

const esc = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
  .replaceAll('"','&quot;').replaceAll("'",'&#39;');
const icon = '<svg aria-hidden="true" viewBox="0 0 16 16" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M9 2h5v5M14 2 7.5 8.5M6 3H3a1 1 0 0 0-1 1v9a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-3"/></svg>';

function render(component,banner) {
  const c = component;
  switch (c.type) {
  case 12: return `<img class="banner" alt="${esc(c.items[0].description)}" src="${banner}">`;
  case 10: {
    const lines = c.content.split('\n');
    if (lines[0].startsWith('## ')) return `<header><h1>${esc(lines[0].slice(3))}</h1><p>${esc(lines[1].slice(3))}</p></header>`;
    if (lines[0].startsWith('-# ')) return '<small>'+esc(lines[0].slice(3))+'</small>';
    if (lines[0].startsWith('**')) return `<section><h2>${esc(lines[0].slice(2,-2))}</h2><p>${esc(lines[1])}</p></section>`;
    return '<ul>'+lines.map(x=>'<li>'+esc(x.replace(/^• /,''))+'</li>').join('')+'</ul>';
  }
  case 24: return '<div class="folds">'+c.items.map(x=>`<details><summary>${esc(x.label)}</summary>${x.components.map(p=>render(p,banner)).join('')}</details>`).join('')+'</div>';
  case 14: return '<hr>';
  case 1: return '<nav>'+c.components.map(x=>`<a rel="noopener noreferrer" target="_blank" href="${esc(x.url)}">${esc(x.label)} ${icon}</a>`).join('')+'</nav>';
  default: throw new Error('Unsupported component');
  }
}

export async function preview(release, avatarPath = new URL('../../../Avatar.png',import.meta.url)) {
  const banner = 'data:image/jpeg;base64,'+await readFile(BANNER,'base64');
  const avatar = await readFile(avatarPath,'base64').catch(()=>'');
  const card = createCard(release).components[0];
  const body = card.components.map(x=>render(x,banner)).join('');
  return `<!doctype html>
<html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'">
<title>Projet S · Aperçu Discord · ${esc(release.tag_name)}</title>
<style>
*{box-sizing:border-box}html{color-scheme:dark;font:16px/1.38 "Segoe UI",Arial,sans-serif;background:#151618;color:#e3e3e7}
body{margin:0;padding:24px 14px 36px;min-height:100vh;display:grid;place-items:center}
main{width:min(100%,692px);min-width:0}aside{font-size:13px;font-weight:600;letter-spacing:.1px;color:#b8bbc2;padding:0 6px 13px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
aside span{display:inline-flex;align-items:center;gap:8px}aside b{font-size:20px;line-height:1;color:#95979f}
aside em{font-size:12px;font-style:normal;color:#b2b4bb;font-weight:400}
article{background:#242529;border:1px solid #34353a;border-radius:16px;padding:24px 30px 28px 22px;display:grid;grid-template-columns:42px minmax(0,1fr);grid-template-rows:auto auto;gap:6px 14px;box-shadow:0 20px 48px #0a0a0c33}
.avatar{border-radius:50%;height:42px;width:42px;object-fit:cover;grid-row:1/3;display:grid;place-items:center;background:#111713;font-weight:900}address{font-style:normal;display:flex;align-items:center;gap:7px;min-height:24px;flex-wrap:wrap}
address strong{font-size:16px;color:#fafafa;font-weight:650}address b{background:#5865f2;color:#fff;border-radius:4px;padding:1px 5px 2px;font:700 10px/13px Arial,sans-serif}time{font-size:12px;color:#aaadb4}
.card{background:#202125;border-radius:10px;border:1px solid #393a40;border-left:4px solid #${card.accent_color.toString(16)};padding:15px 16px 16px;display:grid;grid-template-columns:minmax(0,1fr);gap:13px;overflow-wrap:anywhere}
.banner{display:block;width:100%;height:auto;border-radius:6px}h1,h2,p{margin:0}
h1{font-size:23px;line-height:1.28;letter-spacing:-.3px;font-weight:720;color:#fbfbfc}header p,small{font-size:13.5px;color:#b8bac1;line-height:1.35}header p{padding-top:4px;white-space:pre-wrap}
h2{font-size:16px;line-height:1.35;color:#f8f8fb;font-weight:680;margin-bottom:1px}
section p,li{color:#dcdee3;font-size:15.5px;line-height:1.385}
.folds{display:grid;gap:6px}details{background:#2a2b31;border:1px solid #383940;border-radius:7px;min-width:0}
summary{cursor:pointer;list-style:none;padding:9px 13px;font-weight:600;font-size:14.5px;display:flex;align-items:center;gap:11px;color:#eff0f2}
summary::-webkit-details-marker{display:none}summary:before{content:'';border-right:2px solid #b1b3bb;border-top:2px solid #b1b3bb;width:6px;height:6px;transform:rotate(45deg);flex:none}
details[open] summary:before{transform:rotate(135deg) translate(-2px,2px)}
summary:hover,a:hover{background:#42444c;border-radius:6px}ul{padding:0 19px 0 36px;margin:6px 0 16px}li+li{margin-top:7px}
hr{margin:1px 0 0;height:1px;border:0;background:#3c3d44}
nav{display:flex;flex-wrap:wrap;gap:8px}a{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:8px 13px;background:#37383f;color:#f5f6f7;text-decoration:none;border:1px solid #46484e;border-radius:7px;font-size:14px;line-height:18px;font-weight:600}
a:focus-visible,summary:focus-visible{outline:2px solid #ffbd77;outline-offset:2px}
@media (max-width:570px){body{padding:16px 8px}article{padding:14px 10px 12px;grid-template-columns:34px minmax(0,1fr);gap:10px}.avatar{grid-row:1;width:34px;height:34px}.card{grid-column:1/3;padding:11px;gap:11px}
aside{padding:0 5px 11px;gap:6px}a{font-size:13px;padding:8px 9px;gap:5px}h1{font-size:21px}section p,li{font-size:15px}header p{white-space:normal}}
@media(max-width:380px){nav a{width:100%}}
</style></head>
<body><main><aside><span><b>#</b> mises-à-jour</span><em>Aperçu local · aucun envoi</em></aside>
<article>${avatar ? '<img alt="" class="avatar" src="data:image/png;base64,'+avatar+'">' : '<span class="avatar">S</span>'}
<address><strong>Projet S</strong><b>APP</b><time>${new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Brussels',dateStyle:'short',timeStyle:'short'}).format(new Date(release.published_at))}</time></address>
<div class="card">${body}</div></article></main></body></html>`;
}
