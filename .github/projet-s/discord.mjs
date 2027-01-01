import {readFile} from 'node:fs/promises';
import {setTimeout as sleep} from 'node:timers/promises';
import {createCard, BANNER, gameArchive} from './card.mjs';

export class Notice extends Error {}
const snowflake = value => typeof value === 'string' && /^[1-9]\d{16,19}$/.test(value);
const endpoint = 'https://discord.com/api/v10';
const userAgent = 'DiscordBot (https://github.com/Nagaraaa/Survie-Releases, 1.0)';
const hasLink = (parts,url) => Array.isArray(parts) && parts.some(p =>
  p.type === 2 && p.style === 5 && p.url === url || hasLink(p.components,url));

class DiscordError extends Notice {
  constructor(status,code) {
    const hint = {
      400:'Vérifie le format de la carte.',
      401:'Vérifie le jeton du bot.',
      403:'Vérifie les permissions du bot dans le salon.',
      404:'Vérifie le salon et la présence du bot sur le serveur.',
      429:'Limite de débit atteinte. Réessaie plus tard.'
    }[status] ?? 'Réponse non confirmée. Vérifie le salon.';
    super('Discord HTTP ' + status + '. ' + hint);
    this.status = status;
    this.code = code;
  }
}

export function client(env = process.env, request = fetch, wait = sleep) {
  const token = env.DISCORD_BOT_TOKEN?.trim();
  const channel = env.DISCORD_CHANNEL_ID?.trim();
  if (!token || token.length < 20 || /\s/.test(token) || !snowflake(channel)) {
    throw new Notice('Configure le jeton du bot et l’identifiant du salon Discord.');
  }
  async function api(path, body) {
    for (let attempt=0;;attempt++) {
      let response, data;
      try {
        response = await request(endpoint + path, {
          method:body ? 'POST' : 'GET', body, redirect:'error', signal:AbortSignal.timeout(20000),
          headers:{Authorization:'Bot ' + token, 'User-Agent':userAgent}
        });
        data = await response.json().catch(()=>null);
      } catch {
        throw new Notice(body ? 'Envoi non confirmé. L’historique sera vérifié avant tout nouvel essai.' : 'Discord est inaccessible.');
      }
      if (response.status === 429 && attempt < 2) {
        const seconds = Number(data?.retry_after ?? response.headers.get('Retry-After') ?? 5);
        if (seconds >= 0 && seconds <= 60) { await wait(Math.ceil(seconds*1000)+500); continue; }
      }
      if (!response.ok) throw new DiscordError(response.status,data?.code);
      if (!data) throw new Notice('Réponse de Discord illisible.');
      return data;
    }
  }

  const route = '/channels/' + channel;
  const messages = route + '/messages';
  async function identity() {
    const me = await api('/users/@me');
    if (!me.bot || !snowflake(me.id)) throw new Notice('Un compte bot Discord est nécessaire.');
    const room = await api(route);
    if (room.id !== channel || !room.guild_id || ![0,5].includes(room.type)) {
      throw new Notice('Choisis un salon textuel ou d’annonces du serveur.');
    }
    return {bot:me.id,channel,room};
  }
  async function recent(room,before) {
    const list = await api(messages + '?limit=100' + (before ? '&before=' + before : ''));
    if (!Array.isArray(list) || (!before && room.last_message_id && list.length === 0)) {
      throw new Notice('Historique indisponible. Vérifie « Voir les anciens messages » et le salon.');
    }
    return list;
  }
  async function check() {
    const who = await identity();
    await recent(who.room);
    return who;
  }

  async function publish(release) {
    if (!gameArchive(release)) throw new Notice('Il manque un des trois fichiers de jeu publiés.');
    const {bot,room} = await identity();
    // Only inspect our own tagged links. Do not retain or log anybody's messages.
    let before;
    for (let page=0;page<10;page++) {
      const list = await recent(room,before);
      const old = list.find(m=>m.author?.id===bot && hasLink(m.components,release.html_url));
      if (old) return 'duplicate';
      if (list.length < 100 || Date.parse(list.at(-1).timestamp) < Date.parse(release.published_at)-60000) break;
      before = list.at(-1).id;
      if (!snowflake(before) || page === 9) throw new Notice('Trop de messages depuis la sortie. Vérifie le salon d’annonces.');
    }
    // Discord's recent nonce check also covers simultaneous Windows and Actions requests.
    const nonce = BigInt(channel).toString(36) + '.' + release.id.toString(36);
    if (nonce.length > 25) throw new Notice('Identifiant de version trop long.');
    const banner = new Blob([await readFile(BANNER)],{type:'image/jpeg'});
    async function send(card) {
      const body = new FormData();
      body.append('payload_json',JSON.stringify({...card, nonce, enforce_nonce:true}));
      body.append('files[0]',banner,'banner.jpg');
      const sent = await api(messages,body);
      if (!snowflake(sent.id) || sent.channel_id !== channel || sent.author?.id !== bot) {
        throw new Notice('Discord n’a pas confirmé le message pour ce salon.');
      }
    }
    const card = createCard(release);
    try {
      await send(card);
      return 'sent';
    } catch (e) {
      // Retry only on an explicit invalid-form rejection of an expandable payload.
      if (e.status !== 400 || e.code !== 50035 || !card.components[0].components.some(c=>c.type===24)) throw e;
      await send(createCard(release,false));
      return 'compact';
    }
  }
  return {check,publish};
}
