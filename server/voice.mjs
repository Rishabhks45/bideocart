const model = 'eleven_multilingual_v2';
const root = 'https://api.elevenlabs.io/v1';
function fail(status, message) {
  throw Object.assign(new Error(message), { status });
}
export function createVoiceService(apiKey, request = fetch) {
  const key = apiKey?.trim();
  async function call(path, options = {}) {
    if (!key) fail(503, 'Set ELEVENLABS_API_KEY on the local server, then restart it.');
    let response;
    try {
      response = await request(root + path, {
        ...options, redirect: 'error', signal: AbortSignal.timeout(25000),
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
    async test() { await (await call('/models')).body?.cancel(); },
    async synthesize(input) {
      const { voiceId, text } = input ?? {};
      if (typeof voiceId !== 'string' || !/^[a-zA-Z0-9_-]{1,80}$/.test(voiceId) ||
          typeof text !== 'string' || !text.trim() || text.length > 500)
        fail(400, 'Enter a voice ID and a dialogue line of up to 500 characters.');
      const response = await call('/text-to-speech/' + voiceId + '?output_format=mp3_44100_128', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'audio/mpeg' },
        body: JSON.stringify({ text, model_id: model }),
      });
      if (!response.headers.get('content-type')?.startsWith('audio/')) fail(502, 'ElevenLabs did not return audio.');
      return Buffer.from(await response.arrayBuffer());
    },
  };
}
