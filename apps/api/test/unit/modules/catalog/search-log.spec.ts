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

  it('in tests, the search waits for its word to be written', async () => {
    const { buffer, catalog } = setup('test');
    await buffer.add('a');
    expect(catalog.logSearches).toHaveBeenCalledWith(['a']);
  });

  it('in tests, a word added while another is being written is written before the search answers (review fix)', async () => {
    const { buffer, catalog } = setup('test');
    let finish!: () => void;
    catalog.logSearches.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    const a = buffer.add('a');
    const b = buffer.add('b');
    finish();
    await Promise.all([a, b]);
    expect(catalog.logSearches).toHaveBeenLastCalledWith(['b']);
  });

  it('in production, a search never waits for the database', async () => {
    const { buffer, catalog } = setup();
    catalog.logSearches.mockImplementation(() => new Promise(() => undefined));
    for (let i = 0; i < 200; i++) await buffer.add(`w${i}`);
    expect(catalog.logSearches).toHaveBeenCalledTimes(1);
  });

  it('a flush while a write runs starts no second one; those words go with the next (stress re-test)', async () => {
    const { buffer, catalog } = setup();
    let finish!: () => void;
    catalog.logSearches.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    buffer.add('a');
    const first = buffer.flush();
    buffer.add('b');
    void buffer.flush();
    void buffer.flush();
    expect(catalog.logSearches).toHaveBeenCalledTimes(1);
    finish();
    await first;
    await buffer.flush();
    expect(catalog.logSearches).toHaveBeenCalledTimes(2);
    expect(catalog.logSearches).toHaveBeenLastCalledWith(['b']);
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

  it('writes what is left when the API stops, after a write still running', async () => {
    const { buffer, catalog } = setup();
    let finish!: () => void;
    catalog.logSearches.mockImplementationOnce(() => new Promise<undefined>((resolve) => (finish = () => resolve(undefined))));
    buffer.add('a');
    void buffer.flush();
    buffer.add('b');
    const stopped = buffer.onModuleDestroy();
    finish();
    await stopped;
    expect(catalog.logSearches).toHaveBeenLastCalledWith(['b']);
  });
});
