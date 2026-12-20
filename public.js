const db = supabase.createClient(SAHRA.url, SAHRA.key);
const list = document.getElementById('list');

function el(tag, text, cls) {
  const e = document.createElement(tag);
  if (text) e.textContent = text;
  if (cls) e.className = cls;
  return e;
}

function link(label, href) {
  const a = el('a', label);
  a.href = href;
  return a;
}

const $ = (id) => document.getElementById(id);

function say(text) {
  $('msg').textContent = text;
  $('msg').classList.toggle('hidden', !text);
}

// بدون دخول ما تنطلب القائمة أصلاً، والسيرفر يرفضها على أي حال (v137)
async function load() {
  const { data: s } = await db.auth.getSession();
  $('login').classList.toggle('hidden', !!s.session);
  $('members').classList.toggle('hidden', !s.session);
  list.textContent = '';
  if (!s.session) return;
  const { data, error } = await db.rpc('public_agents');
  if (error) return list.append(el('p', 'تعذر التحميل، حاول لاحقاً', 'muted'));
  if (!data.length) return list.append(el('p', 'لا يوجد وكلاء حالياً', 'muted'));
  for (const a of data) {
    const card = el('div', '', 'card');
    if ((a.photo || '').startsWith('https://')) {
      const img = el('img', '', 'avatar');
      img.src = a.photo;
      img.alt = '';
      card.append(img);
    }
    card.append(el('h2', a.name), el('div', 'ID ' + a.public_id, 'muted'));
    for (const [key, label] of FIELDS) {
      if (a[key]) card.append(el('div', label + ': ' + a[key]));
    }
    const links = el('div', '', 'links');
    const digits = (a.phone || '').replace(/\D/g, '').replace(/^00/, '').replace(/^0/, '964');
    if (digits) links.append(link('واتساب', 'https://wa.me/' + digits));
    const tg = (a.telegram || '').replace(/^@/, '').replace(/^https?:\/\/t\.me\//, '');
    if (tg) links.append(link('تليكرام', 'https://t.me/' + encodeURIComponent(tg)));
    card.append(links);
    list.append(card);
  }
}
$('login').addEventListener('submit', async (e) => {
  e.preventDefault();
  const { error } = await db.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value,
  });
  $('password').value = '';
  say(error ? 'البريد أو كلمة السر غير صحيحة' : '');
  if (!error) await load();
});

$('google').addEventListener('click', async () => {
  const { error } = await db.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: location.origin + location.pathname },
  });
  if (error) say('تعذر الدخول بجوجل');
});

$('logout').addEventListener('click', async () => {
  await db.auth.signOut();
  await load();
});

load();
