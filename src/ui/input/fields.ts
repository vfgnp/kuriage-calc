import type { FieldMessage } from '../../app/helpers';

/** その欄のメッセージだけを取り出す。 */
export const messagesFor = (all: ReadonlyArray<FieldMessage>, field: string) => all.filter((m) => m.field === field);
