const CLIENT_ID = '264415427079-9ic9kqr20fffuiocp52e807qu3pab8ef.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets';
const TAB = 'Чеки';
const HEADERS = ['Дата', 'Магазин', 'Товар', 'Кол-во', 'Цена', 'Сумма', 'Категория', 'ID чека'];

const $ = id => document.getElementById(id);
const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* память недоступна */ } },
};
let current = null, token = null, tokenUntil = 0, scanner = null;
const say = t => { $('status').textContent = t; };

// --- Чек ---
function load(text) {
    $('receipt').hidden = true;
    current = null;
    try { current = parseReceipt(text); } catch (e) { return say(e.message); }
    say('');
    const known = store.get('categories', {});
    $('head').textContent = `${current.store} · ${current.date} · ${(current.total ?? current.sum).toFixed(2)} MDL`;
    $('warnings').textContent = current.warnings.length ? 'Проверьте: ' + current.warnings.join(' ') : '';
    $('items').replaceChildren(...current.items.map(it => {
        const row = document.createElement('div');
        row.className = 'item';
        const name = document.createElement('span');
        name.textContent = it.item;
        const sum = document.createElement('span');
        sum.textContent = `${it.qty} × ${it.price.toFixed(2)} = ${it.total.toFixed(2)}`;
        const cat = document.createElement('input');
        cat.placeholder = 'Категория';
        cat.setAttribute('aria-label', 'Категория: ' + it.item);
        cat.setAttribute('list', 'categories');
        cat.value = it.category = known[it.item] || '';
        cat.oninput = () => { it.category = cat.value.trim(); };
        row.append(name, sum, cat);
        return row;
    }));
    $('categories').replaceChildren(...[...new Set(Object.values(known))].map(c => new Option(c, c)));
    $('send').disabled = !current.items.length;
    $('receipt').hidden = false;
    scrollTo(0, 0);
}

// Закладка открывает этот сайт с текстом чека после «#d=». Эта часть адреса на сервер не уходит.
function readHash() {
    if (!location.hash.startsWith('#d=')) return;
    let text;
    try { text = decodeURIComponent(location.hash.slice(3)); } catch { return say('Не удалось прочитать данные закладки.'); }
    history.replaceState(null, '', location.pathname);
    load(text);
}

function bookmarklet() {
    const site = location.origin + location.pathname;
    return `javascript:(()=>{const t=document.body.innerText,i=t.search(/COD\\s+FISCAL/i);if(location.hostname!=='mev.sfs.md'||i<0){alert('Сначала откройте чек на mev.sfs.md');return}const a=t.lastIndexOf('\\n',t.slice(0,i).trimEnd().length-1)+1,e=t.indexOf('Ați depistat');location.href=${JSON.stringify(site)}+'#d='+encodeURIComponent(t.slice(a,e<0?undefined:e))})()`;
}

// --- Сканер ---
function setLink(value) {
    const url = receiptUrl(value);
    $('open').hidden = !url;
    $('fetch').hidden = !url;
    if (url) $('open').href = url;
    say(value && !url ? 'Это не ссылка на чек mev.sfs.md.' : '');
}
async function toggleScan() {
    if (scanner) { const s = scanner; scanner = null; $('scan').textContent = 'Сканировать QR'; await s.stop().catch(() => {}); return; }
    scanner = new Html5Qrcode('reader');
    $('scan').textContent = 'Остановить';
    try {
        await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: 250 }, text => {
            if (!scanner) return;
            $('link').value = text;
            setLink(text);
            toggleScan();
            if (receiptUrl(text) && store.get('key', '')) fetchReceipt();
        }, () => {});
    } catch { scanner = null; $('scan').textContent = 'Сканировать QR'; say('Нет доступа к камере.'); }
}

// --- Загрузка через corsproxy.io ---
// Каждый элемент без вложенных становится отдельной строкой, классы не важны
function htmlToText(html) {
    const lines = [], add = s => { s = s.replace(/\s+/g, ' ').trim(); if (s) lines.push(s); };
    (function walk(el) {
        if (/^(SCRIPT|STYLE|TEMPLATE|NOSCRIPT)$/.test(el.tagName)) return;
        if (!el.children.length) return add(el.textContent);
        for (const n of el.childNodes) n.nodeType === 1 ? walk(n) : n.nodeType === 3 && add(n.data);
    })(new DOMParser().parseFromString(html, 'text/html').body);
    const end = lines.findIndex(l => l.startsWith('Ați depistat'));
    return lines.slice(0, end < 0 ? undefined : end).join('\n');
}
async function fetchReceipt() {
    const url = receiptUrl($('link').value), key = store.get('key', '');
    if (!url) return say('Это не ссылка на чек mev.sfs.md.');
    if (!key) return say('Для загрузки укажите ключ corsproxy.io в «Настройке» или передайте чек закладкой.');
    const short = url.replace('mev.sfs.md/receipt-verifier/', 'sift-mev.sfs.md/receipt/');   // короткий адрес, как в QR
    $('receipt').hidden = true;
    current = null;
    $('fetch').disabled = true;
    say('Загружаю чек…');
    try {
        let r;
        try { r = await fetch(`https://corsproxy.io/?key=${encodeURIComponent(key)}&url=${encodeURIComponent(short)}`); }
        catch { throw new Error('Нет связи с corsproxy.io, или ключ не разрешён для этого сайта.'); }
        const body = await r.text();
        if (!r.ok) {
            let why = '';
            try { why = JSON.parse(body).message || ''; } catch { /* ответ не JSON */ }
            throw new Error(`Чек не загрузился (${r.status}). ${why}`.trim() + ' Откройте его и передайте закладкой.');
        }
        const text = htmlToText(body);
        if (!/COD\s+FISCAL/i.test(text)) throw new Error('В ответе нет чека. Откройте его и передайте закладкой.');
        load(text);
    } catch (e) { say(e.message); }
    finally { $('fetch').disabled = false; }
}

// --- Google Таблица ---
function auth() {
    if (token && Date.now() < tokenUntil) return Promise.resolve();
    if (!window.google?.accounts) return Promise.reject(new Error('Вход Google ещё не загрузился, попробуйте снова.'));
    return new Promise((ok, fail) => google.accounts.oauth2.initTokenClient({
        client_id: CLIENT_ID, scope: SCOPES,
        callback: r => {
            if (r.error) return fail(new Error('Google: ' + r.error));
            token = r.access_token; tokenUntil = Date.now() + (r.expires_in - 60) * 1000; ok();
        },
        error_callback: () => fail(new Error('Вход в Google отменён.')),
    }).requestAccessToken({ prompt: '' }));
}
async function sheets(path, body, method = body ? 'POST' : 'GET') {
    const r = await fetch('https://sheets.googleapis.com/v4/spreadsheets' + path, {
        method, headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
    });
    const data = await r.json();
    if (!r.ok) throw new Error('Google Таблицы: ' + (data.error?.message || r.status));
    return data;
}
const range = r => '/values/' + encodeURIComponent(`'${TAB}'!${r}`);
const asText = s => s ? "'" + s : '';   // чтобы название не превратилось в формулу или дату

async function ensureSheet() {
    let id = store.get('sheet', '');
    if (!id) {
        id = (await sheets('', { properties: { title: 'Мои чеки' }, sheets: [{ properties: { title: TAB } }] })).spreadsheetId;
        store.set('sheet', id);
        showSheet();
    } else {
        const meta = await sheets(`/${id}?fields=sheets.properties.title`);
        if (!meta.sheets.some(s => s.properties.title === TAB))
            await sheets(`/${id}:batchUpdate`, { requests: [{ addSheet: { properties: { title: TAB } } }] });
    }
    const head = await sheets(`/${id}${range('A1:H1')}`);
    if (!head.values) await sheets(`/${id}${range('A1:H1')}?valueInputOption=RAW`, { values: [HEADERS] }, 'PUT');
    return id;
}
async function send() {
    const c = current;
    $('send').disabled = true;
    try {
        await auth();
        say('Записываю…');
        const id = await ensureSheet();
        const ids = (await sheets(`/${id}${range('H2:H')}`)).values || [];
        if (c.id && ids.some(r => r[0] === c.id)) return say('Этот чек уже есть в таблице.');
        await sheets(`/${id}${range('A1')}:append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS`, {
            values: c.items.map(i => [c.date, asText(c.store), asText(i.item), i.qty, i.price, i.total, asText(i.category), asText(c.id)]),
        });
        const known = store.get('categories', {});
        c.items.forEach(i => { if (i.category) known[i.item] = i.category; });
        store.set('categories', known);
        say(`Готово, строк добавлено: ${c.items.length}. `);
        const a = document.createElement('a');
        a.href = 'https://docs.google.com/spreadsheets/d/' + id; a.target = '_blank'; a.rel = 'noopener'; a.textContent = 'Открыть таблицу';
        $('status').append(a);
    } catch (e) { say(e.message); $('send').disabled = false; }
}
function showSheet() {
    const id = store.get('sheet', '');
    $('sheet').value = id ? 'https://docs.google.com/spreadsheets/d/' + id : '';
}

$('scan').onclick = toggleScan;
$('link').oninput = e => setLink(e.target.value);
$('fetch').onclick = fetchReceipt;
$('key').value = store.get('key', '');
$('key').onchange = e => { store.set('key', e.target.value.trim()); say('Сохранено.'); };
$('parse').onclick = () => load($('text').value);
$('send').onclick = send;
$('sheet').onchange = e => {
    const v = e.target.value.trim(), m = v.match(/\/d\/([\w-]{20,})/) || v.match(/^([\w-]{20,})$/);
    if (v && !m) return say('Не похоже на ссылку Google Таблицы.');
    store.set('sheet', m ? m[1] : ''); say('Сохранено.');
};
$('copy').onclick = async () => {
    try { await navigator.clipboard.writeText($('bookmarklet').value); say('Код скопирован.'); } catch { $('bookmarklet').select(); }
};
$('bookmarklet').value = bookmarklet();
showSheet();
addEventListener('hashchange', readHash);
readHash();
