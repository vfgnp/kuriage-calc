// URL・JSON の書き出しと読み込み（外部設計書 T9、画面設計書 V-51〜V-55）。
import * as fc from 'fast-check';
import { DEFAULT_STORED, FORMAT_VERSION, type StoredInput } from '../../src/domain/raw';
import { exportFileName, exportText, isoLocal, readJsonFile } from '../../src/infra/share/jsonFile';
import { MAX_URL_PAYLOAD, decodeInput, encodeInput, toBase64Url } from '../../src/infra/share/urlCodec';

const numOrNull = fc.oneof(
  fc.constant(null),
  // JSON は -0 を 0 にするので、-0 は作らない（画面からの保存でも 0 にそろえる）
  fc.double({ min: -1e6, max: 1e6, noNaN: true, noDefaultInfinity: true }).map((v) => (v === 0 ? 0 : v)),
);
const storedArb: fc.Arbitrary<StoredInput> = fc.record({
  ...Object.fromEntries(Object.keys(DEFAULT_STORED).filter((k) => typeof (DEFAULT_STORED as Record<string, unknown>)[k] !== 'object' || (DEFAULT_STORED as Record<string, unknown>)[k] === null).filter((k) => !['currentMonth', 'method'].includes(k)).map((k) => [k, numOrNull])),
  currentMonth: fc.integer({ min: 1, max: 12 }),
  method: fc.constantFrom('shorten' as const, 'reduce' as const),
  rates: fc.array(fc.record({ fromYear: numOrNull, rate: numOrNull }), { minLength: 1, maxLength: 20 }),
  manualPlan: fc.array(
    fc.oneof(
      fc.record({ type: fc.constant('once' as const), slot: fc.integer({ min: 0, max: 60 }), amount: numOrNull }),
      fc.record({ type: fc.constant('yearly' as const), startSlot: fc.integer({ min: 0, max: 60 }), years: numOrNull, amount: numOrNull }),
    ),
    { maxLength: 30 },
  ),
}) as unknown as fc.Arbitrary<StoredInput>;

describe('URL（#s=）', () => {
  it('T9 書き出した入力を読み戻すと、元とまったく同じになる', async () => {
    await fc.assert(
      fc.asyncProperty(storedArb, async (input) => {
        const payload = await encodeInput(input);
        expect(payload.startsWith('z')).toBe(true);
        const back = await decodeInput(payload);
        expect(back).toEqual({ ok: true, value: input });
      }),
      { numRuns: 60 },
    );
  });

  it('既定値の URL は短い', async () => {
    expect((await encodeInput(DEFAULT_STORED)).length).toBeLessThan(400);
  });

  it('壊れた URL・長すぎる URL は読み込まない', async () => {
    const ok = await encodeInput(DEFAULT_STORED);
    expect(await decodeInput(ok.slice(0, ok.length - 10))).toEqual({ ok: false, error: 'brokenUrl' });
    expect(await decodeInput('z!!!')).toEqual({ ok: false, error: 'brokenUrl' });
    expect(await decodeInput('q' + ok.slice(1))).toEqual({ ok: false, error: 'brokenUrl' });
    expect(await decodeInput('z' + 'A'.repeat(MAX_URL_PAYLOAD))).toEqual({ ok: false, error: 'brokenUrl' });
  });

  it('展開すると 64 KB を超えるもの（圧縮爆弾）は途中で止める', async () => {
    const big = new TextEncoder().encode(' '.repeat(200_000));
    const packed = new Uint8Array(await new Response(new Blob([big]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const payload = 'z' + toBase64Url(packed);
    expect(payload.length).toBeLessThan(MAX_URL_PAYLOAD);
    expect(await decodeInput(payload)).toEqual({ ok: false, error: 'brokenUrl' });
  });

  it('新しい版の形式は読み込まない', async () => {
    const json = JSON.stringify({ version: FORMAT_VERSION + 1, data: DEFAULT_STORED });
    expect(await decodeInput('j' + toBase64Url(new TextEncoder().encode(json)))).toEqual({ ok: false, error: 'newerVersion' });
  });

  it('JSON でないもの・形式の違うものは読み込まない', async () => {
    const enc = (s: string) => 'j' + toBase64Url(new TextEncoder().encode(s));
    expect(await decodeInput(enc('hello'))).toEqual({ ok: false, error: 'invalid' });
    expect(await decodeInput(enc(JSON.stringify({ version: 1, data: { balance: 'x' } })))).toEqual({ ok: false, error: 'invalid' });
  });
});

describe('JSON ファイル', () => {
  const now = new Date(2026, 11, 19, 10, 0, 0);
  const file = (text: string) => new Blob([text], { type: 'application/json' });

  it('ファイル名は kuriage-calc-YYYYMMDD.json', () => {
    expect(exportFileName(now)).toBe('kuriage-calc-20261219.json');
    expect(isoLocal(now)).toMatch(/^2026-12-19T10:00:00[+-]\d\d:\d\d$/);
  });

  it('T9 書き出したファイルを読み戻すと同じシナリオになる', async () => {
    const list = [
      { name: '金利がゆっくり上がる場合', savedAt: '2026-12-19T09:58:00+09:00', input: DEFAULT_STORED },
      { name: 'B', savedAt: '', input: { ...DEFAULT_STORED, method: 'reduce' as const } },
    ];
    const text = exportText(list, now);
    expect(JSON.parse(text)).toMatchObject({ app: 'kuriage-calc', version: FORMAT_VERSION });
    expect(await readJsonFile(file(text))).toEqual({ ok: true, value: list });
  });

  it('V-51〜V-55 読み込めないファイル', async () => {
    expect(await readJsonFile(file('x'.repeat(1024 * 1024 + 1)))).toEqual({ ok: false, error: 'tooLarge' });
    expect(await readJsonFile(file('{'))).toEqual({ ok: false, error: 'invalid' });
    expect(await readJsonFile(file(JSON.stringify({ app: 'other', version: 1, scenarios: [] })))).toEqual({ ok: false, error: 'invalid' });
    expect(await readJsonFile(file(JSON.stringify({ app: 'kuriage-calc', version: 2, scenarios: [] })))).toEqual({ ok: false, error: 'newerVersion' });
    expect(await readJsonFile(file(JSON.stringify({ app: 'kuriage-calc', version: 1, scenarios: [] })))).toEqual({ ok: false, error: 'noScenarios' });
    const longName = { app: 'kuriage-calc', version: 1, scenarios: [{ name: 'あ'.repeat(41), input: {} }] };
    expect(await readJsonFile(file(JSON.stringify(longName)))).toEqual({ ok: false, error: 'invalid' });
  });
});
