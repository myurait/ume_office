// contact-form.gs を、Google のサービスを差し替えた環境で動かして確かめる。
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');

function makeEnv() {
  const rows = [];
  const mails = [];
  const sheet = {
    appendRow: (r) => rows.push(r),
    setFrozenRows: () => {},
    getLastRow: () => rows.length,
    getRange: (row, col) => ({ setValue: (v) => { rows[row - 1][col - 1] = v; } }),
  };
  let created = false;
  const env = {
    rows, mails,
    SpreadsheetApp: { getActiveSpreadsheet: () => ({
      getSheetByName: () => (created ? sheet : null),
      insertSheet: () => { created = true; return sheet; },
    }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'owner@gmail.com' }) },
    MailApp: { sendEmail: (to, subject, body, opt) => mails.push({ to, subject, body, opt }), getRemainingDailyQuota: () => 100 },
    Utilities: { formatDate: () => '2026/10/18 10:00' },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (s) => ({ setMimeType: () => JSON.parse(s) }) },
    // スクリプトが書き出すログは試験の結果に混ぜない
    console: { log: () => {}, error: () => {} },
  };
  vm.createContext(env);
  vm.runInContext(fs.readFileSync(__dirname + '/contact-form.gs', 'utf8') + '\nthis.doPost = doPost; this.doGet = doGet;', env);
  return env;
}

const valid = { name: '梅里 太郎', furigana: 'うめさと たろう', tel: '080-0000-0000', email: 'taro@example.com', topic: 'farmland', message: '農地を宅地にしたい', consent: 'on' };

// 1. 正しい入力：スプレッドシートに見出し＋1行、メール1通
{
  const env = makeEnv();
  const res = env.doPost({ parameter: valid });
  assert.deepStrictEqual(res, { ok: true });
  assert.strictEqual(env.rows.length, 2);
  assert.strictEqual(env.rows[0][0], '受付日時');
  assert.strictEqual(env.rows[1][1], '梅里 太郎');
  assert.strictEqual(env.rows[1][5], '農地');
  assert.strictEqual(env.rows[1][7], '送信済み');
  assert.strictEqual(env.mails.length, 1);
  assert.strictEqual(env.mails[0].to, 'owner@gmail.com');
  assert.strictEqual(env.mails[0].opt.replyTo, 'taro@example.com');
  assert.ok(env.mails[0].body.includes('農地を宅地にしたい'));
  console.log('ok 1 正しい入力で記録とメールが1件ずつ');
}

// 2. 必須項目が欠けている：記録もメールもしない
{
  const env = makeEnv();
  const res = env.doPost({ parameter: Object.assign({}, valid, { tel: '  ' }) });
  assert.deepStrictEqual(res, { ok: false, error: 'missing:tel' });
  assert.strictEqual(env.rows.length, 0);
  assert.strictEqual(env.mails.length, 0);
  const res2 = env.doPost({ parameter: Object.assign({}, valid, { consent: undefined }) });
  assert.deepStrictEqual(res2, { ok: false, error: 'missing:consent' });
  console.log('ok 2 必須項目の欠けでは送らない');
}

// 3. 見えない入力欄に値がある：記録もメールもしない
{
  const env = makeEnv();
  const res = env.doPost({ parameter: Object.assign({}, valid, { website: 'http://spam.example' }) });
  assert.deepStrictEqual(res, { ok: true });
  assert.strictEqual(env.rows.length, 0);
  assert.strictEqual(env.mails.length, 0);
  console.log('ok 3 見えない入力欄に値があれば送らない');
}

// 4. メールが失敗しても記録は残る
{
  const env = makeEnv();
  env.MailApp.sendEmail = () => { throw new Error('Service invoked too many times'); };
  const res = env.doPost({ parameter: Object.assign({}, valid, { email: '' }) });
  assert.deepStrictEqual(res, { ok: true });
  assert.strictEqual(env.rows.length, 2);
  assert.strictEqual(env.rows[1][7], '送信できず');
  console.log('ok 4 メールが失敗しても記録は残る');
}
