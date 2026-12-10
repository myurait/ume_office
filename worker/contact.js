export const TOPICS = {
  farmland: '農地',
  vacant: '空家・空き地',
  inheritance: '相続',
  other: 'その他 / まずは相談したい',
};

const MAX_LENGTH = { name: 100, furigana: 100, tel: 30, email: 254, message: 5000 };
const REQUIRED = ['name', 'tel', 'topic', 'message'];
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const clean = (value) => String(value ?? '').trim();
const oneLine = (value) => clean(value).replace(/[\r\n]+/g, ' ');

// 全角の数字と、ハイフンに見える文字（全角のハイフン・伸ばし棒など）を半角に直す
export function normalizeTel(value) {
  return clean(value)
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/[‐‑–—−－ーｰ]/g, '-');
}

// 区切りを除いて国内の番号かを見る。
// 携帯・IP 電話などの「0X0」で始まる番号は11桁、固定電話とフリーダイヤル（0120）は10桁
export function isPhoneNumber(value) {
  const digits = normalizeTel(value).replace(/[\s\-（）()]/g, '');
  return /^0\d0\d{8}$/.test(digits) || /^0[1-9][1-9]\d{7}$/.test(digits);
}

export function validate(p) {
  for (const key of REQUIRED) {
    if (!clean(p[key])) return 'missing:' + key;
  }
  for (const key of Object.keys(MAX_LENGTH)) {
    if (clean(p[key]).length > MAX_LENGTH[key]) return 'too_long:' + key;
  }
  if (!isPhoneNumber(p.tel)) return 'invalid:tel';
  if (!Object.hasOwn(TOPICS, p.topic)) return 'invalid:topic';
  if (clean(p.email) && !EMAIL_PATTERN.test(clean(p.email))) return 'invalid:email';
  if (p.consent !== 'on') return 'missing:consent';
  return '';
}

function formatReceivedAt(date) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('ja-JP', {
      timeZone: 'Asia/Tokyo',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false,
    }).formatToParts(date).map((part) => [part.type, part.value]),
  );
  return `${parts.year}/${parts.month}/${parts.day} ${parts.hour}:${parts.minute}`;
}

export function buildNotification(p, receivedAt) {
  const entry = {
    name: oneLine(p.name),
    furigana: oneLine(p.furigana),
    tel: oneLine(normalizeTel(p.tel)),
    email: oneLine(p.email),
    topic: TOPICS[p.topic],
    message: clean(p.message),
  };
  const text = [
    'サイトの問い合わせフォームから、次の内容が届きました。',
    '',
    '受付日時：' + formatReceivedAt(receivedAt),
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
    entry.email
      ? 'このメールに返信すると、ご相談者のメールアドレス宛てに送られます。'
      : 'メールアドレスの記入が無いため、お電話でご連絡ください。',
  ].join('\n');
  return {
    subject: `【サイトからの問い合わせ】${entry.name} 様（${entry.topic}）`,
    text,
    replyTo: entry.email || undefined,
  };
}

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });

export async function handleContact(request, env, now = new Date()) {
  if (request.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405);

  let form;
  try {
    form = Object.fromEntries(await request.formData());
  } catch {
    return json({ ok: false, error: 'bad_request' }, 400);
  }

  // 人には見えない入力欄に値があるものは、機械的な送信とみなして通知しない
  if (clean(form.website)) return json({ ok: true });

  const error = validate(form);
  if (error) return json({ ok: false, error }, 400);

  const mail = buildNotification(form, now);
  try {
    await env.CONTACT_MAIL.send({
      to: env.CONTACT_TO,
      from: { email: env.CONTACT_FROM, name: '梅里行政書士事務所 サイト' },
      subject: mail.subject,
      text: mail.text,
      ...(mail.replyTo ? { replyTo: mail.replyTo } : {}),
    });
  } catch (err) {
    console.error('contact mail failed', err);
    return json({ ok: false, error: 'send_failed' }, 502);
  }
  return json({ ok: true });
}
