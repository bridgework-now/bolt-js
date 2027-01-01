import type {
  AgentsSessionsSetStatusArguments,
  AssistantThreadsSetStatusArguments,
  AssistantThreadsSetStatusResponse,
  WebClient,
} from '@slack/web-api';

export type SetStatusArguments = Omit<AssistantThreadsSetStatusArguments, 'channel_id' | 'thread_ts'>;

/**
 * Use { session: { status: 'processing' } } for agent session lifecycle states.
 * Requires a bot token with chat:write. Set status to 'active' when work finishes,
 * including after posting a reply; processing does not clear automatically.
 * Strings and legacy argument objects retain their text and automatic clearing.
 */
export type SetStatusFn = (
  status: string | SetStatusArguments | { session: Omit<AgentsSessionsSetStatusArguments, 'channel_id' | 'thread_ts'> },
) => Promise<AssistantThreadsSetStatusResponse>;

export function createSetStatus(client: WebClient, channelId: string, threadTs: string): SetStatusFn {
  return (status: Parameters<SetStatusFn>[0]) => {
    if (typeof status === 'string') {
      return client.assistant.threads.setStatus({
        channel_id: channelId,
        thread_ts: threadTs,
        status,
      });
    }
    if ('session' in status) {
      return client.agents.sessions.setStatus({
        channel_id: channelId,
        thread_ts: threadTs,
        ...status.session,
      });
    }
    return client.assistant.threads.setStatus({
      channel_id: channelId,
      thread_ts: threadTs,
      ...status,
    });
  };
}
