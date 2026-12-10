import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('axios', () => ({
  default: {
    post: vi.fn(async () => ({ data: { success: true } })),
    get: vi.fn(async () => ({ data: { ok: 1 } })),
  },
}));

const sse = (lines: object[]) => {
  const enc = new TextEncoder();
  return new Response(new ReadableStream({
    start(c) { for (const l of lines) c.enqueue(enc.encode(`data: ${JSON.stringify(l)}\n\n`)); c.close(); },
  }));
};
const dropped = () => new Response(new ReadableStream({ start(c) { c.error(new TypeError('network error')); } }));

const { runUtsfExtraction } = await import('./standaloneUtsfExtraction');
const file = { file: new File(['x'], 'rates.pdf'), category: 'charges' } as any;

describe('document reading survives a dropped connection', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('retries the stream when the reply is cut, then returns the data', async () => {
    const f = vi.fn().mockResolvedValueOnce(dropped()).mockResolvedValueOnce(sse([{ __done__: true, exitCode: 0, downloadToken: 't1' }]));
    vi.stubGlobal('fetch', f);
    const p = runUtsfExtraction([file], 'acme', () => {});
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ ok: 1 });
    expect(f).toHaveBeenCalledTimes(2);
  });

  it('waits and retries when the first run is still going on the server', async () => {
    const f = vi.fn()
      .mockResolvedValueOnce(sse(['[WARN] Already generating for x', { __done__: true, exitCode: 1 }]))
      .mockResolvedValueOnce(sse([{ __done__: true, exitCode: 0, downloadToken: 't2' }]));
    vi.stubGlobal('fetch', f);
    const p = runUtsfExtraction([file], 'acme', () => {});
    await vi.runAllTimersAsync();
    expect(await p).toEqual({ ok: 1 });
  });

  it('a real processor error is not retried', async () => {
    const f = vi.fn().mockResolvedValue(sse([{ __done__: true, exitCode: 1 }]));
    vi.stubGlobal('fetch', f);
    const p = runUtsfExtraction([file], 'acme', () => {}).catch((e) => e);
    await vi.runAllTimersAsync();
    expect((await p).message).toMatch(/internal error/);
    expect(f).toHaveBeenCalledTimes(1);
  });

  it('gives up after repeated drops', async () => {
    const f = vi.fn().mockImplementation(async () => dropped());
    vi.stubGlobal('fetch', f);
    const p = runUtsfExtraction([file], 'acme', () => {}).catch((e) => e);
    await vi.runAllTimersAsync();
    expect(await p).toBeInstanceOf(TypeError);
    expect(f).toHaveBeenCalledTimes(7);
  });
});
