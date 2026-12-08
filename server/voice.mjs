const model = 'eleven_multilingual_v2';
const root = 'https://api.elevenlabs.io';
const voiceIdPattern = /^[a-zA-Z0-9_-]{1,80}$/;
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
export function createVoiceService(apiKey, request = fetch) {
  const key = apiKey?.trim();
  async function call(path, options = {}) {
    if (!key) fail(503, 'Save your ElevenLabs API key in Cast & Voices, or set ELEVENLABS_API_KEY on the local server.');
    let response;
    try {
      response = await request(root + path, {
        ...options, redirect: 'error', signal: options.signal ?? AbortSignal.timeout(25000),
        headers: { 'xi-api-key': key, ...options.headers },
      });
    } catch {
      fail(502, 'Could not reach ElevenLabs. Try again.');
    }
    if (response.status === 401 || response.status === 403) fail(403, 'ElevenLabs rejected the key or its permissions.');
    if (response.status === 429) fail(429, 'ElevenLabs rate limit reached. Try again later.');
    if (!response.ok) fail(502, 'ElevenLabs could not complete this request. Check the voice ID and account quota.');
    return response;
  }
  return {
    configured: Boolean(key),
    async test() { await (await call('/v1/models')).body?.cancel(); },
    async listVoices() {
      const voices = new Map();
      const usedTokens = new Set();
      const params = new URLSearchParams({page_size:'100',include_total_count:'false'});
      const signal = AbortSignal.timeout(25000);
      for (let page=0; page<50; page++) {
        const response = await call('/v2/voices?' + params, {signal});
        const result = await response.json().catch(()=>null);
        if (!Array.isArray(result?.voices) || typeof result.has_more !== 'boolean')
          fail(502, 'ElevenLabs returned an invalid voice catalogue.');
        for (const voice of result.voices) {
          const voiceId = voice?.voice_id;
          const name = typeof voice?.name === 'string' && voice.name.trim().slice(0,120);
          if (typeof voiceId !== 'string' || !voiceIdPattern.test(voiceId) || !name || voices.has(voiceId)) continue;
          const gender = typeof voice.labels?.gender === 'string' && voice.labels.gender.trim().toLowerCase().slice(0,48);
          voices.set(voiceId, {voiceId,name,...(gender ? {gender} : {})});
        }
        if (!result.has_more) return [...voices.values()];
        const next = result.next_page_token;
        if (typeof next !== 'string' || !next.length || next.length>2048 || usedTokens.has(next))
          fail(502, 'ElevenLabs could not finish loading the voice catalogue.');
        usedTokens.add(next);
        params.set('next_page_token',next);
      }
      fail(502, 'The ElevenLabs voice catalogue is too large to load at once.');
    },
    async synthesize(input) {
      const { voiceId, text } = input ?? {};
      if (typeof voiceId !== 'string' || !voiceIdPattern.test(voiceId) ||
          typeof text !== 'string' || !text.trim() || text.length > 500)
        fail(400, 'Enter a voice ID and a dialogue line of up to 500 characters.');
      const response = await call('/v1/text-to-speech/' + voiceId + '?output_format=mp3_44100_128', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }),
      });
      if (!response.headers.get('content-type')?.startsWith('audio/')) fail(502, 'ElevenLabs did not return audio.');
      return Buffer.from(await response.arrayBuffer());
    },
  };
}
