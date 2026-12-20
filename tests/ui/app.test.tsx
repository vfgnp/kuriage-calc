// @vitest-environment jsdom
// 画面の部品テスト（基本設計書 10章）：入力 → 表示の更新、メッセージ、見出しの出し分け、ダイアログの流れ。
import { fireEvent, screen, waitFor, within } from '@testing-library/preact';
import { DEFAULT_STORED, FORMAT_VERSION } from '../../src/domain/raw';
import { encodeInput } from '../../src/infra/share/urlCodec';
import { KEYS } from '../../src/infra/storage/scenarioRepository';
import { DISCLAIMER } from '../../src/ui/text';
import { MemoryStorage } from '../fakes';
import { setup } from './setup';

const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const type = (el: HTMLInputElement, text: string) => {
  fireEvent.focus(el);
  el.value = text;
  fireEvent.input(el);
};
const openScenarioMenu = () => fireEvent.click(screen.getByRole('button', { name: /^シナリオ：/ }));
const menuItem = (name: string) => screen.getByRole('button', { name });

describe('起動と既定値', () => {
  it('S5 既定値で「今すぐ」が最適、返済総額が168万円少なくなる（実質負担 758万円 → 590万円）', async () => {
    await setup();
    expect(await screen.findByText('繰上返済は今すぐがいちばん得')).toBeTruthy();
    expect(screen.getByText('168万円', { selector: '.headline-gain' })).toBeTruthy();
    expect(screen.getByText('300万円を返す')).toBeTruthy();
    const kpi = (name: string) => screen.getByText(name).closest('.kpi') as HTMLElement;
    // 返済総額 = 元金 3,500万円 + 実質負担（758万円 → 590万円）
    expect(within(kpi('返済総額（控除を差し引いた額）')).getByText('4,258万円 → 4,090万円')).toBeTruthy();
    expect(within(kpi('減る利息')).getByText('186万円')).toBeTruthy();
    expect(within(kpi('減る控除')).getByText('18万円')).toBeTruthy();
    expect(within(kpi('減る控除')).getByText('221万円 → 203万円')).toBeTruthy();
  });

  it('残高と控除の満額ライン：3,000万円の線と、下回る年を示す', async () => {
    await setup();
    expect(await screen.findByText('残高と住宅ローン控除の満額ライン')).toBeTruthy();
    expect(screen.getByText('満額ライン 3,000万円（控除21.0万円/年）')).toBeTruthy();
    expect(screen.getByText(/年末の残高が3,000万円以上なら、控除は満額の21.0万円です（控除の対象になる残高の上限 3,000万円）/)).toBeTruthy();
    expect(screen.getByText('繰上返済しない：2031年末に満額ラインを下回り、その年から控除が減ります')).toBeTruthy();
    expect(screen.getByText('最適な計画：2028年末に満額ラインを下回り、その年から控除が減ります')).toBeTruthy();
    expect(screen.getByText('最適な計画では、控除が合計18万円減りますが、利息が186万円減るので、返済総額は168万円少なくなります。')).toBeTruthy();
    // 読み上げ用の表：控除の期間（11年）の分だけ控除額が入る
    const table = screen.getByRole('table', { name: '年末の残高と控除額' });
    expect(within(table).getByRole('rowheader', { name: '2026年' })).toBeTruthy();
    const row2036 = within(table).getByRole('rowheader', { name: '2036年' }).closest('tr') as HTMLElement;
    expect(within(row2036).getByText('17.7万円')).toBeTruthy();
    const row2037 = within(table).getByRole('rowheader', { name: '2037年' }).closest('tr') as HTMLElement;
    expect(within(row2037).getAllByText('−')).toHaveLength(2);
  });

  it('グラフに単位と注釈：軸の名前、線の端の残高、返す時期と額、控除の合計', async () => {
    const { view } = await setup();
    await screen.findByText('残高と住宅ローン控除の満額ライン');
    const svgs = view.container.querySelectorAll('.deduction-view svg');
    const balance = svgs[0]!.textContent!;
    expect(balance).toContain('ローン残高（万円・各年12月末）');
    expect(balance).toContain('しない2,237万円');
    expect(balance).toContain('最適な計画1,861万円');
    expect(balance).toContain('今すぐ300万円返す');
    const bars = svgs[1]!.textContent!;
    expect(bars).toContain('控除（万円/年）');
    expect(bars).toContain('しない 221万円');
    expect(bars).toContain('計画 203万円');
    expect(screen.getByText('今の残高 3,500万円。グラフの年を押すと、その年末の残高と控除が出ます')).toBeTruthy();
  });

  it('何回かに分けて返すときは、返す時期と額を凡例に書く', async () => {
    const storage = new MemoryStorage();
    storage.setItem(
      KEYS.current,
      JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, annualBudget: 1000, totalBudget: 3000, monthlyPayment: 10 }, scenarioId: null } }),
    );
    const { view } = await setup({ storage });
    expect(await screen.findByText('点線＝返す時期（今すぐ 1,000万円、2027年1月 1,000万円、2028年1月 1,000万円）')).toBeTruthy();
    expect(view.container.querySelectorAll('.deduction-view .prepay-guide')).toHaveLength(3);
    expect(view.container.querySelector('.deduction-view .note-plan')).toBeNull();
    expect(view.container.querySelectorAll('.deduction-view svg')[0]!.textContent).toContain('最適な計画完済');
  });

  it('グラフの年を押すと、その年末の残高と控除を出す', async () => {
    const { view } = await setup();
    await screen.findByText('残高と住宅ローン控除の満額ライン');
    const hits = view.container.querySelectorAll('.deduction-view svg')[0]!.querySelectorAll('.hit');
    fireEvent.mouseEnter(hits[5]!);
    fireEvent.click(hits[5]!);
    expect(view.container.querySelector('.deduction-view .chart-tip')!.textContent).toBe('2031年末 残高 2,979万円／計画 2,652万円・控除 20.9／18.6万円');
  });

  it('方式のボタンにマウスを乗せる・フォーカスすると説明が出て、離す・Esc で消える', async () => {
    await setup();
    const shorten = screen.getByRole('radio', { name: '期間短縮型' });
    const reduce = screen.getByRole('radio', { name: '返済額軽減型' });
    const tipOf = (r: HTMLElement) => document.getElementById(r.getAttribute('aria-describedby') ?? '')!;
    // 読み上げ用に、閉じていても説明はつながっている
    expect(tipOf(shorten).textContent).toContain('毎月の返済額はそのままで、返済期間を短くします。');
    expect(tipOf(reduce).textContent).toContain('返済期間はそのままで、毎月の返済額を下げます。');
    expect(tipOf(shorten).classList.contains('is-open')).toBe(false);

    fireEvent.mouseEnter(shorten.closest('.radio-wrap')!);
    expect(tipOf(shorten).classList.contains('is-open')).toBe(true);
    fireEvent.mouseLeave(shorten.closest('.radio-wrap')!);
    expect(tipOf(shorten).classList.contains('is-open')).toBe(false);

    fireEvent.focusIn(reduce);
    expect(tipOf(reduce).classList.contains('is-open')).toBe(true);
    expect(tipOf(shorten).classList.contains('is-open')).toBe(false);
    fireEvent.keyDown(reduce, { key: 'Escape' });
    expect(tipOf(reduce).classList.contains('is-open')).toBe(false);

    // タップ（クリック）でも出る
    fireEvent.click(shorten);
    expect(tipOf(shorten).classList.contains('is-open')).toBe(true);
  });

  it('毎月の返済額が利息に足りないときは、結果の上に残高の桁を確かめるよう出す', async () => {
    const storage = new MemoryStorage();
    // 6,315.8万円のつもりで 63,158万円と入れた例（金利 0.75%、毎月17.5万円）
    const rates = [{ fromYear: 0, rate: 0.75 }];
    storage.setItem(
      KEYS.current,
      JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, balance: 63158, monthlyPayment: 17.5, rates }, scenarioId: null } }),
    );
    await setup({ storage });
    expect(await screen.findByText('残高の桁を確かめてください')).toBeTruthy();
    expect(
      screen.getByText('残高 63,158万円だと、最初の毎月の利息は約39.5万円で、毎月の返済額 17.5万円より多くなります。このままでは元金が減らず、利息が積み上がるので、結果が極端な数字になります。'),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '残高の欄へ' }));
    expect(document.activeElement).toBe(field('今の残高'));
  });

  it('返済額が足りていれば、残高の桁の注意は出さない', async () => {
    await setup();
    await screen.findByText('繰上返済は今すぐがいちばん得');
    expect(screen.queryByText('残高の桁を確かめてください')).toBeNull();
  });

  it('税額の上限が小さいときは、上限 ÷ 控除率 が満額ライン', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEYS.current, JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, taxLimit: 14 }, scenarioId: null } }));
    await setup({ storage });
    expect(await screen.findByText('満額ライン 2,000万円（控除14.0万円/年）')).toBeTruthy();
    expect(screen.getByText(/引ける税額の上限 14万円 ÷ 控除率 0.7%/)).toBeTruthy();
  });

  it('免責文は SPEC 6章の文そのままで常に表示する', async () => {
    await setup();
    expect(screen.getByText(DISCLAIMER)).toBeTruthy();
  });

  it('前回の入力で始める', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEYS.current, JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, balance: 2000 }, scenarioId: null } }));
    await setup({ storage });
    expect(field('今の残高').value).toBe('2000');
  });

  it('保存したデータが壊れていたら既定値で始めて知らせる（S-05）', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEYS.scenarios, '[[[');
    await setup({ storage });
    expect(await screen.findByText('保存したデータの一部が読めなかったため、既定値で始めました')).toBeTruthy();
    expect(field('今の残高').value).toBe('3500');
  });
});

describe('入力チェックの表示', () => {
  it('V-01 残高を消しても入力中はエラーを出さず、フォーカスが外れたら出す', async () => {
    await setup();
    const el = field('今の残高');
    type(el, '');
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByText('残高を入れてください（1万円以上）')).toBeNull();
    expect(screen.getByText('繰上返済は今すぐがいちばん得')).toBeTruthy();

    fireEvent.blur(el);
    expect(await screen.findByText('残高を入れてください（1万円以上）')).toBeTruthy();
    expect(el.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('button', { name: '入力を確かめてください（今の残高）' })).toBeTruthy();
    // 金額の欄はすべて「−」
    const kpi = screen.getByText('返済総額（控除を差し引いた額）').closest('.kpi') as HTMLElement;
    expect(within(kpi).getByText('−')).toBeTruthy();

    // 見出しを押すとその欄に移る
    fireEvent.click(screen.getByRole('button', { name: '入力を確かめてください（今の残高）' }));
    expect(document.activeElement).toBe(el);

    type(el, '3500');
    fireEvent.blur(el);
    await waitFor(() => expect(screen.queryByText('残高を入れてください（1万円以上）')).toBeNull());
    expect(await screen.findByText('繰上返済は今すぐがいちばん得')).toBeTruthy();
  });

  it('V-11 小数の桁を超えたら四捨五入して、欄の下で知らせる（入力欄の文字は変えない）', async () => {
    await setup();
    const el = field('手数料（1回あたり）');
    type(el, '１.２６');
    fireEvent.blur(el);
    expect(await screen.findByText('1.3として計算しています（小数第1位まで）')).toBeTruthy();
    expect(el.value).toBe('１.２６');
  });

  it('整数部の桁を超える文字は入力できない', async () => {
    await setup();
    const el = field('今の残高');
    type(el, '1234567');
    expect(el.value).toBe('3500');
  });

  it('上下の矢印キーで刻みの分だけ増減する', async () => {
    await setup();
    const el = field('今の残高');
    fireEvent.keyDown(el, { key: 'ArrowUp' });
    expect(field('今の残高').value).toBe('3510');
  });

  it('返済額が空欄のあいだは「次の返済額見直しまで」を無効にする', async () => {
    await setup();
    expect(field('次の返済額見直しまで').disabled).toBe(true);
    type(field('今の毎月の返済額'), '10');
    await waitFor(() => expect(field('次の返済額見直しまで').disabled).toBe(false));
  });
});

describe('金利の表', () => {
  it('「＋ 行を足す」で最後の行の5年後・同じ金利の行を足し、その欄にフォーカスを移す', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: '＋ 行を足す' }));
    const added = field('5行目 何年後から');
    expect(added.value).toBe('15');
    expect(field('5行目 金利').value).toBe('1.5');
    await waitFor(() => expect(document.activeElement).toBe(added));
  });

  it('1行目は削除できず、「何年後から」は 0 で書き換えられない', async () => {
    await setup();
    expect(screen.queryByRole('button', { name: '1行目を削除' })).toBeNull();
    expect(field('1行目 何年後から').readOnly).toBe(true);
  });

  it('フォーカスが外れたときに「何年後から」の順に並べ替える', async () => {
    await setup();
    const el = field('2行目 何年後から');
    type(el, '7');
    expect(field('2行目 何年後から').value).toBe('7'); // 入力中は動かさない
    fireEvent.blur(el);
    await waitFor(() => expect(field('3行目 何年後から').value).toBe('7'));
    expect(field('2行目 何年後から').value).toBe('5');
  });
});

describe('シナリオ', () => {
  it('名前を付けて保存 → 変更すると「●」→ 上書き保存で消える', async () => {
    const { storage } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    const name = (await screen.findByLabelText('シナリオ名')) as HTMLInputElement;
    expect(name.value).toBe('シナリオ 1');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('保存しました')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'シナリオ：シナリオ 1' })).toBeTruthy();
    expect(JSON.parse(storage.getItem(KEYS.scenarios) ?? '{}').data).toHaveLength(1);

    type(field('今の残高'), '3000');
    await waitFor(() => expect(screen.getByRole('button', { name: 'シナリオ：シナリオ 1 ●' })).toBeTruthy());

    openScenarioMenu();
    fireEvent.click(menuItem('上書き保存'));
    await waitFor(() => expect(screen.getByRole('button', { name: 'シナリオ：シナリオ 1' })).toBeTruthy());
  });

  it('V-21・V-23 名前が空や同じ名前なら保存せず、欄の下にエラーを出す', async () => {
    const { app } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    const name = (await screen.findByLabelText('シナリオ名')) as HTMLInputElement;
    fireEvent.input(name, { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('名前を入れてください')).toBeTruthy();
    fireEvent.input(name, { target: { value: 'シナリオ 1' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    expect(await screen.findByText('同じ名前のシナリオがあります。ほかの名前にしてください')).toBeTruthy();
    expect(app.state.scenarios.list.value).toHaveLength(1);
  });

  it('保存していない変更があるまま切り替えると確認する（DLG-03）', async () => {
    const { app } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));
    openScenarioMenu();
    fireEvent.click(menuItem('複製'));
    expect(await screen.findByText('複製しました')).toBeTruthy();
    expect(app.state.scenarios.current.value?.name).toBe('シナリオ 1のコピー');

    type(field('今の残高'), '1000');
    await waitFor(() => expect(app.state.scenarios.dirty.value).toBe(true));
    openScenarioMenu();
    fireEvent.click(menuItem('シナリオ 1'));
    expect(await screen.findByText('「シナリオ 1のコピー」の変更を保存しますか？')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '保存しない' }));
    await waitFor(() => expect(app.state.scenarios.current.value?.name).toBe('シナリオ 1'));
    expect(field('今の残高').value).toBe('3500');
  });

  it('削除は確認してから行い、入力中の内容は残す（DLG-04）', async () => {
    const { app } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));
    openScenarioMenu();
    fireEvent.click(menuItem('削除'));
    expect(await screen.findByText('「シナリオ 1」を削除します。元には戻せません')).toBeTruthy();
    // 最初のフォーカスは「取り消し」
    expect(document.activeElement?.textContent).toBe('取り消し');
    fireEvent.click(screen.getByRole('button', { name: '削除' }));
    await waitFor(() => expect(app.state.scenarios.list.value).toHaveLength(0));
    expect(screen.getByRole('button', { name: 'シナリオ：保存していない入力' })).toBeTruthy();
  });

  it('シナリオを開いていないとき、上書き保存・名前の変更・複製・削除は押せない', async () => {
    await setup();
    openScenarioMenu();
    for (const name of ['上書き保存', '名前の変更', '複製', '削除']) expect((menuItem(name) as HTMLButtonElement).disabled).toBe(true);
  });
});

describe('URL と JSON', () => {
  it('#s= 付きの URL で起動すると確認し、読み込むと新しいシナリオにして URL から消す', async () => {
    const hash = await encodeInput({ ...DEFAULT_STORED, balance: 2000 });
    const { app, shared } = await setup({ hash });
    expect(await screen.findByText('この内容を読み込みますか？')).toBeTruthy();
    expect(screen.getByText('2,000万円')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
    await waitFor(() => expect(field('今の残高').value).toBe('2000'));
    expect(app.state.scenarios.current.value?.name).toBe('URL から読み込み（2026-12-19）');
    expect(shared.hashCleared).toBe(true);
    expect(await screen.findByText('読み込みました')).toBeTruthy();
  });

  const KEEP_NOTE = '保存していない今の入力は、先にシナリオとして保存してから切り替えます。';

  it('保存していない入力は、読み込む前にシナリオとして自動で保存する', async () => {
    const storage = new MemoryStorage();
    storage.setItem(KEYS.current, JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, balance: 2500 }, scenarioId: null } }));
    const { app } = await setup({ storage, hash: await encodeInput({ ...DEFAULT_STORED, balance: 2000 }) });
    expect(await screen.findByText(KEEP_NOTE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
    expect(await screen.findByText('読み込みました。前の入力は「保存していない入力」のシナリオに保存しました')).toBeTruthy();
    const list = app.state.scenarios.list.value;
    expect(list.map((x) => x.name)).toEqual(['保存していない入力（2026-12-19）', 'URL から読み込み（2026-12-19）']);
    expect(list[0]!.input.balance).toBe(2500);
    expect(field('今の残高').value).toBe('2000');
    expect(app.state.scenarios.current.value?.name).toBe('URL から読み込み（2026-12-19）');
  });

  it('開いているシナリオに「●」があるときも、その変更を別のシナリオとして残す（元のシナリオは書き換えない）', async () => {
    const storage = new MemoryStorage();
    const saved = { id: 'a', name: 'A', savedAt: '', input: DEFAULT_STORED };
    storage.setItem(KEYS.scenarios, JSON.stringify({ version: 1, data: [saved] }));
    storage.setItem(KEYS.current, JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, balance: 2500 }, scenarioId: 'a' } }));
    const { app } = await setup({ storage, hash: await encodeInput({ ...DEFAULT_STORED, balance: 2000 }) });
    expect(await screen.findByText(KEEP_NOTE)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
    await waitFor(() => expect(app.state.scenarios.list.value).toHaveLength(3));
    const [a, kept] = app.state.scenarios.list.value;
    expect(a!.input.balance).toBe(3500);
    expect(kept!.input.balance).toBe(2500);
  });

  it('既定値のまま（または保存済み）なら、自動保存はしない', async () => {
    const { app } = await setup({ hash: await encodeInput({ ...DEFAULT_STORED, balance: 2000 }) });
    expect(await screen.findByText('この内容を読み込みますか？')).toBeTruthy();
    expect(screen.queryByText(KEEP_NOTE)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: '読み込む' }));
    expect(await screen.findByText('読み込みました')).toBeTruthy();
    expect(app.state.scenarios.list.value).toHaveLength(1);
  });

  it('自動保存の分まで入りきらないときは読み込まず、URL は残す', async () => {
    const storage = new MemoryStorage();
    const list49 = Array.from({ length: 49 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, savedAt: '', input: DEFAULT_STORED }));
    storage.setItem(KEYS.scenarios, JSON.stringify({ version: 1, data: list49 }));
    storage.setItem(KEYS.current, JSON.stringify({ version: 1, data: { input: { ...DEFAULT_STORED, balance: 2500 }, scenarioId: null } }));
    const { app, shared } = await setup({ storage, hash: await encodeInput({ ...DEFAULT_STORED, balance: 2000 }) });
    fireEvent.click(await screen.findByRole('button', { name: '読み込む' }));
    expect(await screen.findByText('保存できるシナリオは50件までです。使わないシナリオを削除してください')).toBeTruthy();
    expect(app.state.scenarios.list.value).toHaveLength(49);
    expect(field('今の残高').value).toBe('2500');
    expect(shared.hashCleared).toBe(false);
  });

  it('シナリオが50件なら読み込まず、URL は残す（削除してから読み込み直せる）', async () => {
    const storage = new MemoryStorage();
    const list = Array.from({ length: 50 }, (_, i) => ({ id: `s${i}`, name: `S${i}`, savedAt: '', input: DEFAULT_STORED }));
    storage.setItem(KEYS.scenarios, JSON.stringify({ version: 1, data: list }));
    const { app, shared } = await setup({ storage, hash: await encodeInput({ ...DEFAULT_STORED, balance: 2000 }) });
    fireEvent.click(await screen.findByRole('button', { name: '読み込む' }));
    expect(await screen.findByText('保存できるシナリオは50件までです。使わないシナリオを削除してください')).toBeTruthy();
    expect(app.state.scenarios.list.value).toHaveLength(50);
    expect(shared.hashCleared).toBe(false);
  });

  it('「やめる」なら入力を変えず、URL から #s= を消す', async () => {
    const hash = await encodeInput({ ...DEFAULT_STORED, balance: 2000 });
    const { app, shared } = await setup({ hash });
    fireEvent.click(await screen.findByRole('button', { name: 'やめる' }));
    expect(field('今の残高').value).toBe('3500');
    expect(app.state.scenarios.list.value).toHaveLength(0);
    expect(shared.hashCleared).toBe(true);
  });

  it('壊れた URL は読み込まずに理由を知らせる', async () => {
    await setup({ hash: 'zAAAA' });
    expect(await screen.findByText('読み込めませんでした（URL が途中で切れているか、壊れています）')).toBeTruthy();
    expect(screen.queryByText('この内容を読み込みますか？')).toBeNull();
  });

  it('URL をコピーすると、金額が含まれることを知らせる', async () => {
    const { shared } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('URL をコピー'));
    expect(await screen.findByText('URL をコピーしました。この URL には入力した金額が含まれます')).toBeTruthy();
    expect(shared.urls[0]).toMatch(/#s=z/);
  });

  it('JSON を読み込むと一覧を出し、選んだものを追加する（同じ名前には（2））', async () => {
    const { app } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    fireEvent.input(await screen.findByLabelText('シナリオ名'), { target: { value: 'A' } });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(app.state.scenarios.list.value).toHaveLength(1));

    const text = JSON.stringify({
      app: 'kuriage-calc',
      version: FORMAT_VERSION,
      exportedAt: '',
      scenarios: [
        { name: 'A', savedAt: '', input: DEFAULT_STORED },
        { name: 'B', savedAt: '', input: { ...DEFAULT_STORED, balance: 1000 } },
      ],
    });
    await app.actions.importJsonFile(new File([text], 'x.json', { type: 'application/json' }));
    expect(await screen.findByText('JSON の読み込み')).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'A' }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: '追加する' }));
    expect(await screen.findByText('2件追加しました')).toBeTruthy();
    expect(app.state.scenarios.list.value.map((s) => s.name)).toEqual(['A', 'A（2）', 'B']);
    expect(field('今の残高').value).toBe('3500');
  });

  it('JSON で保存は、選んだ範囲のシナリオを書き出す', async () => {
    const { shared } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('今のシナリオ'));
    await waitFor(() => expect(shared.exported).toHaveLength(1));
    expect(shared.exported[0]?.[0]?.name).toBe('保存していない入力');
  });
});

describe('アプリメニュー', () => {
  it('既定値に戻す（DLG-06）', async () => {
    await setup();
    type(field('今の残高'), '1000');
    fireEvent.click(screen.getByRole('button', { name: 'アプリのメニュー' }));
    fireEvent.click(menuItem('既定値に戻す'));
    fireEvent.click(await screen.findByRole('button', { name: '戻す' }));
    await waitFor(() => expect(field('今の残高').value).toBe('3500'));
  });

  it('すべてのデータを削除（DLG-07）で kuriage-calc/ のキーを消す', async () => {
    const { storage } = await setup();
    openScenarioMenu();
    fireEvent.click(menuItem('名前を付けて保存'));
    fireEvent.click(await screen.findByRole('button', { name: '保存' }));
    await waitFor(() => expect(storage.getItem(KEYS.scenarios)).not.toBeNull());
    fireEvent.click(screen.getByRole('button', { name: 'アプリのメニュー' }));
    fireEvent.click(menuItem('すべてのデータを削除'));
    fireEvent.click(await screen.findByRole('button', { name: 'すべて削除' }));
    expect(await screen.findByText('すべて削除しました')).toBeTruthy();
    expect(storage.keys().filter((k) => k.startsWith('kuriage-calc/'))).toEqual([]);
  });

  it('診断情報をコピーには金額を含めない', async () => {
    const { shared } = await setup();
    fireEvent.click(screen.getByRole('button', { name: 'アプリのメニュー' }));
    fireEvent.click(menuItem('診断情報をコピー'));
    expect(await screen.findByText('診断情報をコピーしました')).toBeTruthy();
    expect(shared.copied[0]).not.toContain('3500');
  });
});

describe('くわしく見る', () => {
  it('開くと計画の比較・明細・シナリオ比較を出し、開閉の状態を端末に覚える', async () => {
    const { storage, calls } = await setup();
    expect(screen.queryByText('計画の比較')).toBeNull();
    expect(calls.robust).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'くわしく見る' }));
    expect(await screen.findByText('計画の比較')).toBeTruthy();
    expect(screen.getByRole('tab', { name: '分けた最適' }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByRole('tab', { name: '自分で決めた計画' })).toHaveProperty('disabled', true);
    expect(screen.getByText('シナリオを保存すると、ここで金利の違いを比べられます')).toBeTruthy();
    await waitFor(() => expect(calls.robust).toBe(1));
    expect((await screen.findAllByText(/今の計画は得でなくなります|答えは変わりません/)).length).toBeGreaterThan(0);
    expect(JSON.parse(storage.getItem(KEYS.ui) ?? '{}').data.detailOpen).toBe(true);
  });

  it('自分で決めた計画を足すと、比較表の列に結果が出る', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'くわしく見る' }));
    fireEvent.click(await screen.findByRole('button', { name: '＋ 1回を足す' }));
    await waitFor(() => expect(screen.getByRole('tab', { name: '自分で決めた計画' })).toHaveProperty('disabled', false));
    const table = screen.getByText('計画の比較').parentElement as HTMLElement;
    expect(within(table).getAllByText('今すぐ 100万円').length).toBeGreaterThan(0);
  });

  it('控除の上限の計算補助：両方入れると式と「上限に入れる」を出す', async () => {
    await setup();
    fireEvent.click(screen.getByRole('button', { name: 'くわしく見る' }));
    type(await screen.findByLabelText('所得税額'), '20');
    type(field('課税総所得金額'), '400');
    fireEvent.click(await screen.findByRole('button', { name: '上限に入れる' }));
    expect(await screen.findByText('上限を29.75万円にしました')).toBeTruthy();
    expect(field('1年に引ける税額の上限').value).toBe('29.75');
  });
});

describe('新しい版のお知らせ（BNR-01）', () => {
  it('新しい版が見つかると帯を出し、「あとで」で閉じる', async () => {
    const { updates } = await setup();
    expect(screen.queryByText('新しい版があります')).toBeNull();
    updates.onAvailable?.();
    expect(await screen.findByText('新しい版があります')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'あとで' }));
    await waitFor(() => expect(screen.queryByText('新しい版があります')).toBeNull());
    expect(updates.applied).toBe(0);
  });

  it('「更新する」は、待っている入力の保存を済ませてから切り替える', async () => {
    const { updates, storage } = await setup();
    updates.onAvailable?.();
    type(field('今の残高'), '2800');
    fireEvent.click(await screen.findByRole('button', { name: '更新する' }));
    expect(updates.applied).toBe(1);
    expect(JSON.parse(storage.getItem(KEYS.current) ?? '{}').data.input.balance).toBe(2800);
  });
});
