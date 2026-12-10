import { test } from 'node:test';
import assert from 'node:assert/strict';
import { handleContact } from './contact.js';

const valid = {
  name: '梅里 太郎',
  furigana: 'うめさと たろう',
  tel: '080-0000-0000',
  email: 'taro@example.com',
  topic: 'farmland',
  message: '農地を宅地にしたい',
  consent: 'on',
};

function makeEnv(send) {
  const sent = [];
  return {
    sent,
    CONTACT_TO: 'owner@gmail.com',
    CONTACT_FROM: 'contact@example.com',
    CONTACT_MAIL: { send: send ?? (async (message) => { sent.push(message); }) },
  };
}

const post = (fields) =>
  new Request('https://example.com/api/contact', {
    method: 'POST',
    body: new URLSearchParams(fields),
  });

const receivedAt = new Date('2026-12-10T01:05:00Z');

test('正しい入力では通知が1通届き、返信先がご相談者になる', async () => {
  const env = makeEnv();
  const res = await handleContact(post(valid), env, receivedAt);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(env.sent.length, 1);
  const [mail] = env.sent;
  assert.equal(mail.to, 'owner@gmail.com');
  assert.equal(mail.from.email, 'contact@example.com');
  assert.equal(mail.replyTo, 'taro@example.com');
  assert.equal(mail.subject, '【サイトからの問い合わせ】梅里 太郎 様（農地）');
  assert.ok(mail.text.includes('受付日時：2026/12/10 10:05'));
  assert.ok(mail.text.includes('農地を宅地にしたい'));
});

test('メールアドレスが空なら返信先を付けず、電話での連絡を案内する', async () => {
  const env = makeEnv();
  const res = await handleContact(post({ ...valid, email: '' }), env, receivedAt);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal('replyTo' in env.sent[0], false);
  assert.ok(env.sent[0].text.includes('メールアドレス：（未記入）'));
  assert.ok(env.sent[0].text.includes('お電話でご連絡ください'));
});

test('必須項目や同意が欠けていれば送らない', async () => {
  const env = makeEnv();
  const res = await handleContact(post({ ...valid, tel: '  ' }), env);
  assert.equal(res.status, 400);
  assert.deepEqual(await res.json(), { ok: false, error: 'missing:tel' });
  const { consent, ...withoutConsent } = valid;
  const res2 = await handleContact(post(withoutConsent), env);
  assert.deepEqual(await res2.json(), { ok: false, error: 'missing:consent' });
  assert.equal(env.sent.length, 0);
});

test('選択肢に無い相談の種類や形の崩れたメールアドレスは送らない', async () => {
  const env = makeEnv();
  const res = await handleContact(post({ ...valid, topic: 'unknown' }), env);
  assert.deepEqual(await res.json(), { ok: false, error: 'invalid:topic' });
  const res2 = await handleContact(post({ ...valid, email: 'taro@' }), env);
  assert.deepEqual(await res2.json(), { ok: false, error: 'invalid:email' });
  assert.equal(env.sent.length, 0);
});

test('市外局番から始まる10桁か11桁の電話番号は、区切りや全角の数字でも受け付ける', async () => {
  for (const tel of ['080-1234-5678', '043 486 0000', '(043)486-0000', '０８０－１２３４－５６７８', '0120-123-456', '05012345678']) {
    const env = makeEnv();
    const res = await handleContact(post({ ...valid, tel }), env, receivedAt);
    assert.deepEqual(await res.json(), { ok: true }, tel);
  }
});

test('全角の数字と、全角のハイフン・伸ばし棒は、半角に直して通知に載せる', async () => {
  for (const tel of ['０８０－１２３４－５６７８', '０８０ー１２３４ー５６７８', '080ｰ1234−5678']) {
    const env = makeEnv();
    const res = await handleContact(post({ ...valid, tel }), env, receivedAt);
    assert.deepEqual(await res.json(), { ok: true }, tel);
    assert.ok(env.sent[0].text.includes('電話番号：080-1234-5678'), tel);
  }
});

test('電話番号として成り立たない入力は送らない', async () => {
  for (const tel of ['1234', '080-1234-567', '080-1234-56789', '80-1234-5678', '080-abcd-5678', '+81-80-1234-5678']) {
    const env = makeEnv();
    const res = await handleContact(post({ ...valid, tel }), env);
    assert.deepEqual(await res.json(), { ok: false, error: 'invalid:tel' }, tel);
    assert.equal(env.sent.length, 0);
  }
});

test('見えない入力欄に値があれば、成功を返して送らない', async () => {
  const env = makeEnv();
  const res = await handleContact(post({ ...valid, website: 'http://spam.example' }), env);
  assert.deepEqual(await res.json(), { ok: true });
  assert.equal(env.sent.length, 0);
});

test('名前の改行は件名で1行にまとめる', async () => {
  const env = makeEnv();
  await handleContact(post({ ...valid, name: '梅里\r\nBcc: x@example.com' }), env, receivedAt);
  assert.equal(env.sent[0].subject.includes('\n'), false);
});

test('メールの送信に失敗したら失敗を返す', async () => {
  const env = makeEnv(async () => { throw new Error('daily limit'); });
  const original = console.error;
  console.error = () => {};
  try {
    const res = await handleContact(post(valid), env);
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), { ok: false, error: 'send_failed' });
  } finally {
    console.error = original;
  }
});

test('POST 以外は受け付けない', async () => {
  const env = makeEnv();
  const res = await handleContact(new Request('https://example.com/api/contact'), env);
  assert.equal(res.status, 405);
});
