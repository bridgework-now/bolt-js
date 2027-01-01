import assert from 'node:assert/strict';
import { afterEach, beforeEach, describe, it, type Mock, mock } from 'node:test';
import { WebClient } from '@slack/web-api';
import { createSetStatus } from '../../../src/context';

describe('createSetStatus', () => {
  const client = new WebClient('token');
  let setStatusStub: Mock<WebClient['assistant']['threads']['setStatus']>;
  let sessionStatusStub: Mock<WebClient['agents']['sessions']['setStatus']>;

  beforeEach(() => {
    setStatusStub = mock.method(client.assistant.threads, 'setStatus', () => Promise.resolve({ ok: true }));
    sessionStatusStub = mock.method(client.agents.sessions, 'setStatus', () => Promise.resolve({ ok: true }));
  });

  afterEach(() => {
    mock.restoreAll();
  });

  it('should call client.assistant.threads.setStatus with string status', () => {
    const setStatus = createSetStatus(client, 'C1234', '1234.5678');
    setStatus('is thinking...');

    assert.strictEqual(setStatusStub.mock.callCount(), 1);
    const args = setStatusStub.mock.calls[0].arguments[0];

    assert.equal(args.channel_id, 'C1234');
    assert.equal(args.thread_ts, '1234.5678');
    assert.equal(args.status, 'is thinking...');
  });

  it('should call client.assistant.threads.setStatus with object status', () => {
    const setStatus = createSetStatus(client, 'C1234', '1234.5678');
    setStatus({ status: 'is thinking...', loading_messages: ['Loading...', 'Still working...'] });

    assert.strictEqual(setStatusStub.mock.callCount(), 1);
    const args = setStatusStub.mock.calls[0].arguments[0];

    assert.equal(args.channel_id, 'C1234');
    assert.equal(args.thread_ts, '1234.5678');
    assert.equal(args.status, 'is thinking...');
    assert.deepEqual(args.loading_messages, ['Loading...', 'Still working...']);
  });

  it('should retain legacy text, loading messages, token overrides and response identity', async () => {
    const response = { ok: true, warning: 'legacy warning' };
    setStatusStub.mock.mockImplementation(() => Promise.resolve(response));
    const setStatus = createSetStatus(client, 'C1234', '1234.5678');

    assert.strictEqual(await setStatus(''), response);
    assert.strictEqual(
      await setStatus({ status: 'Working...', loading_messages: ['Loading...'], token: 'override-token' }),
      response,
    );
    assert.deepStrictEqual(setStatusStub.mock.calls.map((call) => call.arguments[0]), [
      { channel_id: 'C1234', thread_ts: '1234.5678', status: '' },
      {
        channel_id: 'C1234',
        thread_ts: '1234.5678',
        status: 'Working...',
        loading_messages: ['Loading...'],
        token: 'override-token',
      },
    ]);
    assert.strictEqual(sessionStatusStub.mock.callCount(), 0);
  });

  it('should set explicit session states in order and return the unmodified response', async () => {
    const response = { ok: true, status: 'processing', agent_status: 'processing', title: 'Research' };
    sessionStatusStub.mock.mockImplementation(() => Promise.resolve(response));
    const setStatus = createSetStatus(client, 'C1234', '1234.5678');

    assert.strictEqual(
      await setStatus({ session: { status: 'processing', title: 'Research', token: 'override-token' } }),
      response,
    );
    await setStatus({ session: { status: 'active' } });
    assert.deepStrictEqual(sessionStatusStub.mock.calls.map((call) => call.arguments[0]), [
      {
        channel_id: 'C1234',
        thread_ts: '1234.5678',
        status: 'processing',
        title: 'Research',
        token: 'override-token',
      },
      { channel_id: 'C1234', thread_ts: '1234.5678', status: 'active' },
    ]);
    assert.strictEqual(setStatusStub.mock.callCount(), 0);
  });

  it('should propagate errors from either API without retrying on the other API', async () => {
    const error = new Error('request failed');
    setStatusStub.mock.mockImplementation(() => Promise.reject(error));
    sessionStatusStub.mock.mockImplementation(() => Promise.reject(error));
    const setStatus = createSetStatus(client, 'C1234', '1234.5678');

    await assert.rejects(setStatus('Working...'), (actual) => actual === error);
    assert.strictEqual(sessionStatusStub.mock.callCount(), 0);
    await assert.rejects(setStatus({ session: { status: 'processing' } }), (actual) => actual === error);
    assert.strictEqual(setStatusStub.mock.callCount(), 1);
    assert.strictEqual(sessionStatusStub.mock.callCount(), 1);
  });

  it('should use the channel_id and thread_ts from factory creation', () => {
    const setStatus = createSetStatus(client, 'C9999', '9999.0000');
    setStatus('processing');

    assert.strictEqual(setStatusStub.mock.callCount(), 1);
    const args = setStatusStub.mock.calls[0].arguments[0];

    assert.equal(args.channel_id, 'C9999');
    assert.equal(args.thread_ts, '9999.0000');
  });
});
