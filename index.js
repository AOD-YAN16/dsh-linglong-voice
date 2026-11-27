/**
 * Host half of the Linglong Voice bundle (玲珑语音).
 *
 * Proxies Doubao TTS 3.0 (Volcengine) so the browser never sees the API key,
 * and publishes the voice roster the panel offers.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

const ENDPOINT = 'https://voice.cn-beijing.volces.com/api/v3/text-to-speech'
const MODEL_ID = 'doubao-seed-tts-3.0'
const ROUTE_PREFIX = '/linglong-voice'
const CONFIG_PATH = join(homedir(), '.dsh', 'linglong-voice.json')
const LEGACY_CONFIG_PATH = join(homedir(), '.dsh', 'voice-duplex.json')

/** Voices confirmed usable with the 3.0 endpoint. */
const VOICES = [
  { id: 'multi_female_tuanzi_v3_uranus_bigtts', label: '团子 · 女声' },
  { id: 'multi_female_vv_v3_uranus_bigtts', label: 'Vivi · 女声' },
  { id: 'multi_female_xiaohe_v3_uranus_bigtts', label: '小何 · 女声' },
  { id: 'multi_female_qinqienv_v3_uranus_bigtts', label: '亲切女声' },
  { id: 'multi_female_qiaopinv_v3_uranus_bigtts', label: '俏皮女声' },
  { id: 'multi_female_gufengshaoyu_v3_uranus_bigtts', label: '古风少御' },
  { id: 'multi_female_xiaoxue_v3_uranus_bigtts', label: '儿童绘本 · 女声' },
  { id: 'multi_female_jietingkefu_wanjun_v3_uranus_bigtts', label: '客服婉君' },
  { id: 'multi_female_wenroucuishou_lingling_v3_uranus_bigtts', label: '外呼凌凌' },
  { id: 'multi_male_m191_v3_uranus_bigtts', label: '云舟 · 男声' },
  { id: 'multi_male_taocheng_v3_uranus_bigtts', label: '小天 · 男声' },
  { id: 'multi_male_dongfanghaoran_v3_uranus_bigtts', label: '东方浩然' },
  { id: 'multi_male_ruyaqingnian_v3_uranus_bigtts', label: '儒雅青年' },
  { id: 'multi_male_liufei2_v3_uranus_bigtts', label: '刘飞 · 男声' },
  { id: 'multi_male_aojiaobazong_v3_uranus_bigtts', label: '傲娇霸总' },
  { id: 'multi_male_liangsangmengzai_v3_uranus_bigtts', label: '亮嗓萌仔' },
  { id: 'multi_male_tiancaitongsheng_v3_uranus_bigtts', label: '天才童声' },
  { id: 'multi_male_naiqimengwa_v3_uranus_bigtts', label: '奶气萌娃' },
]

export const inject = ['webServer']

/**
 * Resolve the Doubao API Key.
 *
 * The stored file wins because it is what the settings panel writes. The
 * environment is the fallback, so one machine can be provisioned once with
 * VOLCENGINE_API_KEY and never be asked again. Nothing here can invent a key:
 * it has to come from a Volcengine account with TTS 3.0 enabled.
 */
async function loadConfig() {
  let parsed = {}
  try {
    parsed = JSON.parse(await readFile(CONFIG_PATH, 'utf8')) || {}
  } catch (error) {
    // Migrate a config saved by the pre-rename bundle; a missing file is not
    // fatal, because the key may come from the environment instead.
    try { parsed = JSON.parse(await readFile(LEGACY_CONFIG_PATH, 'utf8')) || {} } catch (ignored) { parsed = {} }
  }
  const stored = typeof parsed.apiKey === 'string' ? parsed.apiKey.trim() : ''
  const fromEnv = String(process.env.VOLCENGINE_API_KEY || process.env.DOUBAO_API_KEY || '').trim()
  const apiKey = stored.length > 0 ? stored : fromEnv
  if (apiKey.length === 0) {
    throw new Error('missing apiKey: save one in ' + CONFIG_PATH + ' or export VOLCENGINE_API_KEY')
  }
  return { ...parsed, apiKey }
}

function json(value, status = 200) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  })
}

/**
 * Synthesize one short text and return the concatenated MP3 chunks.
 * @param text - plain text for one sentence-sized chunk.
 * @param voice - voice id accepted by the 3.0 endpoint.
 * @returns MP3 bytes.
 */
async function synthesize(text, voice, speed) {
  const config = await loadConfig()
  const voiceId = VOICES.some((item) => item.id === voice) ? voice : VOICES[0].id
  const rate = Number.isFinite(speed) ? Math.min(2, Math.max(0.5, speed)) : 1
  const response = await fetch(`${ENDPOINT}/${encodeURIComponent(voiceId)}/streaming`, {
    method: 'POST',
    headers: { 'X-Api-Key': config.apiKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text,
      model_id: MODEL_ID,
      enable_subtitle: false,
      voice_settings: { speed: rate },
    }),
  })
  if (!response.ok || response.body === null) {
    const detail = await response.text().catch(() => '')
    throw new Error(`volcengine ${response.status}: ${detail.slice(0, 200)}`)
  }
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  const chunks = []
  let buffer = ''
  const accept = (raw) => {
    const line = raw.trim()
    if (!line) return
    let frame
    try { frame = JSON.parse(line) } catch (error) { return }
    if (frame.event === 'audio' && typeof frame.audio === 'string') {
      chunks.push(Buffer.from(frame.audio, 'base64'))
    } else if (frame.event === 'error') {
      throw new Error('volcengine stream error: ' + JSON.stringify(frame.error).slice(0, 200))
    }
  }
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let index
    while ((index = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, index)
      buffer = buffer.slice(index + 1)
      accept(line)
    }
  }
  // The last frame may end without a newline; dropping it would truncate the audio.
  buffer += decoder.decode()
  accept(buffer)
  if (chunks.length === 0) throw new Error('volcengine returned no audio')
  return Buffer.concat(chunks)
}

/** Cut at a code-unit boundary that does not split a surrogate pair. */
function clampText(text, max) {
  if (text.length <= max) return text
  const cut = text.slice(0, max)
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut
}

async function resource(request) {
  const url = new URL(request.url)
  if (url.pathname === ROUTE_PREFIX + '/voices') {
    let configured = true
    try { await loadConfig() } catch (error) { configured = false }
    return json({ configured, voices: VOICES, model: MODEL_ID })
  }
  if (url.pathname === ROUTE_PREFIX + '/config') {
    let configured = true
    try { await loadConfig() } catch (error) { configured = false }
    return json({ configured, path: CONFIG_PATH })
  }
  if (url.pathname !== ROUTE_PREFIX + '/tts') return new Response('not found', { status: 404 })
  const text = (url.searchParams.get('text') || '').trim()
  if (!text) return new Response('text required', { status: 400 })
  const voice = url.searchParams.get('voice') || VOICES[0].id
  // searchParams.get() is null when absent and Number(null) is 0, which used to
  // clamp every rate-less request to half speed.
  const rateParam = url.searchParams.get('rate')
  const speed = rateParam === null || rateParam === '' ? 1 : Number(rateParam)
  try {
    const audio = await synthesize(clampText(text, 500), voice, speed)
    return new Response(audio, {
      headers: { 'content-type': 'audio/mpeg', 'content-length': String(audio.length), 'cache-control': 'no-store' },
    })
  } catch (error) {
    return json({ error: String((error && error.message) || error) }, 502)
  }
}

/** Node-handler route: the resource carrier only answers GET/HEAD, so saving needs a real handler. */
async function configHandler(req, res) {
  const send = (status, payload) => {
    const body = JSON.stringify(payload)
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' })
    res.end(body)
  }
  if (req.method === 'GET') {
    let configured = true
    try { await loadConfig() } catch (error) { configured = false }
    send(200, { configured, path: CONFIG_PATH })
    return
  }
  if (req.method !== 'POST') {
    res.writeHead(405, { allow: 'GET, POST' })
    res.end()
    return
  }
  // A write must come from this application's own page. `text/plain` would need no
  // CORS preflight, so any site in the browser could otherwise replace the key.
  const origin = req.headers.origin
  if (typeof origin === 'string' && origin !== '') {
    let originHost
    try { originHost = new URL(origin).host } catch (error) { originHost = undefined }
    if (originHost !== req.headers.host) {
      send(403, { error: 'cross-origin write rejected' })
      return
    }
  }
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    send(415, { error: 'content-type must be application/json' })
    return
  }
  const chunks = []
  for await (const chunk of req) chunks.push(chunk)
  let payload
  try { payload = JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch (error) {
    send(400, { error: 'invalid json' })
    return
  }
  const apiKey = typeof payload.apiKey === 'string' ? payload.apiKey.trim() : ''
  if (apiKey.length < 8) {
    send(400, { error: 'API Key 太短' })
    return
  }
  let current = {}
  try { current = await loadConfig() } catch (error) { /* first run */ }
  const next = { ...current, provider: 'volcengine-doubao', apiKey }
  try {
    await mkdir(dirname(CONFIG_PATH), { recursive: true })
    await writeFile(CONFIG_PATH, JSON.stringify(next, null, 2), 'utf8')
    send(200, { ok: true, path: CONFIG_PATH })
  } catch (error) {
    send(500, { error: String((error && error.message) || error) })
  }
}

/**
 * Start the local recognizer as soon as the Host runs.
 *
 * The SenseVoice model is ~230 MB and only arrives on first use, so without this
 * the first wake word waits for the download. Preparing from the Host means it
 * happens even when no page is open. Set LINGLONG_VOICE_AUTOPREPARE=0 to skip.
 */
function warmRecognizer(ctx) {
  if (process.env.LINGLONG_VOICE_AUTOPREPARE === '0') return
  ctx.inject(['speechToText'], (scope) => {
    let timer = 0
    const prepare = (attempt) => {
      timer = 0
      try {
        const providers = scope.speechToText.listProviders() || []
        const provider = providers.find((item) => item.location === 'host-local') || providers[0]
        // Providers register during their own activation, which may land after
        // this one; a few retries cover that ordering.
        if (!provider) {
          if (attempt < 5) timer = setTimeout(() => prepare(attempt + 1), 2000)
          return
        }
        scope.speechToText.prepare(provider.id)
      } catch (error) { /* preparation is best effort, never fatal */ }
    }
    prepare(0)
    // The retry loop must not outlive the plugin.
    scope.effect(() => () => { if (timer) clearTimeout(timer) })
  })
}

export function apply(ctx) {
  ctx.effect(() => ctx.webServer.register({ kind: 'prefix', path: ROUTE_PREFIX, resource }))
  ctx.effect(() => ctx.webServer.register({ kind: 'exact', path: ROUTE_PREFIX + '/config', handler: configHandler }))
  warmRecognizer(ctx)
}
