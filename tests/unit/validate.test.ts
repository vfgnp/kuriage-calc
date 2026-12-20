// 画面設計書 6章の入力チェック（V-01〜V-32）と、入力の整形。
import { DEFAULT_INPUT } from '../../src/domain/defaults';
import { defaultRaw, fromStored, sanitize, toStored, withinIntDigits, type RawInput } from '../../src/domain/raw';
import { taxLimitFrom, validate } from '../../src/domain/validate';

let n = 0;
const newId = () => `r${++n}`;
const base = () => defaultRaw(newId);
const codes = (raw: RawInput, field?: string) =>
  validate(raw)
    .messages.filter((m) => field === undefined || m.field === field)
    .map((m) => m.code);

describe('既定値', () => {
  it('既定値の画面の入力は、計算の既定値と同じ入力になる', () => {
    const v = validate(base());
    expect(v.messages).toEqual([]);
    expect(v.input).toEqual(DEFAULT_INPUT);
  });
});

describe('整形（3章）', () => {
  it('全角の数字・小数点・マイナスを半角に直し、カンマと空白を除く', () => {
    expect(sanitize('３，５００．５')).toBe('3500.5');
    expect(sanitize(' 1,000 ')).toBe('1000');
    expect(sanitize('－２')).toBe('-2');
  });
  it('「3.」は 3 として扱う', () => {
    const v = validate({ ...base(), fee: '3.' });
    expect(v.input?.fee).toBe(3);
    expect(codes({ ...base(), fee: '3.' }, 'fee')).toEqual([]);
  });
  it('整数部の桁を超える文字は受け付けない', () => {
    expect(withinIntDigits('999999', 6)).toBe(true);
    expect(withinIntDigits('1000000', 6)).toBe(false);
    expect(withinIntDigits('１２３', 2)).toBe(false);
    expect(withinIntDigits('00012', 2)).toBe(true);
  });
});

describe('エラー（計算を止める）', () => {
  it.each(['', '0', '-5', 'abc'])('V-01 残高「%s」はエラー', (t) => {
    const v = validate({ ...base(), balance: t });
    expect(v.input).toBeNull();
    expect(v.errorFields).toEqual(['balance']);
    expect(codes({ ...base(), balance: t }, 'balance')).toEqual(['E-01']);
  });
  it('V-02 残りの返済期間が合わせて0か月（空欄は0）ならエラー', () => {
    const v = validate({ ...base(), termYears: '', termMonths: '0' });
    expect(v.input).toBeNull();
    expect(v.messages.map((m) => m.code)).toEqual(['E-02']);
  });
  it('V-02 年が0でも月があれば計算する', () => {
    expect(validate({ ...base(), termYears: '0', termMonths: '6' }).input?.termMonths).toBe(6);
  });
});

describe('調整（値を直して続ける）', () => {
  it('V-11 小数部の桁を超えたら四捨五入する', () => {
    const v = validate({ ...base(), fee: '1.26' });
    expect(v.input?.fee).toBe(1.3);
    expect(v.messages).toContainEqual(expect.objectContaining({ field: 'fee', code: 'C-03', params: { value: 1.3, frac: 1 } }));
  });
  it('V-12 範囲の外は端の値にする（見直しまで8年 → 5年、控除の残り20年 → 13年）', () => {
    const raw = { ...base(), monthlyPayment: '12', nextReviewYears: '8', deductionYears: '20' };
    const v = validate(raw);
    expect(v.input?.nextReviewYears).toBe(5);
    expect(v.input?.deduction.years).toBe(13);
    expect(codes(raw, 'nextReviewYears')).toEqual(['C-01']);
  });
  it('V-13 空欄・数値でない・マイナスは0として計算する', () => {
    for (const t of ['', 'x', '-3']) {
      const v = validate({ ...base(), annualBudget: t });
      expect(v.input?.annualBudget).toBe(0);
      expect(codes({ ...base(), annualBudget: t }, 'annualBudget')).toEqual(['C-02']);
    }
  });
  it('V-14 返済額は空欄なら正しい入力、数値でなければ空欄として扱う', () => {
    expect(codes({ ...base(), monthlyPayment: '' }, 'monthlyPayment')).toEqual([]);
    const v = validate({ ...base(), monthlyPayment: 'abc' });
    expect(v.input?.monthlyPayment).toBeNull();
    expect(codes({ ...base(), monthlyPayment: 'abc' }, 'monthlyPayment')).toEqual(['C-05']);
  });
  it('V-15 同じ「何年後から」は後の行の金利を使う', () => {
    const raw = base();
    const rates = [...raw.rates, { id: 'dup', fromYear: '5', rate: '3.0' }];
    const v = validate({ ...raw, rates });
    expect(codes({ ...raw, rates }, 'rates')).toEqual(['C-04']);
    // normalize 後の金利の表で、5年後からは 3.0%
    expect(v.input?.rates.filter((r) => r.fromYear === 5).at(-1)?.annualRate).toBeCloseTo(0.03);
  });
  it('V-16 返済額が空欄なら見直しまでの年数は使わず、メッセージも出さない', () => {
    const v = validate({ ...base(), nextReviewYears: 'abc' });
    expect(v.input?.nextReviewYears).toBe(0);
    expect(codes({ ...base(), nextReviewYears: 'abc' }, 'nextReviewYears')).toEqual([]);
  });
  it('V-17 計画の金額・年数が0・空欄・数値でなければ、その行を計算に含めない', () => {
    const raw: RawInput = {
      ...base(),
      manualPlan: [
        { id: 'a', type: 'once', slot: 1, amount: '0' },
        { id: 'b', type: 'yearly', startSlot: 2, years: '', amount: '50' },
        { id: 'c', type: 'yearly', startSlot: 2, years: '3', amount: '50' },
      ],
    };
    const v = validate(raw);
    expect(v.input?.manualPlan).toEqual([{ kind: 'yearly', startSlot: 2, years: 3, amount: 50 }]);
    expect(codes(raw, 'manual.a')).toEqual(['C-06']);
    expect(codes(raw, 'manual.b')).toEqual(['C-06']);
  });
});

describe('警告', () => {
  it('V-31 経過年数 ＋ 控除の残り年数 が 14 を超える', () => {
    expect(codes({ ...base(), elapsedYears: '4', deductionYears: '11' }, 'deductionYears')).toEqual(['W-01']);
    expect(codes({ ...base(), elapsedYears: '3', deductionYears: '11' }, 'deductionYears')).toEqual([]);
  });
  it('V-32 毎月の返済額が今の利息より少ない', () => {
    // 3500万円 × 1% ÷ 12 ≒ 2.92万円
    expect(codes({ ...base(), monthlyPayment: '2.5' }, 'monthlyPayment')).toEqual(['W-02']);
    expect(codes({ ...base(), monthlyPayment: '3' }, 'monthlyPayment')).toEqual([]);
  });
});

describe('保存形式との変換', () => {
  it('画面の入力 → 保存形式 → 画面の入力 で値が変わらない', () => {
    const raw: RawInput = {
      ...base(),
      monthlyPayment: '10.5',
      incomeTax: 'abc',
      manualPlan: [{ id: 'x', type: 'yearly', startSlot: 1, years: '2', amount: '30' }],
    };
    const stored = toStored(raw);
    expect(stored.monthlyPayment).toBe(10.5);
    expect(stored.incomeTax).toBeNull();
    expect(toStored(fromStored(stored, newId))).toEqual(stored);
  });
});

describe('控除の上限の計算補助（G-6）', () => {
  it('所得税額 ＋ min(課税総所得金額 × 5%, 9.75万円)', () => {
    expect(taxLimitFrom({ ...base(), incomeTax: '20', taxableIncome: '100' })).toBe(25);
    expect(taxLimitFrom({ ...base(), incomeTax: '20', taxableIncome: '400' })).toBe(29.75);
    expect(taxLimitFrom({ ...base(), incomeTax: '20', taxableIncome: '' })).toBeNull();
  });
});
