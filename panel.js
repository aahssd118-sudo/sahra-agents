// كل الصلاحيات يتحقق منها السيرفر؛ الصفحة بس تعرض وتطلب
const db = supabase.createClient(SAHRA.url, SAHRA.key);
const $ = (id) => document.getElementById(id);
const num = (v) => {
  const s = v.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[,\s]/g, '');
  return /^\d{1,15}$/.test(s) ? Number(s) : null;
};
const fmt = (n) => Number(n || 0).toLocaleString('en-US');

function say(text) {
  $('msg').textContent = text;
  $('msg').classList.remove('hidden');
}

// يمنع الضغطتين: عملية وحدة بالمرة
let busy = false;
function guard(form, fn) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    busy = true;
    try {
      await fn(e);
    } catch (err) {
      say(err.message || 'صار خطأ');
    } finally {
      busy = false;
    }
  });
}

async function call(name, params) {
  const { data, error } = await db.rpc(name, params);
  if (error) throw new Error(error.message);
  // بعض الدوال ترجّع رسالة الخطأ نصاً
  if (typeof data === 'string' && data) throw new Error(data);
  return data;
}

// خانة «الوكلاء» وخانة «المالك» نفس الصفحة، وكل وحدة تعرض اللي يخصها
const asOwner = new URLSearchParams(location.search).get('as') === 'owner';
if (asOwner) {
  $('heading').textContent = 'لوحة المالك';
  $('tab1').classList.remove('on');
  $('tab2').classList.add('on');
}

async function load() {
  const { data: s } = await db.auth.getSession();
  if (!s.session) return show(false);
  const me = await call('my_account');
  // المالك يتحدد بالسيرفر (مو بالرتبة): رتبة حسابه ممكن تكون غير admin
  const platform = await call('is_owner');
  const owner = platform || me.role === 'admin';
  const allowed = asOwner ? owner : platform || ['agent', 'admin', 'super'].includes(me.role);
  // ما نطلّعه من حسابه: نفس الجلسة تخدم صفحة الأعضاء
  if (!allowed) {
    show(false);
    return say(asOwner ? 'هذي الخانة للمالك فقط' : 'هذي الخانة للوكلاء فقط');
  }
  $('msg').classList.add('hidden');
  show(true);
  $('who').textContent = me.name + ' • ID ' + me.public_id;
  const w = await db.from('wallets').select('stock').eq('user_id', s.session.user.id).maybeSingle();
  $('stock').textContent = w.error ? '—' : fmt(w.data && w.data.stock);
  $('owner').classList.toggle('hidden', !asOwner);
  me.id = s.session.user.id;
  self = me;
  await loadAgents();
}

function show(inside) {
  $('login').classList.toggle('hidden', inside);
  $('panel').classList.toggle('hidden', !inside);
}


// تفاصيلي: الوكيل يملي تفاصيله، وتنشر بعد موافقة المالك (نفس التطبيق)
let self = null;
let editing = false;

function fillInfo(row) {
  const box = $('infoFields');
  box.textContent = '';
  for (const [key, label] of FIELDS) {
    const i = document.createElement('input');
    i.name = key;
    i.placeholder = label;
    i.value = (row && row[key]) || '';
    box.append(i);
  }
}

async function loadAgents() {
  const rows = await call('agents_list');
  $('agents').textContent = '';
  for (const a of rows) {
    const d = document.createElement('div');
    d.textContent = a.name + ' • ID ' + a.public_id;
    $('agents').append(d);
  }
  const agent = !asOwner && self.role === 'agent';
  $('info').classList.toggle('hidden', !agent);
  // ما نمسح اللي دا يكتبه إذا انعاد التحميل بعد عملية شحن
  if (agent && !editing) {
    fillInfo(rows.find((a) => a.user_id === self.id));
    editing = true;
  }
}

guard($('info'), async () => {
  const params = { p_user: self.id };
  for (const [key, , param] of FIELDS) {
    params[param] = $('info').elements[key].value.trim();
  }
  await call('admin_save_agent_info', params);
  say('انرسل طلبك، يظهر بعد موافقة الإدارة');
});

guard($('login'), async () => {
  const { error } = await db.auth.signInWithPassword({
    email: $('email').value.trim(),
    password: $('password').value,
  });
  $('password').value = '';
  if (error) return say('البريد أو كلمة السر غير صحيحة');
  $('msg').classList.add('hidden');
  await load();
});

guard($('send'), async () => {
  const to = num($('to').value);
  const amount = num($('amount').value);
  if (!to || !amount) return say('اكتب الرقم والكمية بشكل صحيح');
  const { data, error } = await db.rpc('member_lookup', { p_public_id: to });
  if (error) return say(error.message);
  if (!data.length) return say('لا يوجد عضو بهذا الرقم');
  if (!confirm(`تشحن ${fmt(amount)} مجوهرة إلى ${data[0].name} (ID ${to})؟`)) return;
  const r = await db.rpc('stock_transfer', {
    p_public_id: to,
    p_amount: amount,
    p_usd_cents: 0,
    p_note: 'شحن من لوحة الوكيل',
  });
  if (r.error) return say(r.error.message);
  $('to').value = $('amount').value = '';
  say(`تم شحن ${fmt(amount)} مجوهرة إلى ${data[0].name}`);
  await load();
});

guard($('mint'), async () => {
  const amount = num($('mintAmount').value);
  if (!amount) return say('اكتب الكمية');
  if (!confirm(`تضيف ${fmt(amount)} للمخزون؟`)) return;
  const r = await db.rpc('admin_mint', { p_amount: amount });
  if (r.error) return say(r.error.message);
  $('mintAmount').value = '';
  say('انضاف للمخزون');
  await load();
});

guard($('role'), async (e) => {
  const id = num($('agentId').value);
  const role = e.submitter && e.submitter.value;
  if (!id || !role) return say('اكتب رقم العضو');
  if (!confirm(`${role === 'agent' ? 'إضافة وكيل' : 'إلغاء وكالة'} ID ${id}؟`)) return;
  const r = await db.rpc('admin_set_role', { p_public_id: id, p_role: role });
  if (r.error) return say(r.error.message);
  $('agentId').value = '';
  say('تم');
  await load();
});

$('logout').addEventListener('click', async () => {
  await db.auth.signOut();
  editing = false;
  show(false);
});

load().catch((e) => say(e.message));
