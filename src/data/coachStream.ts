import { supabase, clientCommentRepliesFor } from './cloud';
import type { ISODate } from '../core/dates';
import { COMMENT_REPLY_MAX } from '../core/coachConversation';
import { streamTimeline, type ArchivedStream, type StreamComment, type StreamMessage, type StreamPair } from '../core/coachStream';

export function coachStreamEnabled(demo: boolean): boolean {
  if (!demo) return process.env.EXPO_PUBLIC_COACH_STREAM_ENABLED === '1';
  return typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('messages') === 'stream';
}

export async function activeStreamPair(user: string, role: StreamMessage['from'], peer?: string): Promise<StreamPair | null> {
  const sb = supabase();
  if (!sb) throw new Error('No server');
  let q = sb.from('curator_links').select('curator_id,client_id,created_at,diary_from').eq('status', 'active');
  q = role === 'coach' ? q.eq('curator_id', user).eq('client_id', peer ?? '') : q.eq('client_id', user);
  const { data, error } = await q.order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (error) throw error;
  return data ? { curatorId: data.curator_id, clientId: data.client_id, linkedAt: data.created_at,
    diaryFrom: data.diary_from ?? new Date(data.created_at).toISOString().slice(0, 10) } : null;
}

type DirectRow = { id: string; sender_id: string; text: string; created_at: string };
const directColumns = 'id,sender_id,text,created_at';
const directMessage = (row: DirectRow, pair: Pick<StreamPair, 'curatorId'>): StreamMessage => ({
  key: 'm:' + row.id, from: row.sender_id === pair.curatorId ? 'coach' : 'client',
  text: row.text, at: row.created_at,
});

export async function readCoachStream(pair: Pick<StreamPair, 'curatorId' | 'clientId'>) {
  const sb = supabase();
  if (!sb) throw new Error('No server');
  const direct = async () => {
    const result: StreamMessage[] = [];
    for (let start = 0; ; start += 400) {
      const { data, error } = await sb.from('coach_stream_messages').select(directColumns)
        .eq('curator_id', pair.curatorId).eq('client_id', pair.clientId)
        .order('created_at').order('id').range(start, start + 399);
      if (error) throw error;
      for (const row of data) result.push(directMessage(row, pair));
      if (data.length < 400) return result;
    }
  };
  const reports = async () => {
    const comments: StreamComment[] = [];
    for (let start = 0; ; start += 400) {
      const { data, error } = await sb.from('day_comments').select('id,date,text,created_at')
        .eq('curator_id', pair.curatorId).eq('client_id', pair.clientId)
        .order('created_at').order('id').range(start, start + 399);
      if (error) throw error;
      comments.push(...data.map(r => ({ id: String(r.id), date: r.date as ISODate, text: r.text, createdAt: r.created_at })));
      if (data.length < 400) break;
    }
    const replies = await clientCommentRepliesFor(comments.map(c => c.id));
    return { comments, replies };
  };
  const [{ comments, replies }, messages] = await Promise.all([reports(), direct()]);
  return streamTimeline(comments, replies, messages);
}

export async function archivedCoachStreams(role: StreamMessage['from']): Promise<ArchivedStream[]> {
  const sb = supabase();
  if (!sb) throw new Error('No server');
  const all: ArchivedStream[] = [];
  for (let start = 0; ; start += 400) {
    const { data, error } = await sb.rpc('coach_stream_archived_peers', { view_as_coach: role === 'coach' })
      .order('ended_at', { ascending: false, nullsFirst: false }).order('linked_at', { ascending: false })
      .order('curator_id').order('client_id').range(start, start + 399);
    if (error) throw error;
    for (const item of data) all.push({ curatorId: item.curator_id, clientId: item.client_id, linkedAt: item.linked_at,
      endedAt: item.ended_at ?? undefined, name: item.peer_name ?? undefined });
    if (data.length < 400) return all;
  }
}

export async function sendCoachStreamMessage(pair: StreamPair, text: string): Promise<StreamMessage> {
  const sb = supabase();
  text = text.trim();
  if (!sb || !text || Array.from(text).length > COMMENT_REPLY_MAX) throw new Error('Invalid message');
  const { data, error } = await sb.from('coach_stream_messages')
    .insert({ curator_id: pair.curatorId, client_id: pair.clientId, linked_at: pair.linkedAt, text })
    .select(directColumns).single();
  if (error) throw error;
  return directMessage(data, pair);
}

// The RPC checks the link at the same snapshot as the messages under RLS.
export async function streamWindow(pair: StreamPair, take: number, known: string | null) {
  const sb = supabase();
  if (!sb) throw Error('No server');
  const { data, error } = await sb.rpc('coach_stream_window', {
    coach: pair.curatorId, client: pair.clientId, linked: pair.linkedAt, take, known,
  });
  if (error?.code === 'PGRST202') {
    const messages = await readCoachStream(pair);
    const check = await activeStreamPair(pair.curatorId, 'coach', pair.clientId);
    return check?.linkedAt === pair.linkedAt ? { messages, more:false, tag:null } : null;
  }
  if (error) throw error;
  return data as { messages?: StreamMessage[]; more?: boolean; tag: string } | null;
}
