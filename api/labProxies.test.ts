import test from 'node:test';
import assert from 'node:assert/strict';
import photoHandler from './photo-lab/[action].js';
import songHandler from './song-lab/[action].js';

function createMockRes() {
  const res = {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    setHeader(key: string, val: string) {
      this.headers[key.toLowerCase()] = val;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
    send(payload: unknown) {
      this.body = payload;
      return this;
    },
    end() {
      return this;
    },
  };
  return res;
}

test('Vercel photo-lab serverless proxy routes live BD feed and rejects invalid host', async () => {
  const res = createMockRes();
  await photoHandler(
    {
      method: 'GET',
      url: '/api/photo-lab/featured?category=all&media=all',
      query: { action: 'featured', category: 'all', media: 'all' },
    },
    res
  );
  assert.equal(res.statusCode, 200);
  const payload = res.body as { items: Array<{ id: string; thumbUrl: string }>; source: string; region: string };
  assert.equal(payload.region, 'BD');
  assert.equal(payload.source, 'live');
  assert.ok(payload.items.length > 5);

  const badImgRes = createMockRes();
  await photoHandler(
    {
      method: 'GET',
      url: '/api/photo-lab/image?url=https://evil.example.com/x.jpg',
      query: { action: 'image', url: 'https://evil.example.com/x.jpg' },
    },
    badImgRes
  );
  assert.equal(badImgRes.statusCode, 403);
});

test('Vercel song-lab serverless proxy returns live Bangla & Hindi tracks', async () => {
  const res = createMockRes();
  await songHandler(
    {
      method: 'GET',
      url: '/api/song-lab/featured?category=all',
      query: { action: 'featured', category: 'all' },
    },
    res
  );
  assert.equal(res.statusCode, 200);
  const payload = res.body as { items: Array<{ id: string; audioUrl: string; title: string }>; source: string; region: string };
  assert.equal(payload.region, 'BD');
  assert.equal(payload.source, 'live');
  assert.ok(payload.items.length > 5);
  assert.ok(payload.items[0].audioUrl.startsWith('https://'));
});
