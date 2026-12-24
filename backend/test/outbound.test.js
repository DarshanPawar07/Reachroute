import './env.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { sendVerified } from '../src/whatsapp/outbound.js';

const phone = '919876543210';
const jid = phone + '@s.whatsapp.net';
const reject = async () => { throw new Error('bad-request'); };
function fixture(overrides = {}) {
  const sent = [], warnings = [];
  const sock = {
    onWhatsApp: async () => [{ exists: true, jid }],
    presenceSubscribe: async () => {},
    sendPresenceUpdate: async () => {},
    sendMessage: async (to, data) => {
      assert.equal(to, jid);
      sent.push(data);
      return { key: { id: 'receipt' } };
    },
    ...overrides,
  };
  const send = (parts = [{ text: 'hello' }]) => sendVerified(sock, phone, parts, {
    log: { warn: details => warnings.push(details) },
    wait: async () => {}, remember: () => {}, notRegistered: () => new Error('unregistered'),
  });
  return { sent, warnings, send };
}

test('a rejected v7 lookup is never repeated as a second identical query', async () => {
  let queries = 0;
  const f = fixture({ onWhatsApp: reject, executeUSyncQuery: async () => { queries++; } });
  await assert.rejects(f.send(), e => e.waStage === 'lookup');
  assert.equal(queries, 0);
  assert.equal(f.sent.length, 0);
});

test('failed verification never sends or silently skips a request rejection', async () => {
  const f = fixture({ onWhatsApp: reject, executeUSyncQuery: reject });
  await assert.rejects(f.send(), e => e.waStage === 'lookup');
  assert.equal(f.sent.length, 0);
  const absent = fixture({ onWhatsApp: async () => [] });
  await assert.rejects(absent.send(), /unregistered/);
  assert.equal(absent.sent.length, 0);
});

test('typing indicator rejection is optional, provider restrictions are not', async () => {
  const f = fixture({ presenceSubscribe: reject });
  await f.send();
  assert.equal(f.sent.length, 1);
  const blocked = fixture({ presenceSubscribe: async () => { throw new Error('forbidden'); } });
  await assert.rejects(blocked.send(), /forbidden/);
  assert.equal(blocked.sent.length, 0);
});

test('rejected message is never retried and partial sends are flagged', async () => {
  let attempts = 0;
  const f = fixture({ sendMessage: async () => { attempts++; return reject(); } });
  await assert.rejects(f.send(), e => e.waStage === 'text' && !e.waPartial);
  assert.equal(attempts, 1);
  const partial = fixture({ sendMessage: async (_, content) => content.text ? reject() : { key: { id: 'media' } } });
  await assert.rejects(partial.send([{ audio: true }, { text: 'hello' }]), e => e.waPartial && e.waStage === 'text');
});

const doc = { document: Buffer.alloc(26 * 1024), mimetype: 'application/pdf', fileName: 'test.pdf' };

test('media connection and upload failures are distinguished before sending', async () => {
  for (const stage of ['media connection', 'media upload']) {
    const f = fixture({
      refreshMediaConn: stage === 'media connection' ? reject : async () => {},
      waUploadToServer: reject,
      sendMessage: async (_, __, opts) => opts.upload('fixture', {}),
    });
    await assert.rejects(f.send([doc]), err => err.waStage === stage);
    assert.equal(f.warnings.at(-1).media.bytes, 26624);
  }
});

test('real Baileys prepares a document, refreshes stale upload hosts and never resends the message', async () => {
  const { generateWAMessage } = await import('@whiskeysockets/baileys');
  let attempts = 0, sends = 0;
  const refresh = [];
  const f = fixture({
    refreshMediaConn: async force => { refresh.push(Boolean(force)); },
    waUploadToServer: async () => {
      if (++attempts === 1) throw new Error('Media upload failed on all hosts');
      return { mediaUrl: 'https://example.invalid/media', directPath: '/media' };
    },
    sendMessage: async (to, content, opts) => {
      sends++;
      const msg = await generateWAMessage(to, content, { ...opts, userJid: jid, messageId: 'local' });
      assert.equal(msg.message.documentMessage.fileName, 'test.pdf');
      return msg;
    },
  });
  await f.send([doc]);
  assert.deepEqual(refresh, [false, true]);
  assert.equal(sends, 1);
  assert.equal(attempts, 2);
});

test('a rejection after upload is distinguished from a rejected file', async () => {
  const f = fixture({
    refreshMediaConn: async () => {},
    waUploadToServer: async () => ({}),
    sendMessage: async (_, __, opts) => { await opts.upload('fixture', {}); return reject(); },
  });
  await assert.rejects(f.send([doc]), err => err.waStage === 'attachment relay');
});

const lid = '123456789012345@lid';
const mapping = { getLIDForPN: async pn => { assert.equal(pn, jid); return lid; } };

for (const kind of ['text', 'PDF']) {
  test(kind + ' uses the mapped LID for presence and the actual generated message', async () => {
    const { generateWAMessage } = await import('@whiskeysockets/baileys');
    let sends = 0;
    const f = fixture({
      signalRepository: { lidMapping: mapping },
      presenceSubscribe: async to => assert.equal(to, lid),
      refreshMediaConn: async () => {},
      waUploadToServer: async () => ({ mediaUrl: 'https://example.invalid/file', directPath: '/file' }),
      sendMessage: async (to, content, options) => {
        sends++;
        assert.equal(to, lid);
        const m = await generateWAMessage(to, content, { ...options, userJid: jid, messageId: 'local' });
        assert.equal(m.key.remoteJid, lid);
        if (kind === 'PDF') assert.equal(m.message.documentMessage.caption, 'hello');
        else assert.equal(m.message.extendedTextMessage?.text ?? m.message.conversation, 'hello');
        return m;
      },
    });
    const result = await f.send(kind === 'PDF' ? [{ ...doc, caption: 'hello' }] : [{ text: 'hello' }]);
    assert.equal(result.id, 'local');
    assert.equal(sends, 1);
  });

  test(kind + ' distinguishes pre-relay session failure without resending', async () => {
    let attempts = 0;
    const f = fixture({
      signalRepository: { lidMapping: mapping },
      refreshMediaConn: async () => {},
      waUploadToServer: async () => ({}),
      sendMessage: async (to, content, options) => {
        attempts++;
        if (options) await options.upload('fixture', {});
        const err = new Error('bad-request');
        err.stack += '\n    at assertSessions (file:///lib/Socket/messages-send.js:176:28)';
        throw err;
      },
    });
    await assert.rejects(f.send(kind === 'PDF' ? [doc] : undefined), e => e.waStage === 'device sessions' && !e.waPartial);
    assert.equal(attempts, 1);
  });
}

test('identity lookup error stops the send and no identity is guessed', async () => {
  const f = fixture({ signalRepository: { lidMapping: { getLIDForPN: reject } } });
  await assert.rejects(f.send(), e => e.waStage === 'recipient identity');
  assert.equal(f.sent.length, 0);
});

test('a missing message ID cannot be mistaken for successful delivery', async () => {
  for (const content of [{ text: 'hello' }, doc]) {
    const f = fixture({ sendMessage: async () => undefined });
    await assert.rejects(f.send([content]), e => e.waStage === 'unconfirmed');
  }
});
