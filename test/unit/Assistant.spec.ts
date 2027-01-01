import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, it, mock } from 'node:test';
import type { WebClient } from '@slack/web-api';
import {
  type AllAssistantMiddlewareArgs,
  Assistant,
  type AssistantConfig,
  type AssistantMiddleware,
  type AssistantMiddlewareArgs,
  type AssistantThreadContextChangedMiddleware,
} from '../../src/Assistant';
import type { AssistantThreadContext, AssistantThreadContextStore } from '../../src/AssistantThreadContextStore';
import { AssistantInitializationError, AssistantMissingPropertyError } from '../../src/errors';
import {
  createDummyAppMentionEventMiddlewareArgs,
  createDummyAssistantThreadContextChangedEventMiddlewareArgs,
  createDummyAssistantThreadStartedEventMiddlewareArgs,
  createDummyAssistantUserMessageEventMiddlewareArgs,
  createDummyMessageEventMiddlewareArgs,
  type Override,
  proxyquire,
  wrapMiddleware,
} from './helpers';
import { team } from './helpers/events';

function importAssistant(overrides: Override = {}): typeof import('../../src/Assistant') {
  const absolutePath = path.resolve(__dirname, '../../src/Assistant');
  return proxyquire(absolutePath, overrides);
}

const MOCK_FN = async () => {};

const MOCK_CONFIG_SINGLE = {
  threadStarted: MOCK_FN,
  threadContextChanged: MOCK_FN,
  userMessage: MOCK_FN,
};

const MOCK_CONFIG_MULTIPLE = {
  threadStarted: [MOCK_FN, MOCK_FN],
  threadContextChanged: [MOCK_FN],
  userMessage: [MOCK_FN, MOCK_FN, MOCK_FN],
};

describe('Assistant class', () => {
  describe('constructor', () => {
    it('should accept config as single functions', async () => {
      const assistant = new Assistant(MOCK_CONFIG_SINGLE);
      assert.notStrictEqual(assistant, null);
    });

    it('should accept config as multiple functions', async () => {
      const assistant = new Assistant(MOCK_CONFIG_MULTIPLE);
      assert.notStrictEqual(assistant, null);
    });

    describe('validate', () => {
      it('should throw an error if config is not an object', async () => {
        const { validate } = importAssistant();

        // intentionally casting to AssistantConfig to trigger failure
        const badConfig = '' as unknown as AssistantConfig;

        const validationFn = () => validate(badConfig);
        const expectedMsg = 'Assistant expects a configuration object as the argument';
        assert.throws(
          validationFn,
          (error) => error instanceof AssistantInitializationError && error.message.includes(expectedMsg),
        );
      });

      it('should throw an error if required keys are missing', async () => {
        const { validate } = importAssistant();

        // intentionally casting to AssistantConfig to trigger failure
        const badConfig = {
          threadStarted: async () => {},
        } as unknown as AssistantConfig;

        const validationFn = () => validate(badConfig);
        const expectedMsg = 'Assistant is missing required keys: userMessage';
        assert.throws(
          validationFn,
          (error) => error instanceof AssistantInitializationError && error.message.includes(expectedMsg),
        );
      });

      it('should throw an error if props are not a single callback or an array of callbacks', async () => {
        const { validate } = importAssistant();

        // intentionally casting to AssistantConfig to trigger failure
        const badConfig = {
          threadStarted: async () => {},
          threadContextChanged: {},
          userMessage: async () => {},
        } as unknown as AssistantConfig;

        const validationFn = () => validate(badConfig);
        const expectedMsg = 'Assistant threadContextChanged property must be a function or an array of functions';
        assert.throws(
          validationFn,
          (error) => error instanceof AssistantInitializationError && error.message.includes(expectedMsg),
        );
      });
    });
  });

  describe('getMiddleware', () => {
    it('should call next if not an assistant event', async () => {
      const assistant = new Assistant(MOCK_CONFIG_SINGLE);
      const middleware = assistant.getMiddleware();
      const fakeMessageArgs = wrapMiddleware(createDummyMessageEventMiddlewareArgs());
      await middleware(fakeMessageArgs);
      assert.ok(fakeMessageArgs.next.mock.callCount() > 0);
    });

    it('should not call next if a assistant event', async () => {
      const assistant = new Assistant(MOCK_CONFIG_SINGLE);
      const middleware = assistant.getMiddleware();
      const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
      await middleware(mockThreadStartedArgs);
      assert.strictEqual(mockThreadStartedArgs.next.mock.callCount(), 0);
    });

    describe('isAssistantEvent', () => {
      it('should return true if recognized assistant event', async () => {
        const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
        const mockThreadContextChangedArgs = wrapMiddleware(
          createDummyAssistantThreadContextChangedEventMiddlewareArgs(),
        );
        const mockUserMessageArgs = wrapMiddleware(createDummyAssistantUserMessageEventMiddlewareArgs());

        const { isAssistantEvent } = importAssistant();

        assert(isAssistantEvent(mockThreadStartedArgs));
        assert(isAssistantEvent(mockThreadContextChangedArgs));
        assert(isAssistantEvent(mockUserMessageArgs));
      });

      it('should return false if not a recognized assistant event', async () => {
        const fakeMessageArgs = wrapMiddleware(createDummyAppMentionEventMiddlewareArgs());
        const { isAssistantEvent } = importAssistant();
        assert.strictEqual(isAssistantEvent(fakeMessageArgs), false);
      });
    });

    describe('matchesConstraints', () => {
      it('should return true if recognized assistant message', async () => {
        const mockUserMessageArgs = wrapMiddleware(createDummyAssistantUserMessageEventMiddlewareArgs());
        const { matchesConstraints } = importAssistant();
        assert.ok(matchesConstraints(mockUserMessageArgs));
      });

      it('should return false if not supported message subtype', async () => {
        const fakeMessageArgs = wrapMiddleware(createDummyMessageEventMiddlewareArgs());
        const { matchesConstraints } = importAssistant();
        // casting here as we intentionally are providing type-mismatched argument as a runtime test
        assert.strictEqual(matchesConstraints(fakeMessageArgs as unknown as AssistantMiddlewareArgs), false);
      });

      it('should return true if not message event', async () => {
        const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
        const { matchesConstraints } = importAssistant();
        assert(matchesConstraints(mockThreadStartedArgs));
      });
    });

    describe('isAssistantMessage', () => {
      it('should return true if assistant message event', async () => {
        const mockUserMessageArgs = wrapMiddleware(createDummyAssistantUserMessageEventMiddlewareArgs());
        const { isAssistantMessage } = importAssistant();
        assert(isAssistantMessage(mockUserMessageArgs.payload));
      });

      it('should return false if not correct subtype', async () => {
        const fakeMessageArgs = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ thread_ts: '1234.56' }));
        const { isAssistantMessage } = importAssistant();
        assert.strictEqual(isAssistantMessage(fakeMessageArgs.payload), false);
      });

      it('should return false if thread_ts is missing', async () => {
        const fakeMessageArgs = wrapMiddleware(createDummyMessageEventMiddlewareArgs());
        const { isAssistantMessage } = importAssistant();
        assert.strictEqual(isAssistantMessage(fakeMessageArgs.payload), false);
      });

      it('should return false if channel_type is incorrect', async () => {
        const fakeMessageArgs = wrapMiddleware(createDummyMessageEventMiddlewareArgs({ channel_type: 'mpim' }));
        const { isAssistantMessage } = importAssistant();
        assert.strictEqual(isAssistantMessage(fakeMessageArgs.payload), false);
      });
    });
  });

  describe('processEvent', () => {
    describe('enrichAssistantArgs', () => {
      it('should remove next() from all original event args', async () => {
        const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
        const mockThreadContextChangedArgs = wrapMiddleware(
          createDummyAssistantThreadContextChangedEventMiddlewareArgs(),
        );
        const mockUserMessageArgs = wrapMiddleware(createDummyAssistantUserMessageEventMiddlewareArgs());
        const mockThreadContextStore = createMockThreadContextStore();

        const { enrichAssistantArgs } = importAssistant();

        const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);
        const threadContextChangedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadContextChangedArgs);
        const userMessageArgs = enrichAssistantArgs(mockThreadContextStore, mockUserMessageArgs);

        assert.ok(threadStartedArgs.next == null);
        assert.ok(threadContextChangedArgs.next == null);
        assert.ok(userMessageArgs.next == null);
      });

      it('should augment assistant_thread_started args with utilities', async () => {
        const { payload } = createDummyAssistantThreadStartedEventMiddlewareArgs();
        const mockThreadContextStore = createMockThreadContextStore();
        const { enrichAssistantArgs } = importAssistant();
        // TODO: enrichAssistantArgs likely needs a different argument type, as AssistantMiddlewareArgs type already has the assistant utility enrichments present.
        const assistantArgs = enrichAssistantArgs(mockThreadContextStore, {
          payload,
        } as AllAssistantMiddlewareArgs);

        assert.ok(assistantArgs.say != null);
        assert.ok(assistantArgs.setStatus != null);
        assert.ok(assistantArgs.sayStream != null);
        assert.ok(assistantArgs.setSuggestedPrompts != null);
        assert.ok(assistantArgs.setTitle != null);
      });

      it('should augment assistant_thread_context_changed args with utilities', async () => {
        const { payload } = createDummyAssistantThreadContextChangedEventMiddlewareArgs();
        const mockThreadContextStore = createMockThreadContextStore();
        const { enrichAssistantArgs } = importAssistant();
        // TODO: enrichAssistantArgs likely needs a different argument type, as AssistantMiddlewareArgs type already has the assistant utility enrichments present.
        const assistantArgs = enrichAssistantArgs(mockThreadContextStore, {
          payload,
        } as AllAssistantMiddlewareArgs);

        assert.ok(assistantArgs.say != null);
        assert.ok(assistantArgs.setStatus != null);
        assert.ok(assistantArgs.sayStream != null);
        assert.ok(assistantArgs.setSuggestedPrompts != null);
        assert.ok(assistantArgs.setTitle != null);
      });

      it('should augment message args with utilities', async () => {
        const { payload } = createDummyAssistantUserMessageEventMiddlewareArgs();
        const mockThreadContextStore = createMockThreadContextStore();
        const { enrichAssistantArgs } = importAssistant();
        // TODO: enrichAssistantArgs likely needs a different argument type, as AssistantMiddlewareArgs type already has the assistant utility enrichments present.
        const assistantArgs = enrichAssistantArgs(mockThreadContextStore, {
          payload,
        } as AllAssistantMiddlewareArgs);

        assert.ok(assistantArgs.say != null);
        assert.ok(assistantArgs.setStatus != null);
        assert.ok(assistantArgs.sayStream != null);
        assert.ok(assistantArgs.setSuggestedPrompts != null);
        assert.ok(assistantArgs.setTitle != null);
      });

      describe('extractThreadInfo', () => {
        it('should return expected channelId, threadTs, and context for `assistant_thread_started` event', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const { payload } = mockThreadStartedArgs;
          const { extractThreadInfo } = importAssistant();
          const { channelId, threadTs, context } = extractThreadInfo(payload);

          assert.equal(payload.assistant_thread.channel_id, channelId);
          assert.equal(payload.assistant_thread.thread_ts, threadTs);
          assert.deepEqual(payload.assistant_thread.context, context);
        });

        it('should return expected channelId, threadTs, and context for `assistant_thread_context_changed` event', async () => {
          const mockThreadContextChangedArgs = wrapMiddleware(
            createDummyAssistantThreadContextChangedEventMiddlewareArgs(),
          );
          const { payload } = mockThreadContextChangedArgs;
          const { extractThreadInfo } = importAssistant();
          const { channelId, threadTs, context } = extractThreadInfo(payload);

          assert.equal(payload.assistant_thread.channel_id, channelId);
          assert.equal(payload.assistant_thread.thread_ts, threadTs);
          assert.deepEqual(payload.assistant_thread.context, context);
        });

        it('should return expected channelId and threadTs for `message` event', async () => {
          const mockUserMessageArgs = wrapMiddleware(createDummyAssistantUserMessageEventMiddlewareArgs());
          const { payload } = mockUserMessageArgs;
          const { extractThreadInfo } = importAssistant();
          const { channelId, threadTs, context } = extractThreadInfo(payload);

          assert.equal(payload.channel, channelId);
          // @ts-expect-error TODO: AssistantUserMessageMiddlewareArgs extends from too broad of a message event type, which contains types that explicitly DO NOT have a thread_ts. this is at odds with the expectation around assistant user message events.
          assert.equal(payload.thread_ts, threadTs);
          assert.strictEqual(Object.keys(context).length, 0);
        });

        it('should throw error if `channel_id` or `thread_ts` are missing', async () => {
          const { payload } = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          payload.assistant_thread.channel_id = '';
          const { extractThreadInfo } = importAssistant();

          const extractThreadInfoFn = () => extractThreadInfo(payload);
          const expectedMsg = 'Assistant message event is missing required properties: channel_id';
          assert.throws(
            extractThreadInfoFn,
            (error) => error instanceof AssistantMissingPropertyError && error.message.includes(expectedMsg),
          );
        });
      });

      describe('assistant args/utilities', () => {
        it('say should call chat.postMessage', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { chat: { postMessage: mock.fn() } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.say('Say called!');

          assert.ok(fakeClient.chat.postMessage.mock.callCount() > 0);
        });

        it('say should be called with message_metadata that includes thread context', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { chat: { postMessage: mock.fn() } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.say('Say called!');

          const {
            payload: {
              assistant_thread: { channel_id, thread_ts, context },
            },
          } = mockThreadStartedArgs;

          const expectedParams = {
            text: 'Say called!',
            channel: channel_id,
            thread_ts,
            metadata: {
              event_type: 'assistant_thread_context',
              event_payload: context,
            },
          };

          assert.deepStrictEqual(fakeClient.chat.postMessage.mock.calls[0].arguments, [expectedParams]);
        });

        it('say should be called with message_metadata that supplements thread context', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { chat: { postMessage: mock.fn() } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.say({
            text: 'Say called!',
            metadata: { event_type: 'some_other_type', event_payload: { arg1: '1', arg2: 2 } },
          });

          const {
            payload: {
              assistant_thread: { channel_id, thread_ts },
            },
          } = mockThreadStartedArgs;

          const expectedParams = {
            text: 'Say called!',
            channel: channel_id,
            thread_ts,
            metadata: {
              event_type: 'some_other_type',
              event_payload: { channel_id, team_id: team, arg1: '1', arg2: 2 },
            },
          };

          assert.deepStrictEqual(fakeClient.chat.postMessage.mock.calls[0].arguments, [expectedParams]);
        });

        it('say should get context from store if no thread context is included in event', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          mockThreadStartedArgs.payload.assistant_thread.context = {};

          const fakeClient = { chat: { postMessage: mock.fn() } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = {
            save: mock.fn<AssistantThreadContextStore['save']>(),
            get: mock.fn<AssistantThreadContextStore['get']>(),
          };

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          // Verify that get is not called prior to say being used
          assert.strictEqual(mockThreadContextStore.get.mock.callCount(), 0);

          await threadStartedArgs.say('Say called!');

          assert.strictEqual(mockThreadContextStore.get.mock.callCount(), 1);
        });

        it('setStatus should call assistant.threads.setStatus with a string', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { assistant: { threads: { setStatus: mock.fn() } } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.setStatus('Status set!');

          assert.deepStrictEqual(fakeClient.assistant.threads.setStatus.mock.calls[0].arguments, [
            {
              channel_id: 'C1234',
              thread_ts: '1234.56',
              status: 'Status set!',
            },
          ]);
        });

        it('setStatus should call assistant.threads.setStatus with method arguments', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { assistant: { threads: { setStatus: mock.fn() } } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.setStatus({
            status: 'Loading...',
            loading_messages: [
              'Thinking about a response...',
              'Wondering what to say next...',
              'Writing a first draft...',
            ],
          });

          assert.deepStrictEqual(fakeClient.assistant.threads.setStatus.mock.calls[0].arguments, [
            {
              channel_id: 'C1234',
              thread_ts: '1234.56',
              status: 'Loading...',
              loading_messages: [
                'Thinking about a response...',
                'Wondering what to say next...',
                'Writing a first draft...',
              ],
            },
          ]);
        });

        it('setSuggestedPrompts should call assistant.threads.setSuggestedPrompts', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());

          const fakeClient = { assistant: { threads: { setSuggestedPrompts: mock.fn() } } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.setSuggestedPrompts({ prompts: [{ title: '', message: '' }], title: '' });

          assert.ok(fakeClient.assistant.threads.setSuggestedPrompts.mock.callCount() > 0);
        });

        it('setStatus should forward explicit session states through the Assistant utility', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const response = { ok: true, status: 'active', agent_status: 'active' };
          const fakeClient = { agents: { sessions: { setStatus: mock.fn(async () => response) } } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(createMockThreadContextStore(), mockThreadStartedArgs);

          assert.strictEqual(await threadStartedArgs.setStatus({ session: { status: 'active' } }), response);
          assert.strictEqual(fakeClient.agents.sessions.setStatus.mock.callCount(), 1);
          assert.deepStrictEqual(fakeClient.agents.sessions.setStatus.mock.calls[0].arguments, [
            { channel_id: 'C1234', thread_ts: '1234.56', status: 'active' },
          ]);
        });

        it('setTitle should retain the legacy path before any status or streaming call', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const response = { ok: true, warning: 'provider warning' };
          const fakeClient = { assistant: { threads: { setTitle: mock.fn(async () => response) } } };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(createMockThreadContextStore(), mockThreadStartedArgs);

          assert.strictEqual(await threadStartedArgs.setTitle('Title set!'), response);
          assert.strictEqual(fakeClient.assistant.threads.setTitle.mock.callCount(), 1);
          assert.deepStrictEqual(fakeClient.assistant.threads.setTitle.mock.calls[0].arguments, [
            { channel_id: 'C1234', thread_ts: '1234.56', title: 'Title set!' },
          ]);
        });

        it('setTitle should rename an explicitly created session and return its response', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const response = { ok: true, title: 'Title set!', warning: 'provider warning' };
          const requests: string[] = [];
          const fakeClient = {
            agents: {
              sessions: {
                setStatus: mock.fn(async () => {
                  requests.push('setStatus');
                  return { ok: true };
                }),
                rename: mock.fn(async () => {
                  requests.push('rename');
                  return response;
                }),
              },
            },
          };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const mockThreadContextStore = createMockThreadContextStore();

          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(mockThreadContextStore, mockThreadStartedArgs);

          await threadStartedArgs.setStatus({ session: { status: 'processing' } });
          assert.strictEqual(await threadStartedArgs.setTitle({ session: { title: 'Title set!' } }), response);
          await threadStartedArgs.setStatus({ session: { status: 'active' } });

          assert.deepStrictEqual(requests, ['setStatus', 'rename', 'setStatus']);
          assert.deepStrictEqual(fakeClient.agents.sessions.setStatus.mock.calls.map((call) => call.arguments[0]), [
            { channel_id: 'C1234', thread_ts: '1234.56', status: 'processing' },
            { channel_id: 'C1234', thread_ts: '1234.56', status: 'active' },
          ]);
          assert.strictEqual(fakeClient.agents.sessions.rename.mock.callCount(), 1);
          assert.deepStrictEqual(fakeClient.agents.sessions.rename.mock.calls[0].arguments, [
            { channel_id: 'C1234', thread_ts: '1234.56', title: 'Title set!' },
          ]);
        });

        it('setTitle should propagate legacy errors before a session exists', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const error = new Error('missing_scope');
          const fakeClient = {
            assistant: {
              threads: {
                setTitle: mock.fn(async () => {
                  throw error;
                }),
              },
            },
          };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(createMockThreadContextStore(), mockThreadStartedArgs);

          await assert.rejects(threadStartedArgs.setTitle('Title set!'), (actual) => actual === error);
          assert.strictEqual(fakeClient.assistant.threads.setTitle.mock.callCount(), 1);
        });

        it('setTitle should propagate session_not_found without creating a session or falling back', async () => {
          const mockThreadStartedArgs = wrapMiddleware(createDummyAssistantThreadStartedEventMiddlewareArgs());
          const error = new Error('session_not_found');
          const fakeClient = {
            agents: {
              sessions: {
                rename: mock.fn(async () => {
                  throw error;
                }),
              },
            },
          };
          mockThreadStartedArgs.client = fakeClient as unknown as WebClient;
          const { enrichAssistantArgs } = importAssistant();
          const threadStartedArgs = enrichAssistantArgs(createMockThreadContextStore(), mockThreadStartedArgs);

          await assert.rejects(
            threadStartedArgs.setTitle({ session: { title: 'Title set!' } }),
            (actual) => actual === error,
          );
          assert.strictEqual(fakeClient.agents.sessions.rename.mock.callCount(), 1);
        });
      });
    });

    describe('processAssistantMiddleware', () => {
      it('should call each callback in user-provided middleware', async () => {
        const mockThreadContextChangedArgs = wrapMiddleware(
          createDummyAssistantThreadContextChangedEventMiddlewareArgs(),
        );
        const { processAssistantMiddleware } = importAssistant();

        const fn1 = mock.fn<AssistantThreadContextChangedMiddleware>(async ({ next: continuation }) => {
          await continuation();
        });
        const fn2 = mock.fn<AssistantThreadContextChangedMiddleware>(async () => {});
        const fakeMiddleware: AssistantMiddleware = [fn1, fn2];

        await processAssistantMiddleware(mockThreadContextChangedArgs, fakeMiddleware);

        assert.ok(fn1.mock.callCount() > 0);
        assert.ok(fn2.mock.callCount() > 0);
      });
    });
  });
});

function createMockThreadContextStore(): AssistantThreadContextStore {
  return {
    async get(_: AllAssistantMiddlewareArgs): Promise<AssistantThreadContext> {
      return {};
    },
    async save(_: AllAssistantMiddlewareArgs): Promise<void> {},
  };
}
