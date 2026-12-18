import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import test from 'node:test';
import { materialChildEntries } from '../src/domain/relationships.js';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const manifest = read('data/manifest.json');
const database = read('data/materials.json').materialDb;
const product = read('data/products/LGS233.json');
const byCode = new Map(Object.values(database.materials).map(material => [material.code, material]));
const component = (rows, symbol) => rows.find(row => row.comp_code === symbol);

test('LGS233 V5 covers all four colors while effective V4.3 and historical snapshots stay unchanged', () => {
  const registry = manifest.productRevisions.LGS233;
  assert.equal(registry.currentRevision, 'V5');
  assert.equal(registry.effectiveRevision, 'V4.3');
  assert.equal(registry.currentRevisionInfo.workflowState, 'draft');
  assert.equal(createHash('sha256').update(JSON.stringify(registry.revisions)).digest('hex'),
    '590290480c842560a0be99166e60e853a2ba4e2ccf44526f4be83cd47ba5d6e5');
  assert.equal(Object.keys(product.color_info).length, 4);
  assert.deepEqual(manifest.productAssets.LGS233.V5.manuals, []);
  assert.deepEqual(manifest.productAssets.LGS233.V5.images, {});
  assert.equal(manifest.productAssets.LGS233.V5.assemblyModels.length, 1);
});

test('shared frames, hardware quantities, and welded assemblies resolve for every color', () => {
  for (const [color, variant] of Object.entries(product.color_info)) {
    const rows = variant.materials;
    const white = variant.sku === 'LGS233WH02S';
    for (const symbol of ['M', 'S', 'X01', 'Y09']) assert.equal(component(rows, symbol), undefined);
    const pack = rows.find(row => /WJB/.test(row.mat_code));
    assert.equal(pack.mat_code, white ? 'LGS233WJBWHV5' : 'LGS133233WJBBHV5');
    const hardware = pack.materials;
    assert.equal(hardware.length, 9);
    assert.equal(hardware.some(row => row.mat_code.startsWith('NLDP15508020')), false);
    const packId = byCode.get(pack.mat_code).id;
    const packEntries = database.bomEntries.filter(entry => entry.parentType === 'material' &&
      entry.parentId === packId && entry.productCode === 'LGS233' && entry.color === color);
    assert.deepEqual(
      packEntries.map(entry => [entry.childMaterialId || entry.materialId, entry.qty]),
      hardware.map(row => [byCode.get(row.mat_code).id, row.qty]),
    );
    assert.equal(hardware.find(row => row.mat_code === (white ? 'NLPLS6022WZ' : 'NLPLS6022BZ')).qty, '16+2');
    assert.equal(hardware.find(row => row.mat_code === (white ? 'NLPLS6010WZ' : 'NLPLS6010BZ')).qty, '10+2');
    assert.equal(hardware.find(row => row.mat_code === (white ? 'TZJD629825WH' : 'TZJD629825BH')).qty, '6');
    for (const symbol of ['C', 'D', 'E']) {
      const frame = component(rows, symbol);
      assert.ok(frame.mat_code.startsWith('LGS133'));
      assert.ok(frame.mat_code.includes(white ? 'WH' : 'BH'));
    }
    for (const symbol of ['J', 'K']) {
      const row = component(rows, symbol);
      assert.equal(row.spec, '895x62x15mm');
      assert.equal(row.materials.find(item => item.mat_code === 'FG1515065464').qty, '0.174863');
      assert.equal(row.materials.find(item => item.mat_code === (white ? 'M6GS1515WH' : 'M6GS1515BH')).qty, '1');
    }
    for (const symbol of ['F', 'G']) {
      const row = component(rows, symbol);
      assert.equal(row.spec, '843x15x15mm');
      assert.equal(row.materials.find(item => item.mat_code === 'FG1515065718').qty, '0.142857');
      assert.equal(row.materials.find(item => item.mat_code === 'FG132132105190').qty, '0.015625');
    }
    assert.equal(component(rows, '6').qty, '2');
    assert.equal(component(rows, 'Y08').qty, '9');
    for (const row of rows) {
      const record = byCode.get(row.mat_code);
      assert.ok(record, row.mat_code);
      assert.equal(row.spec, record.spec.zh);
      const entry = database.bomEntries.find(item => item.parentType === 'product' &&
        item.productCode === 'LGS233' && item.color === color && item.materialId === record.id);
      assert.ok(entry);
      assert.equal(entry.qty, row.qty);
      assert.equal(entry.remark || '', row.remark || '');
    }
    for (const [code, quantity] of [['PE720X400', '4'], ['PE950X60', '1'], ['PE970X120', '1']]) {
      assert.equal(rows.find(row => row.mat_code === code).qty, quantity);
    }
    const weldedArmBag = rows.find(row => row.mat_code === 'PE970X120');
    assert.equal(weldedArmBag.spec, '970×120mm');
    assert.match(weldedArmBag.remark, /J\/K.*75mm/);
    assert.equal(rows.some(row => ['PE620X60', 'PE1160X120'].includes(row.mat_code)), false);
  }
});

test('J includes the rivet nut and side frames use matching tube-cap colors in both BOM shards', () => {
  for (const [color, variant] of Object.entries(product.color_info)) {
    const cap = variant.sku === 'LGS233WH02S' ? 'M6GS1515WH' : 'M6GS1515BH';
    for (const [symbol, code, quantity] of [
      ['J', 'M6LMLM', '1'], ['D', cap, '2'], ['E', cap, '2'],
    ]) {
      const row = component(variant.materials, symbol);
      const children = row.materials.filter(item =>
        symbol === 'J' ? item.mat_code === code : item.mat_code.startsWith('M6GS1515'));
      assert.deepEqual(children.map(item => [item.mat_code, item.qty]), [[code, quantity]],
        variant.sku + ' ' + symbol);

      const entries = materialChildEntries(
        { materialDb: database }, byCode.get(row.mat_code).id, 'LGS233', color,
      );
      assert.deepEqual(
        entries.map(entry => [entry.childMaterialId || entry.materialId, entry.qty]),
        row.materials.map(item => [byCode.get(item.mat_code).id, item.qty]),
        variant.sku + ' ' + symbol,
      );
    }
  }
});

test('main-tube laser programs leave at least 80 mm for clamping', () => {
  for (const [stock, cut, count] of [[5718, 803, 7], [5464, 895, 6], [5464, 44, 122]]) {
    assert.equal(Math.floor((stock - 80) / cut), count);
    assert.ok(stock - cut * count >= 80);
  }
});

test('all four draft colors use the revised packing specifications and quantities', () => {
  for (const variant of Object.values(product.color_info)) {
    const rows = variant.materials;
    const carton = rows.find(row => row.mat_code.startsWith('LGS233ZFX'));
    assert.equal(carton.spec, '960x560x100mm');
    assert.equal(carton.qty, '1');
    for (const [code, spec, qty] of [
      ['PM19019070', '16kg, 190x190x70mm', '1'],
      ['PM5609012', '20kg, 560x90x12mm', '2'],
      ['PM18011055', '16kg, 180x110x55mm', '1'],
      ['ZHJ5050908T', '50x50x90x8Tmm', '2'],
      ['ZK925100', '单瓦925x100mm', '1'],
    ]) {
      const [row, ...duplicates] = rows.filter(item => item.mat_code === code);
      assert.equal(duplicates.length, 0);
      assert.equal(row.spec, spec);
      assert.equal(row.qty, qty);
    }
    assert.equal(rows.some(row => ['ZHJ505090', 'ZHJ5050100', 'PM5529012'].includes(row.mat_code)), false);
  }
});

test('80 mm connectors use the owner-approved 64 cuts with a nominal 70 mm tail', () => {
  assert.equal(5190 - 80 * 64, 70);
  assert.equal(1 / 64, 0.015625);
  assert.ok(70 >= 50 && 70 <= 80);
  const parents = new Set(Object.values(database.materials)
    .filter(material => /^LGS233X[HQ]YHL.*V5$/.test(material.code)).map(material => material.id));
  const rawId = byCode.get('FG132132105190').id;
  const entries = database.bomEntries.filter(entry => entry.parentType === 'material' &&
    parents.has(entry.parentId) && entry.productCode === 'LGS233' &&
    (entry.childMaterialId || entry.materialId) === rawId);
  assert.equal(entries.length, 8);
  for (const entry of entries) {
    assert.equal(entry.qty, '0.015625');
    assert.match(entry.remark, /64/);
    assert.match(entry.remark, /70mm/);
  }
});
