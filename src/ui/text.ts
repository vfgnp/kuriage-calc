// 画面の文言（画面設計書 2〜7章）。部品に直接書かず、ここにまとめる。
import type { LoadErrorCode } from '../app/ports';
import type { ToastCode } from '../app/store/ui';
import type { ApproxReason } from '../domain/types';
import type { FieldMessage } from '../app/helpers';
import { yen } from './format';

export const APP_NAME = '繰上返済タイミング計算';

/** SPEC 6章の文そのまま。変えない。 */
export const DISCLAIMER =
  '簡易計算です。金利の予想は仮定であり実際とは異なります。金利が変わったら入力を直して計算し直してください。控除の適用可否や金額は税理士・税務署、繰上返済の条件は金融機関で確認してください。最終判断は金融機関やFPなどの専門家と行ってください。';

export const ASSUMPTIONS =
  '計算の前提：金利は年単位で切り替え、毎月の返済は元利均等で計算します。繰上返済は「今すぐ」と毎年1月の候補に、1万円単位（1回1万円以上）で行います。控除は12月末の残高で計算します。';

export const FIELD_LABEL: Record<string, string> = {
  balance: '今の残高',
  termYears: '残りの返済期間',
  termMonths: '残りの返済期間（月）',
  monthlyPayment: '今の毎月の返済額',
  nextReviewYears: '次の返済額見直しまで',
  elapsedYears: '借りてからの経過期間',
  elapsedMonths: '借りてからの経過期間（月）',
  currentMonth: '今は何月か',
  annualBudget: '毎年の予算',
  totalBudget: '総額の上限',
  fee: '手数料（1回あたり）',
  method: '方式',
  deductionRate: '控除率',
  deductionYears: '控除の残り年数',
  deductionCap: '対象残高の上限',
  taxLimit: '1年に引ける税額の上限',
  incomeTax: '所得税額',
  taxableIncome: '課税総所得金額',
};

export const HINT = {
  monthlyPaymentBlank: '空欄なら毎年の金利から自動で計算します',
  annualBudget: '使わなかった分は翌年以降に繰り越せます',
  totalBudget: 'ローン全体で繰上返済できる合計',
  unitNote: '1回の最低額と金額の単位は、どちらも1万円です',
  deductionYears: '今年（12月末の分）を含めて数えます',
  taxLimit: '所得税＋住民税（住民税は最大9.75万円）',
  incomeTax: '源泉徴収票の源泉徴収税額など。控除を引く前の額',
};

const num = (v: number | undefined) => (v === undefined ? '' : String(v));

/** 欄の下に出すメッセージ（画面設計書 7.1）。文頭の記号で種類も伝える。 */
export function messageText(m: FieldMessage): string {
  const p = m.params ?? {};
  switch (m.code) {
    case 'E-01':
      return '残高を入れてください（1万円以上）';
    case 'E-02':
      return '残りの返済期間を1か月以上にしてください';
    case 'C-01':
      return `${num(p.value)}として計算しています（入れられるのは${num(p.min)}〜${num(p.max)}）`;
    case 'C-02':
      return '0として計算しています';
    case 'C-03':
      return `${num(p.value)}として計算しています（${p.frac ? `小数第${p.frac}位まで` : '整数まで'}）`;
    case 'C-04':
      return '「何年後から」が重なっています。後の行の金利を使っています';
    case 'C-05':
      return '数字ではないため、空欄として計算しています';
    case 'C-06':
      return '金額または年数がないため、この行は計算に含めていません';
    case 'W-01':
      return '控除の残り年数を確かめてください（借りてからの年数と合わせると14年を超えています）';
    case 'W-02':
      return '毎月の返済額が今の利息より少ないため、未払利息が積み上がります';
  }
}

export const MARK = { error: '×', adjust: '!', warn: '!' } as const;

export const W03 = (when: string, exceed: number) => `予算を超えています（${when}、${yen(exceed)}超過）`;
export const W04 = '完済後の分は計算に含めていません';

export const APPROX_REASON: Record<ApproxReason, string> = {
  unpaidInterest: '未払利息があるため',
  paymentCap125: '返済額軽減型で125%ルールがかかるため',
  solverTimeout: '時間内に解けなかったため',
};
export const I01 = (reason: ApproxReason) => `近似です（理由：${APPROX_REASON[reason]}）`;
export const I02 = (year: number) => `${year}年から控除がなくなります（返済期間が10年を下回るため）`;

export const E09 = (fields: string) => `入力を確かめてください（${fields}）`;
export const S02 = '計算に時間がかかりすぎたため中断しました。入力を変えるともう一度計算します';
export const S03 = '計算で問題が起きました。ページを再読み込みしてください';

export const HEADLINE = {
  none: '繰上返済はしないのがいちばん得',
  now: '繰上返済は今すぐがいちばん得',
  at: (when: string) => `繰上返済は${when}がいちばん得`,
  split: (n: number) => `${n}回に分けて返すのがいちばん得`,
  gainNote: '返済総額（控除を差し引いた額）が、繰上返済しない場合よりこれだけ少なくなります',
  repay: (amount: number) => `${yen(amount)}を返す`,
  singleOnly: (when: string, amount: number, g: string) => `1回で返すなら：${when}に${yen(amount)} → ${g}少なくなる`,
};

export const CALCULATING = '計算中…';

/** 繰上返済の方式の説明（ボタンにマウスを乗せる・フォーカスする・タップすると出す）。 */
export const METHOD_HELP = {
  shorten: {
    title: '期間短縮型',
    lines: [
      '毎月の返済額はそのままで、返済期間を短くします。',
      '同じ額を返すなら、返済額軽減型より利息が多く減ります。',
      '借りてから完済までが10年未満になると、その年から住宅ローン控除を受けられなくなります（10年要件）。この計算に含めています。',
    ],
  },
  reduce: {
    title: '返済額軽減型',
    lines: [
      '返済期間はそのままで、毎月の返済額を下げます。',
      '減る利息は期間短縮型より少なめですが、毎月の負担が軽くなり、10年要件で控除が止まることはありません。',
      '繰上返済した月に、残りの元金を満期までに返し終わる額で、毎月の返済額を計算し直します。',
    ],
  },
} as const;

/** W-02 のとき、結果の上に出す注意（残高の桁の入れ間違いに気づけるように）。 */
export const PAYMENT_SHORT = {
  title: '残高の桁を確かめてください',
  body: (balance: string, interest: string, payment: string) =>
    `残高 ${balance}だと、最初の毎月の利息は約${interest}で、毎月の返済額 ${payment}より多くなります。このままでは元金が減らず、利息が積み上がるので、結果が極端な数字になります。`,
  toBalance: '残高の欄へ',
};

/** 残高と控除の満額ライン（OUT-23）。 */
export const DEDUCTION_VIEW = {
  title: '残高と住宅ローン控除の満額ライン',
  base: '繰上返済しない',
  plan: '最適な計画',
  lineLegend: (v: string, amount: string) => `満額ライン ${v}（控除${amount}万円/年）`,
  band: (lastYear: number) => `控除を受ける期間（〜${lastYear}年）`,
  thisYear: '今年',
  man: (v: number) => v.toLocaleString('ja-JP'),
  balanceAxis: 'ローン残高（万円・各年12月末）',
  yearAxis: '年',
  yearAxisDeduction: '年',
  deductionAxis: '控除（万円/年）',
  fullShort: '満額',
  endBase: 'しない',
  endPlan: '最適な計画',
  totalTitle: '控除の合計',
  totalBase: (v: string) => `しない ${v}`,
  totalPlan: (v: string) => `計画 ${v}`,
  prepayNote: (now: boolean, amount: string) => `${now ? '今すぐ' : '1月に'}${amount}返す`,
  prepayLegend: (list: string) => `点線＝返す時期（${list}）`,
  paidOff: '完済',
  tipIdle: (balance: string) => `今の残高 ${balance}。グラフの年を押すと、その年末の残高と控除が出ます`,
  balanceLabel: '年末の残高と、控除を満額もらえる残高の線',
  deductionTitle: '毎年もらえる住宅ローン控除',
  deductionLabel: '年ごとの控除額と満額の線',
  tableCaption: '年末の残高と控除額',
  tip: (year: number, base: string, plan: string | null, dBase: string | null, dPlan: string | null) =>
    `${year}年末 残高 ${base}${plan ? `／計画 ${plan}` : ''}${dBase ? `・控除 ${dBase}${dPlan ? `／${dPlan}` : ''}万円` : ''}`,
  lineWhy: (line: string, amount: string, why: string) =>
    `年末の残高が${line}以上なら、控除は満額の${amount}万円です（${why}）。これより上の分は、繰上返済しても控除が減りません。`,
  byCap: (cap: string) => `控除の対象になる残高の上限 ${cap}`,
  byTax: (taxLimit: number, rate: string) => `引ける税額の上限 ${taxLimit}万円 ÷ 控除率 ${rate}`,
  when: (who: string, year: number | null) =>
    year === null ? `${who}：控除を受ける間、満額ラインを下回りません` : `${who}：${year}年末に満額ラインを下回り、その年から控除が減ります`,
  tradeoff: (lost: string, saved: string, gain: string) =>
    `最適な計画では、控除が合計${lost}減りますが、利息が${saved}減るので、返済総額は${gain}少なくなります。`,
  noLoss: '最適な計画では、満額ラインより上の分だけを返すので、控除は減りません。',
  noDeduction: '控除の入力がない（または残り0年）ので、満額ラインは描いていません。',
};

const LOAD_ERROR: Record<LoadErrorCode, string> = {
  tooLarge: '読み込めませんでした（ファイルが1 MBを超えています）',
  invalid: '読み込めませんでした（このアプリのデータではないか、壊れています）',
  newerVersion: '読み込めませんでした（新しい版のアプリで作られたデータです。ページを再読み込みして更新してください）',
  brokenUrl: '読み込めませんでした（URL が途中で切れているか、壊れています）',
  noScenarios: 'ファイルにシナリオがありません',
};

export function toastText(code: ToastCode, value?: number): string {
  switch (code) {
    case 'saved':
      return '保存しました';
    case 'duplicated':
      return '複製しました';
    case 'deleted':
      return '削除しました';
    case 'urlCopied':
      return 'URL をコピーしました。この URL には入力した金額が含まれます';
    case 'urlShared':
      return 'URL を共有しました。この URL には入力した金額が含まれます';
    case 'loaded':
      return '読み込みました';
    case 'loadedKept':
      return '読み込みました。前の入力は「保存していない入力」のシナリオに保存しました';
    case 'imported':
      return `${value ?? 0}件追加しました`;
    case 'clearedAll':
      return 'すべて削除しました';
    case 'taxLimitSet':
      return `上限を${value ?? 0}万円にしました`;
    case 'diagnosticsCopied':
      return '診断情報をコピーしました';
    case 'D-04':
      return '保存できるシナリオは50件までです。使わないシナリオを削除してください';
    case 'S-01':
      return 'この端末には保存できません。残したいときは JSON で書き出してください';
    case 'S-04':
      return 'コピーできませんでした';
    case 'S-05':
      return '保存したデータの一部が読めなかったため、既定値で始めました';
    default:
      return LOAD_ERROR[code];
  }
}

export const NAME_ERROR = {
  'D-01': '名前を入れてください',
  'D-02': '名前は40文字以内にしてください',
  'D-03': '同じ名前のシナリオがあります。ほかの名前にしてください',
} as const;

export const L06 = (room: number) => `あと${room}件まで追加できます。選ぶ数を減らしてください`;

export const UNSAVED_NAME = '保存していない入力';

export const KPI = {
  total: '返済総額（控除を差し引いた額）',
  totalSub: '元金 ＋ 利息 ＋ 手数料 − 控除。左がしない場合、右が最適な計画',
  interest: '減る利息',
  deduction: '減る控除',
  fromTo: (a: string, b: string) => `${a} → ${b}`,
  exceeds: '金利が控除率を超える年',
  exceedsSub: (rate: string) => `控除率 ${rate}`,
  lump: '最後に一括で残る額',
  lumpSub: '満期の時点で残る元金と未払利息',
};

export const PLAN_NAME = {
  base: 'しない',
  single: '1回だけの最適',
  budget: '分けた最適',
  manual: '自分で決めた計画',
} as const;

export const COMPARE_ROWS = {
  prepay: '繰上返済',
  count: '回数・合計額',
  interest: '利息総額',
  deduction: '控除額',
  fees: '手数料',
  net: '実質負担',
  gain: '得する額',
  payoff: '完済の時期',
  lump: '最後に一括で残る額',
  notes: '注意',
};
