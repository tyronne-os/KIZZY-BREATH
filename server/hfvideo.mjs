/* Client for the private ZeroGPU Spaces: video (hf-space/) and images (image-space/). */
const FILE = (path) => ({ path, meta: { _type: 'gradio.FileData' } });

export function hfVideoClient(spaceUrl, token) {
  const base = String(spaceUrl).replace(/\/$/, '');
  /* The Hugging Face token goes to Hugging Face only: never to a rented server reached through a tunnel. */
  const auth = /^https:\/\/([a-z0-9-]+\.hf\.space|huggingface\.co)(\/|$)/i.test(base) ? { authorization: `Bearer ${token}` } : {};

  async function ok(res, what) {
    if (!res.ok) throw new Error(`Space ${what} failed (HTTP ${res.status})`);
    return res;
  }
  async function upload(buf, name) {
    const fd = new FormData();
    fd.append('files', new Blob([buf]), name);
    const r = await ok(await fetch(`${base}/gradio_api/upload`, { method: 'POST', headers: auth, body: fd, signal: AbortSignal.timeout(120000) }), 'upload');
    return (await r.json())[0];
  }
  async function call(name, data) {
    const start = await ok(await fetch(`${base}/gradio_api/call/${name}`, {
      method: 'POST', headers: { ...auth, 'content-type': 'application/json' },
      body: JSON.stringify({ data }), signal: AbortSignal.timeout(60000),
    }), name);
    const { event_id: id } = await start.json();
    const r = await ok(await fetch(`${base}/gradio_api/call/${name}/${id}`, { headers: auth, signal: AbortSignal.timeout(1200000) }), name);
    const events = (await r.text()).split('\n\n');
    for (const ev of events) {
      const type = ev.match(/^event: (.*)$/m)?.[1];
      const payload = ev.match(/^data: (.*)$/m)?.[1];
      if (type === 'complete') return JSON.parse(payload);
      if (type === 'error') throw new Error(`Space error: ${payload && payload !== 'null' ? payload : 'no detail (check the Space logs and your ZeroGPU quota)'}`);
    }
    throw new Error('Space closed the connection before finishing');
  }
  async function download(file) {
    const f = file.video || file;
    const r = await ok(await fetch(`${base}/gradio_api/file=${f.path}`, { headers: auth, signal: AbortSignal.timeout(300000) }), 'download');
    return Buffer.from(await r.arrayBuffer());
  }

  return {
    /* image: Buffer or null. Returns { video: Buffer, lastFrame: Buffer, seed }. */
    async generate({ image, prompt, negative = '', ratio = 1, seconds = 5, steps = 30, seed = -1 }) {
      const ref = image ? FILE(await upload(image, 'reference.png')) : null;
      const [video, last, used] = await call('generate', [ref, prompt, negative, ratio, seconds, steps, seed]);
      return { video: await download(video), lastFrame: await download(last), seed: used };
    },
    /* Kizzy Vanity Space. flagship=true → Kandinsky 6 Pro job (paid, 1080p + audio); false → Wan 2.2 on ZeroGPU (needs image).
       ratio is '16:9' | '9:16' | '1:1'. Returns { video: Buffer, lastFrame: Buffer, seed }. */
    async beryl({ image, prompt, flagship = true, ratio = '16:9', seconds = 5, seed = -1, negative = '', steps = 6,
                  audio = true, upscale = true, grain = 4 }) {
      const ref = image ? FILE(await upload(image, 'reference.png')) : null;
      const [video, last, used] = await call('beryl', [ref, prompt, flagship, ratio, seconds, seed, negative, steps, audio, upscale, grain]);
      return { video: await download(video), lastFrame: await download(last), seed: used };
    },
    /* Beryl Lite Space (Kandinsky 6 Lite, free ZeroGPU): text or image -> 5 s video with sound. */
    async lite({ image, prompt, ratio = '16:9', seed = -1 }) {
      const ref = image ? FILE(await upload(image, 'reference.png')) : null;
      const [video, used] = await call('generate', [prompt, ref, ratio, seed]);
      return { video: await download(video), seed: used };
    },
    /* Returns { picture: Buffer, seed, gpuSeconds }. */
    async image({ prompt, width = 1024, height = 1024, steps = 4, seed = -1 }) {
      const [picture, used, took] = await call('generate', [prompt, width, height, steps, seed]);
      return { picture: await download(picture), seed: used, gpuSeconds: took };
    },
    async stitch(videos) {
      const refs = [];
      for (let i = 0; i < videos.length; i++) refs.push(FILE(await upload(videos[i], `part${i}.mp4`)));
      const [out] = await call('stitch', [refs]);
      return download(out);
    },
  };
}
