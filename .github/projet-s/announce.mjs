// Public GitHub Actions entry point. The Windows bot stays independent.
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {latest, onRelease} from './bot.mjs';
import {gameArchive, REPO} from './card.mjs';
import {Notice} from './discord.mjs';
import {webhookClient} from './webhook.mjs';

// The workflow serializes automatic and manual posts for the same tag. An
// incoming webhook cannot read history, so use successful runs as receipts.
export async function alreadySent(release, env, request=fetch) {
  if (!env.GITHUB_TOKEN) throw new Notice('Historique indisponible.');
  const url = new URL('https://api.github.com/repos/' + REPO + '/actions/workflows/projet-s-discord.yml/runs');
  url.searchParams.set('status','success');
  url.searchParams.set('per_page','100');
  url.searchParams.set('created','>=' + new Date(Date.parse(release.published_at)-86400000).toISOString().slice(0,10));
  for (let page=1; page<=10; page++) {
    url.searchParams.set('page',String(page));
    const res = await request(url, {
      headers:{Authorization:'Bearer ' + env.GITHUB_TOKEN,Accept:'application/vnd.github+json','User-Agent':'Projet-S-Discord/1.0'},
      signal:AbortSignal.timeout(15000),redirect:'error'
    });
    const data = res.ok ? await res.json() : null;
    if (!Array.isArray(data?.workflow_runs)) throw new Notice('Historique GitHub indisponible. Aucun envoi.');
    if (data.workflow_runs.some(run => run.display_title === 'Projet S · ' + release.tag_name &&
        run.conclusion === 'success')) return true;
    if (data.workflow_runs.length < 100) return false;
  }
  throw new Notice('Historique trop long. Vérifie les annonces existantes.');
}

export async function dispatch(event, env, getLatest, sent, publish) {
  if (env.GITHUB_ACTIONS !== 'true' || env.GITHUB_REPOSITORY !== REPO || env.PROJET_S_DISCORD !== 'actif' ||
      event.repository?.full_name !== REPO || event.repository.private !== false) {
    throw new Notice('Publication désactivée.');
  }
  if (env.GITHUB_RUN_ATTEMPT !== '1') {
    throw new Notice('Relance bloquée pour éviter un doublon. Vérifie le salon avant un nouveau déclenchement.');
  }
  const once = async release => (await sent(release)) ? 'duplicate' : publish(release);
  if (env.GITHUB_EVENT_NAME === 'release') {
    const outcome = await onRelease(event,getLatest,once);
    if (['superseded','skipped'].includes(outcome)) throw new Notice('Cette version ne correspond pas à la sortie courante.');
    return outcome;
  }
  const tag = event.inputs?.announce_tag;
  if (env.GITHUB_EVENT_NAME !== 'workflow_dispatch' || env.GITHUB_REF !== 'refs/heads/main' ||
      !['false',false].includes(event.inputs?.preview_only) || !/^v\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(tag)) {
    throw new Notice('Aucun envoi. Indique uniquement le tag exact, aperçu seul désactivé.');
  }
  const release = await getLatest();
  if (!gameArchive(release) || tag !== release.tag_name) throw new Notice('Le tag doit correspondre à la version complète du lanceur.');
  return once(release);
}

async function main(command,env) {
  const client = webhookClient(env);
  if (command === 'check') {
    await client.check();
    console.log('Webhook entrant et salon vérifiés. Aucun message envoyé.');
    return;
  }
  if (command !== 'publish') throw new Notice('Commande inconnue.');
  const event = JSON.parse(await readFile(env.GITHUB_EVENT_PATH,'utf8'));
  const outcome = await dispatch(event,env,latest,r=>alreadySent(r,env),client.publish);
  const receipts = {sent:'Carte confirmée par Discord.', compact:'Carte compacte confirmée par Discord.',
    duplicate:'Sortie déjà annoncée. Aucun nouvel envoi.'};
  if (!receipts[outcome]) throw new Notice('Résultat inconnu. Vérifie le salon avant de réessayer.');
  console.log(receipts[outcome]);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv[2],process.env).catch(e=>{
    console.error(e instanceof Notice ? e.message : 'Vérification incomplète. Contrôle le salon avant toute nouvelle tentative.');
    process.exitCode = 1;
  });
}
