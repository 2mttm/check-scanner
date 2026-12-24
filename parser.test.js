// node parser.test.js
const assert = require('assert');
const { parseReceipt, receiptUrl } = require('./parser.js');
const D = '`'.repeat(48);
const page = (h, items, total, date, time, no, counter, sep = '\n') => [...h, D, ...items.flatMap(([n, q, p, d]) => [n + sep + `${q.toFixed(d)} x ${p}`, (q * p).toFixed(2) + ' A']), D, 'TOTAL', total, D, 'TVA A 20.00%', '1.00', D, 'CARD', total, D, 'DATA ' + date, 'ORA ' + time, 'BON FISCAL', '№: ' + no, 'NUMĂRUL FABRICĂRII', '02504049', D, counter].join('\n');
const lar = ['Verificarea bonului fiscal', 'S.C. "LAROMVAL" S.R.L', 'COD FISCAL: 1005600005795', 'mun. Chisinau str Cornului 17', 'NUMARUL DE ÎNREGISTRARE: J503012378'];
const sup = ['SUPRATEN S.A.', 'COD FISCAL: 1003600005791', 'mun. Chisinau, str. M.Manole 14/1', 'NUMARUL DE ÎNREGISTRARE: J106002145'];
const R = [
    [lar, [['Spuma 300ml AKFIX 80', 1, '69.00', 5], ['Teava plomy Pex-Al', 4, '17.00', 5]], '137.00', '22.12.2026', '18:03:31', '0053', '0000002078'],
    [lar, [['Manson PPR scurjere', 1, '16.00', 5], ['Pinza p/u ferestreu', 1, '7.00', 5], ['Reducere de elast 50', 1, '8.00', 5], ['Troinik 50h50 x45" P', 1, '15.00', 5], ['Teu 16x16x16 arp', 1, '96.00', 5], ['Garnitura silicon bu', 2, '2.25', 5], ['Ugol 50*45 PP', 2, '10.00', 5], ['Teava PP d 50h250 Gr', 1, '16.00', 5], ['Teava 50h1000 PP Gr', 1, '32.00', 5], ['Banda fum 10m*12mm R', 1, '10.00', 5], ['Sredstvo dlia udalen', 1, '37.00', 5]], '261.50', '22.12.2026', '12:43:34', '0018', '0000002043'],
    [sup, [['Teu PEX-AL 16*16*16 multistrat', 1, '214.00', 3], ['Racord PEX-AL FE 16*1/2 multistrat', 2, '88.00', 3], ['Chiuveta inox 480*480 0,6 satin HA', 1, '504.00', 3], ['Baterie chiuveta satin 891 SUS ZER', 1, '300.00', 3], ['Carota diamantata D 25mm fara burg', 1, '60.00', 3], ['##Surub KGM 3.5*35 metal/g.c. __50', 1, '13.40', 3], ['##Silicon sanitar 280ml transparen', 1, '72.00', 3], ['Pistol silicon Total THT21809', 1, '77.00', 3]], '1416.40', '18.12.2026', '15:30:48', '0238', '0000392976'],
];
for (const r of R) for (const sep of ['\n', ' ', '\t']) {
    const p = parseReceipt(page(...r, sep));
    assert.deepStrictEqual(p.warnings, []);
    assert.deepStrictEqual(p.items.map(i => [i.item, i.qty, i.price]), r[1].map(i => [i[0], i[1], +i[2]]));
    assert.equal(p.total, +r[2]);
    assert.equal(p.store, r[0].at(-4));
    assert.equal(p.date.slice(11), r[4]);
}
assert.equal(parseReceipt(page(...R[2])).id, 'J106002145/0000392976/2026-12-18');
// Придуманные случаи: вес, скидка, итог с пробелом, неполный чек
const x = parseReceipt(['Magazin SRL', 'COD FISCAL: 1', D, 'Banane', '0.452 x 39.90', '18.03 A', 'Discount', '-3.03', 'TV', '1 x 1000.00', '1 000.00 A', D, 'TOTAL', '1 015.00', 'DATA 01.12.2026', 'ORA 10:00:00'].join('\n'));
assert.deepStrictEqual(x.items.map(i => i.total), [18.03, -3.03, 1000]); assert.deepStrictEqual(x.warnings, []);
assert.equal(parseReceipt(page(...R[0]).replace('137.00', '150.00')).warnings.length, 1);
assert.throws(() => parseReceipt('Just a moment...'));
assert.equal(receiptUrl('https://sift-mev.sfs.md/receipt/J106002145/1416.40/392976/2026-12-18'), 'https://mev.sfs.md/receipt-verifier/J106002145/1416.40/392976/2026-12-18');
assert.equal(receiptUrl('https://sift-mev.sfs.md/receipt/13A7378D9B52E27FEEFE959105C78569'), 'https://mev.sfs.md/receipt-verifier/13A7378D9B52E27FEEFE959105C78569');
assert.equal(receiptUrl('https://evil.com/receipt/1'), null);
module.exports = { page, R };
console.log('OK');
