import { formatMessageSentAt } from '../core/coachConversation';
import { useI18n } from '../i18n';
import { T } from './kit';

export function MessageSentTime({ createdAt, testID }: { createdAt: string; testID: string }) {
  const { lang, tx } = useI18n();
  const sent = formatMessageSentAt(createdAt, lang);
  return sent ? <T muted size={11} testID={testID}>{tx.day.replyInbox.messageSentAt(sent)}</T> : null;
}
