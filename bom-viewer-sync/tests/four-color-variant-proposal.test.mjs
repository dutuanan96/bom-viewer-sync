import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildFourColorVariantProposalBatches,
  COLOR_VARIANTS,
} from '../src/features/ecn-proposal/four-color-variant-proposal-builder.js';

function loadCanonicalPayload() {
  const manifest = JSON.parse(fs.readFileSync('data/manifest.json', 'utf8'));
  const materials = JSON.parse(fs.readFileSync('data/materials.json', 'utf8'));
  const bom = Object.fromEntries(manifest.products.map((code) => [code,
    JSON.parse(fs.readFileSync(path.join('data/products', `${code}.json`), 'utf8')),
  ]));
  return { bom, materialDb: materials.materialDb, productRevisions: manifest.productRevisions };
}

test('approved four-color variants resolve to the current BOM and Material Master', () => {
  const payload = loadCanonicalPayload();
  for (const config of COLOR_VARIANTS) {
    const product = payload.bom[config.spu];
    const color = Object.keys(product.color_info).find((key) => product.color_info[key].sku === config.sku);
    assert.equal(color, config.color.zh, `${config.spu}/${config.sku} color`);
    const entries = payload.materialDb.bomEntries.filter((entry) => entry.parentType === 'product'
      && entry.productCode === config.spu && entry.color === color);
    assert.ok(entries.length > 0, `${config.spu}/${color} must have BOM entries`);
    for (const entry of entries) {
      assert.ok(payload.materialDb.materials[entry.materialId], `${config.spu}/${color}/${entry.id} material`);
    }
  }
});

test('completed four-color ECN does not rerun after its source material was replaced', () => {
  const payload = loadCanonicalPayload();
  assert.equal(Object.values(payload.materialDb.materials).some((material) => material.code === 'LG05254BH'), false);
  assert.deepEqual(buildFourColorVariantProposalBatches(payload, 40), []);
});

test('the previous LGS133 black SKU also counts as an existing variant', () => {
  const payload = loadCanonicalPayload();
  const black = Object.values(payload.bom.LGS133.color_info).find(info => info.sku === 'LGS133B101V1S');
  black.sku = 'LGS133B101S';
  assert.deepEqual(buildFourColorVariantProposalBatches(payload), []);
});

test('a pending LGS032 white variant uses the current brace without recreating LGS133', () => {
  const payload = loadCanonicalPayload();
  const config = COLOR_VARIANTS.find(item => item.spu === 'LGS032');
  delete payload.bom.LGS032.color_info[config.color.zh];
  const materials = payload.materialDb.materials;
  const whiteBrace = Object.values(materials).find(item => item.code === 'LG05252WH');
  delete materials[whiteBrace.id];
  const operations = buildFourColorVariantProposalBatches(payload).flatMap(batch => batch.operations);
  assert.deepEqual(operations.filter(op => op.operationType === 'create_product_variant')
    .map(op => op.payload.sku), ['LGS032W101S']);
  assert.deepEqual(operations.filter(op => op.operationType === 'create_material')
    .map(op => op.payload.material.code), ['LG05252WH']);
});
