import {setTimeout as sleep} from 'node:timers/promises';
import {createCard, gameArchive} from './card.mjs';
import {Notice} from './discord.mjs';

const banner = 'https://raw.githubusercontent.com/Nagaraaa/Survie-Releases/9025a82df56e2a2fb2a9e64d51a33aa4ffad1b51/.github/projet-s/banner.jpg';
const snowflake = value => typeof value === 'string' && /^[1-9]\d{16,19}$/.test(value);
const webhookURL = /^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/([1-9]\d{16,19})\/([A-Za-z0-9._-]{20,256})$/;
const unconfirmed = 'Envoi non confirmé. Vérifie le salon avant toute nouvelle tentative.';

function payload(release, expandable, buttons) {
  const {flags,components} = createCard(release,expandable);
  const container = components[0];
  container.components = container.components.map(part => {
    if (part.type === 12) part.items[0].media.url = banner;
    if (part.type === 1 && !buttons) {
      const links = part.components.map(b => '[' + b.label + '](' + b.url + ')');
      return {type:10,content:links.join('   •   ')};
    }
    return part;
  });
  return {username:'Projet S',flags,components,allowed_mentions:{parse:[]}};
}

export function webhookClient(env=process.env, request=fetch, wait=sleep) {
  const match = webhookURL.exec(env.DISCORD_WEBHOOK_URL?.trim() ?? '');
  const channel = env.DISCORD_CHANNEL_ID?.trim();
  if (!match || !snowflake(channel)) throw new Notice('Vérifie l’URL du webhook Discord et l’identifiant du salon.');
  const [,webhook,token] = match;
  const endpoint = 'https://discord.com/api/v10/webhooks/' + webhook + '/' + token;

  async function api(card) {
    const url = card ? endpoint + '?wait=true&with_components=true' : endpoint;
    const headers = {'User-Agent':'DiscordBot (https://github.com/Nagaraaa/Survie-Releases, 1.0)'};
    if (card) headers['Content-Type'] = 'application/json';
    for (let attempt=0;;attempt++) {
      let response, data;
      try {
        response = await request(url, {
          method:card ? 'POST' : 'GET', headers, body:card ? JSON.stringify(card) : undefined,
          redirect:'error', signal:AbortSignal.timeout(20000)
        });
        data = await response.json().catch(()=>null);
      } catch {
        // Fetch errors can include the secret URL. Never propagate their text or cause.
        throw new Notice(card ? unconfirmed : 'Webhook Discord inaccessible.');
      }
      const {status} = response;
      if (status === 200 && data) return data;
      if (status === 429 && attempt < 2) {
        const seconds = Number(data?.retry_after ?? response.headers?.get('Retry-After') ?? 5);
        if (seconds >= 0 && seconds <= 60) {
          await wait(Math.ceil(seconds*1000)+500);
          continue;
        }
      }
      // Only an explicit rejection permits trying a different presentation.
      if (card && status === 400 && data?.code === 50035) return null;
      const hint = {
        400:'Discord a refusé la requête du webhook.',
        401:'Vérifie le webhook Discord.',
        403:'Vérifie les permissions du webhook dans le salon.',
        404:'Webhook Discord introuvable.',
        429:'Limite de débit Discord atteinte. Réessaie plus tard.'
      }[status] ?? (card ? unconfirmed : 'Impossible de vérifier le webhook Discord.');
      throw Object.assign(new Notice(hint),{status});
    }
  }

  async function check() {
    const info = await api();
    if (info.id !== webhook || info.type !== 1 || info.channel_id !== channel) {
      throw new Notice('Le webhook entrant ne correspond pas au salon configuré.');
    }
    return {webhook,channel};
  }

  async function publish(release) {
    if (!gameArchive(release)) throw new Notice('Il manque un des trois fichiers de jeu publiés.');
    await check();
    const full = payload(release,true,true);
    let sent = await api(full);
    const compact = !sent;
    if (!sent && full.components[0].components.some(c=>c.type===24)) {
      sent = await api(payload(release,false,true));
    }
    if (!sent) sent = await api(payload(release,false,false));
    if (!sent) throw Object.assign(new Notice('Discord a refusé le format de la carte.'),{status:400,code:50035});
    if (!snowflake(sent.id) || sent.channel_id !== channel || sent.webhook_id !== webhook) {
      throw new Notice(unconfirmed);
    }
    return compact ? 'compact' : 'sent';
  }

  return {check,publish};
}
