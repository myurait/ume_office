/**
 * 梅里行政書士事務所サイトの問い合わせフォームの受付。
 *
 * スプレッドシートの「拡張機能 → Apps Script」に貼り付け、ウェブアプリとして公開して使う。
 * 問い合わせはまずこのスプレッドシートに 1 行ずつ記録し、そのあとメールで通知する。
 * メールが送信の上限などで失敗しても、スプレッドシートには中身が残る。
 */

// 通知の受信先。空のままなら、このスクリプトを公開したアカウントのアドレスに届く。
const RECIPIENT = '';

const SHEET_NAME = '問い合わせ';
const HEADERS = ['受付日時', 'お名前', 'ふりがな', '電話番号', 'メールアドレス', 'ご相談内容の種類', 'ご相談内容', 'メール通知'];
const TOPICS = {
  farmland: '農地',
  vacant: '空家・空き地',
  inheritance: '相続',
  other: 'その他 / まずは相談したい',
};
const MAX_LENGTH = { name: 100, furigana: 100, tel: 30, email: 254, message: 5000 };

function doPost(e) {
  const p = (e && e.parameter) || {};

  // 人には見えない入力欄に値があるものは、機械的な送信とみなして記録も通知もしない
  if (p.website) return respond_({ ok: true });

  const error = validate_(p);
  if (error) return respond_({ ok: false, error: error });

  const entry = {
    receivedAt: new Date(),
    name: clean_(p.name),
    furigana: clean_(p.furigana),
    tel: clean_(p.tel),
    email: clean_(p.email),
    topic: TOPICS[p.topic] || clean_(p.topic),
    message: clean_(p.message),
  };

  const row = record_(entry);
  const mailed = notify_(entry);
  markNotified_(row, mailed);
  return respond_({ ok: true });
}

// 公開したウェブアプリの URL をブラウザで開いたときの表示。動いているかの確認に使う。
function doGet() {
  return respond_({ ok: true, message: '問い合わせの受付は動いています' });
}

function validate_(p) {
  const required = ['name', 'tel', 'topic', 'message'];
  for (const key of required) {
    if (!clean_(p[key])) return 'missing:' + key;
  }
  for (const key of Object.keys(MAX_LENGTH)) {
    if (clean_(p[key]).length > MAX_LENGTH[key]) return 'too_long:' + key;
  }
  if (p.consent !== 'on') return 'missing:consent';
  return '';
}

function clean_(value) {
  return String(value == null ? '' : value).trim();
}

function sheet_() {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let sheet = book.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = book.insertSheet(SHEET_NAME);
    sheet.appendRow(HEADERS);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function record_(entry) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = sheet_();
    sheet.appendRow([entry.receivedAt, entry.name, entry.furigana, entry.tel, entry.email, entry.topic, entry.message, '送信中']);
    return sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }
}

function notify_(entry) {
  const to = RECIPIENT || Session.getEffectiveUser().getEmail();
  const body = [
    'サイトの問い合わせフォームから、次の内容が届きました。',
    '',
    '受付日時：' + Utilities.formatDate(entry.receivedAt, 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'),
    'お名前：' + entry.name,
    'ふりがな：' + (entry.furigana || '（未記入）'),
    '電話番号：' + entry.tel,
    'メールアドレス：' + (entry.email || '（未記入）'),
    'ご相談内容の種類：' + entry.topic,
    '',
    '【ご相談内容】',
    entry.message,
    '',
    '―――',
    'この内容は、スプレッドシートの「' + SHEET_NAME + '」にも記録されています。',
  ].join('\n');
  const options = { name: '梅里行政書士事務所 サイト' };
  if (entry.email) options.replyTo = entry.email;
  try {
    MailApp.sendEmail(to, '【サイトからの問い合わせ】' + entry.name + ' 様（' + entry.topic + '）', body, options);
    return true;
  } catch (err) {
    console.error(err);
    return false;
  }
}

function markNotified_(row, mailed) {
  sheet_().getRange(row, HEADERS.length).setValue(mailed ? '送信済み' : '送信できず');
}

function respond_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

// 手順書の「送信できる残りの数を確かめる」で使う。エディタで選んで実行し、実行ログを見る。
function checkRemainingQuota() {
  console.log('今日あと送れるメールの数：' + MailApp.getRemainingDailyQuota());
}
