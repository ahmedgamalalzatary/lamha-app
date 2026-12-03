import { SearchLogBuffer } from '../../../../src/modules/catalog/search-log.js';

/** Load test F7 (2026-12-03): one insert per search was the most frequent small write at peak. */
function setup(nodeEnv = 'production') {
  const catalog = { logSearches: vi.fn(async (_terms: string[]) => undefined) };
  return { buffer: new SearchLogBuffer(catalog as never, { get: () => nodeEnv } as never), catalog };
}

describe('search words written in batches (load test F7)', () => {
  it('keeps words until a flush, then writes them in one insert', async () => {
    const { buffer, catalog } = setup();
    buffer.add('pizza');
    buffer.add('koshary');
    expect(catalog.logSearches).not.toHaveBeenCalled();
    await buffer.flush();
    expect(catalog.logSearches).toHaveBeenCalledTimes(1);
    expect(catalog.logSearches).toHaveBeenCalledWith(['pizza', 'koshary']);
  });

  it('writes at once when 200 words wait', async () => {
    const { buffer, catalog } = setup();
    for (let i = 0; i < 199; i++) buffer.add(`w${i}`);
    expect(catalog.logSearches).not.toHaveBeenCalled();
    buffer.add('last');
    await vi.waitFor(() => expect(catalog.logSearches).toHaveBeenCalledTimes(1));
    expect(catalog.logSearches.mock.calls[0]![0]).toHaveLength(200);
  });

  it('in tests, writes each word at once', async () => {
    const { buffer, catalog } = setup('test');
    buffer.add('a');
    await buffer.flush();
    expect(catalog.logSearches).toHaveBeenCalledWith(['a']);
  });

  it('a flush waits for a write still running', async () => {
    const { buffer, catalog } = setup();
    let finish!: () => void;
    catalog.logSearches.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    buffer.add('a');
    const first = buffer.flush();
    let waited = false;
    const second = buffer.flush().then(() => (waited = true));
    await Promise.resolve();
    expect(waited).toBe(false);
    finish();
    await Promise.all([first, second]);
    expect(waited).toBe(true);
  });

  it('writes nothing when there is nothing', async () => {
    const { buffer, catalog } = setup();
    await buffer.flush();
    expect(catalog.logSearches).not.toHaveBeenCalled();
  });

  it('a failed write does not fail anyone, and those words are not written twice', async () => {
    const { buffer, catalog } = setup();
    catalog.logSearches.mockRejectedValueOnce(new Error('db down'));
    buffer.add('a');
    await expect(buffer.flush()).resolves.toBeUndefined();
    buffer.add('b');
    await buffer.flush();
    expect(catalog.logSearches).toHaveBeenLastCalledWith(['b']);
  });

  it('writes what is left when the API stops', async () => {
    const { buffer, catalog } = setup();
    buffer.add('a');
    await buffer.onModuleDestroy();
    expect(catalog.logSearches).toHaveBeenCalledWith(['a']);
  });
});
