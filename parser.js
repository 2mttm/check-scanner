// Разбор чека mev.sfs.md из обычного текста. От классов и вёрстки сайта не зависит.
(function (root) {
    const MONEY = '-?\\d{1,3}(?:[ \\u00a0]\\d{3})+[.,]\\d{2}|-?\\d+[.,]\\d{2}';
    const UNIT = '(?:buc|kg|кг|шт|gr|g|ml|l|m)\\.?';
    // [название] количество [ед.] x цена [= сумма [буква НДС]]
    const QTY = new RegExp('^(.*?)(?:^|\\s|(?<=[^\\d.,]))(\\d+(?:[.,]\\d+)?)\\s*(?:' + UNIT + ')?\\s*[xXхХ×]\\s*(' + MONEY + ')(?:\\s*=?\\s*(' + MONEY + ')\\s*[A-ZА-Я]?)?$', 'i');
    const AMOUNT = new RegExp('^=?\\s*(' + MONEY + ')\\s*[A-ZА-Я]?$', 'i');
    const DISCOUNT = /reducere|discount|скидк|rabat/i;
    const num = s => parseFloat(s.replace(/[ \u00a0]/g, '').replace(',', '.'));
    const round = n => Math.round(n * 100) / 100;

    function parseReceipt(text) {
        const lines = text.split(/[\n\t]+/).map(s => s.replace(/[\s\u00a0]+/g, ' ').trim()).filter(Boolean);
        const start = lines.findIndex(l => /COD\s+FISCAL|^IDNO\b|^C\.\s*F\./i.test(l));
        if (start < 0) throw new Error('Это не похоже на чек: нет строки «COD FISCAL».');
        const find = re => { for (const l of lines.slice(start)) { const m = l.match(re); if (m) return m; } return null; };
        const joined = lines.slice(start).join('\n');

        const store = start > 0 ? lines[start - 1] : '';
        const reg = (joined.match(/[ÎI]NREGISTRARE:?\s*([A-Z]?\d{6,})/i) || [])[1] || '';
        const date = find(/(\d{2})[./-](\d{2})[./-](\d{4})/);
        const time = find(/\b(\d{2}:\d{2}(?::\d{2})?)\b/);
        const totalMatch = joined.match(new RegExp('(?:^|\\n)TOTAL(?:\\s+(?:LEI|MDL))?[:\\s]*(' + MONEY + ')', 'i'));
        const total = totalMatch ? num(totalMatch[1]) : null;
        const fiscalNo = (joined.match(/BON FISCAL\s*(?:№|N[r.o]*)?\s*:?\s*(\d+)/i) || [])[1] || '';
        const counter = [...joined.matchAll(/(?:^|\n)(\d{8,12})(?=\n|$)/g)].map(m => m[1]).pop() || '';

        const items = [];
        let name = [];
        for (let i = start + 1; i < lines.length; i++) {
            const line = lines[i];
            if (/^(SUB)?TOTAL\b/i.test(line)) break;
            if (!/[\p{L}\d]/u.test(line)) { name = []; continue; }              // разделитель
            if (/[ÎI]NREGISTRARE/i.test(line)) { name = []; continue; }

            const q = line.match(QTY);
            if (q) {
                if (q[1].trim()) name.push(q[1].trim());
                const qty = num(q[2]), price = num(q[3]);
                let sum = q[4] ? num(q[4]) : null;
                if (sum === null && lines[i + 1] && AMOUNT.test(lines[i + 1])) sum = num(lines[++i].match(AMOUNT)[1]);
                if (sum === null) sum = round(qty * price);
                items.push({ item: name.join(' ') || 'Без названия', qty, price, total: sum });
                name = [];
                continue;
            }
            const a = line.match(AMOUNT) || line.match(new RegExp('^(?<n>.*\\S)\\s+(' + MONEY + ')\\s*[A-Z]?$', 'i'));
            if (a) {
                const label = [...name, a.groups?.n || ''].join(' ').trim();
                let v = num(a.groups?.n ? a[2] : a[1]);
                if (DISCOUNT.test(label) || v < 0) {
                    v = -Math.abs(v);
                    items.push({ item: label || 'Скидка', qty: 1, price: v, total: v });
                    name = [];
                    continue;
                }
                if (!a.groups?.n) { name = []; continue; }
            }
            name.push(line);
        }

        const sum = round(items.reduce((s, x) => s + x.total, 0));
        const warnings = [];
        if (!items.length) warnings.push('Товары не найдены.');
        if (total === null) warnings.push('Не найден итог чека.');
        else if (Math.abs(sum - total) > 0.011) warnings.push(`Сумма товаров ${sum.toFixed(2)} не равна итогу ${total.toFixed(2)}.`);
        if (!date) warnings.push('Не найдена дата.');

        const day = date ? `${date[3]}-${date[2]}-${date[1]}` : '';
        return {
            store, reg, total, sum, items, warnings,
            date: day + (day && time ? ' ' + time[1] : ''),
            id: [reg, counter || fiscalNo, day].filter(Boolean).join('/'),
        };
    }

    // Приводит обе формы ссылок из QR к странице проверки
    function receiptUrl(value) {
        let u;
        try { u = new URL(value.trim()); } catch { return null; }
        if (u.protocol !== 'https:' || !['mev.sfs.md', 'sift-mev.sfs.md'].includes(u.hostname)) return null;
        const p = u.pathname.split('/').filter(Boolean);
        if (!['receipt', 'receipt-verifier'].includes(p[0]) || ![2, 5].includes(p.length)) return null;
        return 'https://mev.sfs.md/receipt-verifier/' + p.slice(1).join('/');
    }

    const api = { parseReceipt, receiptUrl };
    if (typeof module !== 'undefined') module.exports = api; else Object.assign(root, api);
})(this);
