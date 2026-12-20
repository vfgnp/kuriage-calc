import type { FieldMessage } from '../../app/helpers';
import { MARK, messageText } from '../text';

/** 欄の下のメッセージ。色だけでなく文頭の記号（エラー「×」、調整・警告「!」）でも区別する。 */
export function FieldMessages({ id, messages }: { id: string; messages: ReadonlyArray<FieldMessage> }) {
  if (messages.length === 0) return null;
  return (
    <div id={id} class="field-messages">
      {messages.map((m) => (
        <p key={`${m.field}-${m.code}`} class={`msg msg-${m.level}`}>
          <span aria-hidden="true">{MARK[m.level]} </span>
          {messageText(m)}
        </p>
      ))}
    </div>
  );
}

/** 文だけのメッセージ（計算結果から作る警告など）。 */
export function TextMessage({ id, level, text }: { id?: string; level: 'error' | 'warn'; text: string }) {
  return (
    <p id={id} class={`msg msg-${level}`}>
      <span aria-hidden="true">{level === 'error' ? MARK.error : MARK.warn} </span>
      {text}
    </p>
  );
}
