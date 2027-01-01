import {readFile, writeFile, mkdir, rename} from 'node:fs/promises';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {setTimeout as sleep} from 'node:timers/promises';
import {REPO, LATEST, publicRelease, gameArchive} from './card.mjs';
import {client, Notice} from './discord.mjs';

export async function latest(request=fetch) {
  const headers = {Accept:'application/vnd.github+json','User-Agent':'Projet-S-Discord/1.0','Cache-Control':'no-cache'};
  // Read the public endpoint without credentials, even when running from Actions.
  let res, release;
  try {
    res = await request(LATEST, {headers,redirect:'error',signal:AbortSignal.timeout(15000)});
    if (res.ok) release = await res.json();
  } catch { throw new Notice('GitHub est inaccessible ou sa réponse est illisible.'); }
  if (!res.ok) throw new Notice('Accès aux versions GitHub impossible. HTTP ' + res.status + '.');
  if (!publicRelease(release)) throw new Notice('Aucune version publique compatible sur GitHub.');
  return release;
}

export async function onRelease(event, getLatest, publish, wait=sleep) {
  const r = event.release;
  if (event.action !== 'published' || event.repository?.full_name !== REPO ||
      event.repository.private !== false || !publicRelease(r)) return 'skipped';
  // The API and release files may briefly lag behind the event.
  for (const delay of [0,5000,15000,30000,60000]) {
    if (delay) await wait(delay);
    let live;
    try { live = await getLatest(); }
    catch (e) { if (delay === 60000) throw e; continue; }
    if (live.id === r.id && live.tag_name === r.tag_name && gameArchive(live)) return publish(live);
    if (Date.parse(live.published_at) > Date.parse(r.published_at)) return 'superseded';
  }
  throw new Notice('La version annoncée n’est pas encore la version complète du lanceur. Relance le workflow après vérification.');
}

const labels = {
  skipped:'Événement ignoré.', superseded:'Une version plus récente est déjà disponible.',
  sent:'Annonce confirmée par Discord.', compact:'Annonce confirmée au format compact.',
  duplicate:'Annonce déjà présente sur Discord.', baseline:'Version initiale mémorisée sans envoi.',
  current:'Aucune nouvelle version.'
};
const safeError = e => e instanceof Notice ? e.message : 'Opération interrompue. Vérifie le dossier du bot et les droits d’accès.';

export async function localStep(release, file, publish) {
  if (!gameArchive(release)) throw new Notice('Version incomplète. Nouvelle vérification au prochain passage.');
  let previous;
  try {
    previous = JSON.parse(await readFile(file,'utf8'));
    if (!Number.isSafeInteger(previous?.id) || !Number.isFinite(Date.parse(previous.date)) ||
        typeof previous.tag !== 'string') throw new Error();
  } catch (e) {
    if (e.code !== 'ENOENT') throw new Notice('État local illisible. Aucun envoi. Vérifie le fichier de suivi.');
  }
  if (previous && (release.id === previous.id || release.tag_name === previous.tag ||
       Date.parse(release.published_at) < Date.parse(previous.date) ||
       (Date.parse(release.published_at) === Date.parse(previous.date) && release.id <= previous.id))) return 'current';
  const outcome = previous ? await publish(release) : 'baseline';
  if (!['sent','compact','duplicate','baseline'].includes(outcome)) throw new Notice('Annonce non confirmée.');
  const next = file + '.' + process.pid + '.tmp';
  await writeFile(next,JSON.stringify({id:release.id, tag:release.tag_name, date:release.published_at}),{mode:0o600});
  await rename(next,file);
  return outcome;
}

async function watch() {
  const discord = client();
  const who = await discord.check();
  if (!process.env.LOCALAPPDATA) throw new Notice('Lance la surveillance depuis Windows.');
  const dir = join(process.env.LOCALAPPDATA,'ProjetS-Discord');
  await mkdir(dir,{recursive:true});
  const file = join(dir,'suivi-' + who.bot + '-' + who.channel + '.json');
  console.log('Suivi de ' + REPO + ' toutes les deux minutes. Ctrl+C pour arrêter.');
  let first = true;
  for (;;) {
    try {
      const r = await latest();
      const outcome = await localStep(r,file,discord.publish);
      if (first || outcome !== 'current') console.log(r.tag_name + ' · ' + labels[outcome]);
      first = false;
    } catch (e) {
      console.error(safeError(e));
      if ([400,401,403,404].includes(e.status)) throw new Notice('Surveillance arrêtée. Vérifie la configuration.');
    }
    await sleep(120000);
  }
}

async function main([command, output]) {
  const env = process.env;
  if (command === 'preview' && output && output.toLowerCase().endsWith('.html')) {
    const {preview} = await import('./preview.mjs');
    const r = await latest();
    if (!gameArchive(r)) throw new Notice('Version incomplète, aperçu indisponible.');
    await writeFile(output,await preview(r),'utf8');
    console.log(r.tag_name + ' · Aperçu local créé. Aucun envoi.');
  } else if (command === 'check') {
    const {room} = await client().check();
    console.log(env.GITHUB_ACTIONS === 'true' ? 'Accès au salon vérifié, aucun envoi.' :
      'Salon #' + String(room.name).replace(/[\p{C}]/gu,'') + ' accessible en lecture. Aucun envoi.');
  } else if (command === 'watch') {
    await watch();
  } else if (command === 'release') {
    if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_EVENT_NAME !== 'release' || env.GITHUB_REPOSITORY !== REPO ||
        env.PROJET_S_DISCORD !== 'actif') throw new Notice('Publication automatique désactivée.');
    const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH,'utf8'));
    const result = await onRelease(event, latest, r=>client().publish(r));
    console.log(labels[result]);
  } else {
    throw new Notice('Utilise preview <fichier.html>, check ou watch.');
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(e=>{ console.error(safeError(e)); process.exitCode = 1; });
}
