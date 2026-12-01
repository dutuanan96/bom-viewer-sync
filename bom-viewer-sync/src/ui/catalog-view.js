import { createPdmNavigation } from '../domain/bom.js';
import { normalizeText, queryMatches, stripProductColorName } from '../domain/materials.js';
import { assetDisplayUrl } from '../infrastructure/assets.js';
import { resolveProductAssets, resolveProductImage } from '../domain/product-assets.js';
import { escapeHTML } from './shared-view.js';
import { findOrphanBomEntries } from '../features/orphan-cleanup/orphan-bom-proposal-builder.js';

const HISTORY_KIND_LABELS = {
  material: 'diffKindMaterial',
  material_added: 'diffKindMaterialAdded',
  material_deleted: 'diffKindMaterialDeleted',
  bom_added: 'diffKindBomAdded',
  bom_deleted: 'diffKindBomDeleted',
  bom_qty_changed: 'diffKindBomQty',
  bom_material_changed: 'diffKindBomMaterial',
  bom_comp_code_changed: 'diffKindBomComponentCode',
  bom_remark_changed: 'diffKindBomRemark',
  product: 'diffKindProduct',
  product_added: 'diffKindProductAdded',
  revision: 'diffKindRevision',
};

const HISTORY_FIELD_LABELS = {
  code: 'materialCode',
  name: 'materialName',
  spec: 'specification',
  material: 'materialComposition',
  color: 'materialColor',
  attr: 'materialAttribute',
  unit: 'unit',
  drawings: 'ai.proposal.field.drawings',
  models3d: 'ai.proposal.field.models3d',
  revision: 'revision',
  currentRevision: 'currentRevision',
  effectiveRevision: 'effectiveRevision',
  workflowState: 'revisionWorkflowState',
  sku: 'materialCode',
  name_zh: 'materialName',
  name_vi: 'materialName',
  size: 'size',
};

function historyFieldLabel(app, field) {
  if (!field) return '-';
  const parts = String(field).split('.');
  const fieldName = parts.pop();
  const labelKey = HISTORY_FIELD_LABELS[fieldName];
  if (!labelKey) return field;
  const label = app.label(labelKey);
  return parts.length ? `${parts.join('.')} · ${label}` : label;
}

function renderProductList() {
  const list = this.query('#productList');
  const navigation = createPdmNavigation(this.state.payload, {
    bom: this.label('productBom'),
    materials: this.label('materialDatabase'),
    structure: this.label('structureView'),
  });
  list.innerHTML = `<div class="module-nav">${navigation.map((item) => this.moduleButtonHtml(item)).join('')}</div>`;
}

function moduleButtonHtml(item) {
  const active = this.state.adminView === item.id ? 'active' : '';
  return `<button class="module-item ${active}" type="button" data-module-view="${escapeHTML(item.id)}">
    <span>${escapeHTML(item.label)}</span><strong>${escapeHTML(item.count)}</strong>
  </button>`;
}

function filteredProductItems() {
  const query = normalizeText(this.state.sidebarQuery);
  return Object.keys(this.state.bom).sort()
    .map((sku) => {
      const product = this.state.bom[sku];
      return { id: sku, code: sku, label: this.productName(product) };
    })
    .filter((item) => !query || queryMatches([item.code, item.label], query))
    .slice(0, 12);
}

function productSelectHtml() {
  const options = Object.keys(this.state.bom).sort().map((sku) => {
    const selected = sku === this.state.currentSku ? 'selected' : '';
    return `<option value="${escapeHTML(sku)}" ${selected}>${escapeHTML(sku)} - ${escapeHTML(this.productName(this.state.bom[sku]))}</option>`;
  }).join('');
  return `<select class="product-select" data-product-select>${options}</select>`;
}

function productButtonHtml(item) {
  const active = this.state.adminView === 'bom' && item.id === this.state.currentSku ? 'active' : '';
  return `<button class="product-item sidebar-node ${active}" type="button" data-sku="${escapeHTML(item.id)}">
    <span class="sku">${escapeHTML(item.code)}</span>
    <span class="product-name-small">${escapeHTML(item.label)}</span>
  </button>`;
}

function productName(product) {
  const firstColor = product && product.color_info ? product.color_info[product.colors[0]] : null;
  if (!firstColor) return product ? product.code : '';
  return this.state.lang === 'vi'
    ? (firstColor.name_vi || firstColor.name_zh || firstColor.name || product.code)
    : (firstColor.name_zh || firstColor.name || firstColor.name_vi || product.code);
}

function renderProductCatalog() {
  const content = this.query('.content');
  this.query('#contentHeader').innerHTML = `<div class="catalog-header">
    <div>
      <h1>${escapeHTML(this.label('productCatalogTitle'))}</h1>
    </div>
    <div class="catalog-count"><strong>${Object.keys(this.state.bom).length}</strong> ${escapeHTML(this.label('products'))}</div>
  </div>`;
  const existing = content.querySelectorAll('.table-container');
  if (existing) existing.forEach(el => el.remove());
  const rows = this.productCatalogRows();
  const isEcnActive = Boolean(this.state?.ecnProposalActive);
  const isOrphanActive = Boolean(this.state?.orphanProposalActive);
  const orphanEntries = this.isAdmin() ? findOrphanBomEntries(this.state.payload) : [];
  const orphanCleanupBtn = (this.isAdmin() && orphanEntries.length > 0)
    ? `<button class="btn btn-outline ${isOrphanActive ? 'disabled' : ''}" type="button" data-action="load-orphan-cleanup-proposal" id="btn-cleanup-orphan-bom" ${isOrphanActive ? 'disabled' : ''}><span class="material-symbols-outlined">mop</span> ${escapeHTML(this.label('loadOrphanCleanupProposal'))} (${orphanEntries.length})</button>`
    : '';
  const addProductBtn = this.isAdmin()
    ? `<div class="table-actions">` +
      orphanCleanupBtn +
      `<button class="btn btn-outline ${isEcnActive ? 'disabled' : ''}" type="button" data-action="load-ecn-proposal" id="btn-load-ecn-proposal" ${isEcnActive ? 'disabled' : ''}><span class="material-symbols-outlined">engineering</span> ${escapeHTML(this.label('loadEcnProposal'))}</button>` +
      `<button class="btn btn-primary" type="button" data-action="add-product"><span class="material-symbols-outlined">add</span> ${escapeHTML(this.label('addProduct'))}</button>` +
      `</div>`
    : '';
  content.insertAdjacentHTML('beforeend', `<div class="table-container product-catalog-view">
    <div class="table-toolbar">
      <div class="table-title"><span class="material-symbols-outlined">inventory_2</span><strong>${escapeHTML(this.label('productCatalogTitle'))}</strong><span class="count">${rows.length} ${escapeHTML(this.label('products'))}</span></div>
      ${addProductBtn}
    </div>
    <table><thead><tr>
      <th>${escapeHTML(this.label('spu'))}</th>
      <th>${escapeHTML(this.label('description'))}</th>
      <th>${escapeHTML(this.label('size'))}</th>
      <th>${escapeHTML(this.label('version'))}</th>
      <th>${escapeHTML(this.label('colorDots'))}</th>
      <th>${escapeHTML(this.label('status'))}</th>
      <th>${escapeHTML(this.label('openBom'))}</th>
    </tr></thead><tbody>${rows.map((row) => this.productCatalogRowHtml(row)).join('')}</tbody></table>
  </div>`);
}

function productCatalogRows() {
  const query = normalizeText(this.state.searchQuery);
  return Object.keys(this.state.bom).sort()
    .map((sku) => {
      const product = this.state.bom[sku];
      const firstColor = product?.color_info?.[product.colors?.[0]] || {};
      const revisionOptions = this.productRevisionOptions(sku);
      const latestRevision = revisionOptions[0] || {};
      const revisionInfo = revisionOptions.find((item) => item.effective) || latestRevision;
      return {
        sku,
        product,
        name: stripProductColorName(this.productName(product), product, this.state.lang),
        size: firstColor.size || '-',
        colors: product.colors || [],
        revision: revisionInfo.revision,
        effectiveRevision: revisionInfo.revision,
        effective: Boolean(revisionInfo.effective),
        workflowState: revisionInfo.workflowState || 'released',
        disabled: this.productDisabled(product)
      };
    })
    .filter((row) => !query || queryMatches([row.sku, row.name, row.size, row.colors.join(' ')], query));
}

function productCatalogRowHtml(row) {
  const isDraft = row.workflowState === 'draft';
  const lifecycleKey = isDraft ? 'draftStatus' : 'releasedStatus';
  const lifecycleClass = isDraft ? 'draft' : 'released';
  const effectivityKey = row.effective ? 'effectiveStatus' : 'nonCurrentStatus';
  const effectivityClass = row.effective ? 'effective' : 'non-current';
  const statusHtml = row.disabled
    ? `<span class="status-pill disabled">${escapeHTML(this.label('disabledStatus'))}</span>`
    : `<span class="status-pill ${lifecycleClass}">${escapeHTML(this.label(lifecycleKey))}</span>
      <span class="status-pill ${effectivityClass}">${escapeHTML(this.label(effectivityKey))}</span>`;
  return `<tr class="product-catalog-row">
    <td><span class="spu-code">${escapeHTML(row.sku)}</span></td>
    <td><span class="product-name-link" data-open-bom-product="${escapeHTML(row.sku)}">${escapeHTML(row.name)}</span></td>
    <td>${escapeHTML(row.size)}</td>
    <td><div class="catalog-revision-stack"><span class="version-badge">${escapeHTML(row.revision || this.getSpuVersion(row.sku))}</span><small>${escapeHTML(this.label('effectiveRevision'))}: ${escapeHTML(row.effectiveRevision)}</small></div></td>
    <td><div class="color-dot-list">${row.colors.map((color) => this.productColorDotHtml(row.product, color)).join('')}</div></td>
    <td><div class="catalog-status-stack">${statusHtml}</div></td>
    <td><button class="drawing-btn primary" type="button" data-open-bom-product="${escapeHTML(row.sku)}"><span class="material-symbols-outlined" style="font-size: 16px; vertical-align: middle;">visibility</span> <span style="margin-left: 4px;">${escapeHTML(this.label('viewBom'))}</span></button></td>
  </tr>`;
}

function productDisabled(product) {
  const status = normalizeText(product?.status || product?.workflowState || product?.state || '');
  return Boolean(product?.disabled || status.includes('disable') || status.includes('obsolete') || status.includes('禁') || status.includes('停'));
}

function getSpuVersion(spuCode) {
  return this.productRevisionOptions(spuCode)[0]?.revision || 'V1';
}

function revisionSelectorHtml() {
  const selectedRevision = this.selectedProductRevision();
  const options = this.productRevisionOptions().map((item) => {
    const lifecycleKey = item.workflowState === 'draft' ? 'draftStatus' : 'releasedStatus';
    const effectivityKey = item.effective ? 'effectiveStatus' : 'nonCurrentStatus';
    const optionLabel = [item.revision, this.label(lifecycleKey), this.label(effectivityKey)].join(' · ');
    return `<option value="${escapeHTML(item.revision)}"${item.revision === selectedRevision ? ' selected' : ''}>${escapeHTML(optionLabel)}</option>`;
  })
    .join('');
  return `<select class="db-filter-select product-revision-select" data-product-revision aria-label="${escapeHTML(this.label('revision'))}">${options}</select>`;
}

function productColorDotHtml(product, color) {
  const colorData = product?.color_info?.[color] || {};
  const label = this.colorLabel(colorData) || color;
  return `<span class="color-dot ${this.colorDotClass(label)}" title="${escapeHTML(label)}"></span>`;
}

function colorDotClass(label) {
  const text = String(label || '');
  if (/山纹黑|vân gỗ/i.test(text)) return 'shanwenhei';
  if (/黑|black/i.test(text)) return 'black';
  if (/白|white/i.test(text)) return 'white';
  if (/复古|古|brown|gỗ|go|cổ|co/i.test(text)) return 'brown';
  if (/纸|beige|natural/i.test(text)) return 'paper';
  return 'neutral';
}

function contentHeaderHtml(product, colorData) {
  const name = this.localizedProductName(colorData);
  const revisionInfo = this.selectedProductRevisionInfo();
  const bomVersionRecord = this.state.payload.bomVersions?.[this.state.currentSku];
  const bomVersion = bomVersionRecord?.engineeringCorrection ?? bomVersionRecord;
  const versionLabel = bomVersion?.kind === 'engineering-correction' ? 'bomCorrectionLabel' : 'packagingBomVersion';
  const title = this.canEditProductRevision() && this.state.editMode
    ? this.productInput(name, 'name', 'edit-title')
    : `<h1>${escapeHTML(name)}</h1>`;
  const sku = this.renderSku(colorData);
  return `<div class="bom-detail-header">
    <div>
      <div class="pdm-title-row">${title}<span class="color-badge">${escapeHTML(this.colorLabel(colorData))}</span>${this.revisionStatusBadgesHtml(revisionInfo)}</div>
      <div class="pdm-meta-line">
        <span>SKU: ${sku}</span><span class="dot"></span>
        <span class="revision-meta">${escapeHTML(this.label('revision'))}: ${this.revisionSelectorHtml()}</span><span class="dot"></span>
        <span>${escapeHTML(this.label('lastModified'))}: ${escapeHTML(this.formatDate(this.state.payload.updatedAt))}</span>
      </div>
      ${this.revisionTransitionHtml(revisionInfo)}
      ${bomVersion?.designRevision && bomVersion.designRevision === revisionInfo?.revision
        ? `<div class="revision-transition"><span><strong>${escapeHTML(this.label(versionLabel))}:</strong> ${escapeHTML(bomVersion.effectiveVersion)}</span></div>`
        : ''}
    </div>
    <div class="header-actions">${this.headerActionsHtml()}</div>
  </div>
  ${this.ecnReleasePrerequisitesHtml()}
  <div class="detail-card-grid">
    ${this.productSpecCardHtml(product, colorData)}
    ${this.assemblyPreviewHtml(colorData)}
    ${this.productImagePreviewHtml(colorData)}
  </div>
  <div class="color-tabs">${this.colorTabsHtml(product)}</div>
  ${this.productAssetsEditorHtml(colorData)}`;
}

function bomHistoryHtml(expanded = false) {
  const events = this.state.payload?.bomHistory?.[this.state.currentSku] || [];
  if (!events.length) return `<div class="bom-history-empty">${escapeHTML(this.label('bomHistoryEmpty'))}</div>`;
  const eventHtml = events.map((event) => {
    const changes = (event.changes || []).map((change) => {
      const before = change.before === 'draft' ? this.label('draftStatus') : change.before === 'released' ? this.label('releasedStatus') : change.before;
      const after = change.after === 'draft' ? this.label('draftStatus') : change.after === 'released' ? this.label('releasedStatus') : change.after;
      const kind = this.label(HISTORY_KIND_LABELS[change.kind] || change.kind);
      const field = historyFieldLabel(this, change.field);
      return `<tr><td>${escapeHTML(kind)}</td><td>${escapeHTML(change.code)}</td><td>${escapeHTML(field)}</td><td>${escapeHTML(before)}</td><td>${escapeHTML(after)}</td></tr>`;
    }).join('');
    const action = event.action === 'release' ? this.label('historyActionRelease') : this.label('historyActionSave');
    return `<details class="bom-history-event"><summary><strong>${escapeHTML(event.revision || '-')}</strong><span>${escapeHTML(action)}</span><span>${escapeHTML(this.formatDate(event.createdAt))}</span><span>${escapeHTML(event.actor)}</span></summary>
        ${event.reason ? `<p>${escapeHTML(this.label('changeReason'))}: ${escapeHTML(event.reason)}</p>` : ''}
        <table class="diff-table"><thead><tr><th>${escapeHTML(this.label('diffColType'))}</th><th>${escapeHTML(this.label('diffColCode'))}</th><th>${escapeHTML(this.label('diffColField'))}</th><th>${escapeHTML(this.label('diffColBefore'))}</th><th>${escapeHTML(this.label('diffColAfter'))}</th></tr></thead><tbody>${changes}</tbody></table>
      </details>`;
  }).join('');
  return `<details class="bom-history"${expanded ? ' open' : ''}><summary>${escapeHTML(this.label('bomHistory'))} (${events.length})</summary>${eventHtml}</details>`;
}

function showBomHistoryModal(actionElement) {
  this.query('#bomHistoryOverlay')?.remove();
  const title = `${this.state.currentSku || ''} ${this.label('bomHistory')}`.trim();
  document.body.insertAdjacentHTML('beforeend', `<div id="bomHistoryOverlay" class="pdm-modal-overlay diff-modal-overlay open">
    <div class="pdm-modal-content diff-modal" role="dialog" aria-modal="true" aria-labelledby="bomHistoryTitle">
      <div class="pdm-modal-header">
        <h2 id="bomHistoryTitle">${escapeHTML(title)}</h2>
        <button class="pdm-modal-close" type="button" data-close-bom-history aria-label="${escapeHTML(this.label('close'))}">&times;</button>
      </div>
      <div class="pdm-modal-body">${this.bomHistoryHtml(true)}</div>
    </div>
  </div>`);
  const overlay = this.query('#bomHistoryOverlay');
  const closeModal = () => {
    overlay.remove();
    actionElement?.focus?.();
  };
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay || event.target.closest?.('[data-close-bom-history]')) closeModal();
  });
  overlay.querySelector('[data-close-bom-history]')?.focus();
}

function revisionStatusBadgesHtml(revisionInfo) {
  const workflowState = revisionInfo?.workflowState === 'draft' ? 'draft' : 'released';
  const labelKey = workflowState === 'draft' ? 'draftStatus' : 'releasedStatus';
  const effectivityClass = revisionInfo?.effective ? 'effective' : 'non-current';
  const effectivityKey = revisionInfo?.effective ? 'effectiveStatus' : 'nonCurrentStatus';
  return `<span class="status-badge ${workflowState}">${escapeHTML(this.label(labelKey))}</span>
    <span class="status-badge ${effectivityClass}">${escapeHTML(this.label(effectivityKey))}</span>`;
}

function revisionTransitionHtml(revisionInfo) {
  if (!revisionInfo?.sourceRevision) return '';
  const items = [
    `<span><strong>${escapeHTML(this.label('revisionSource'))}:</strong> ${escapeHTML(revisionInfo.sourceRevision)} → ${escapeHTML(revisionInfo.revision)}</span>`,
  ];
  if (revisionInfo.changeReason) {
    items.push(`<span><strong>${escapeHTML(this.label('changeReason'))}:</strong> ${escapeHTML(revisionInfo.changeReason)}</span>`);
  }
  if (revisionInfo.createdAt) {
    items.push(`<span><strong>${escapeHTML(this.label('revisionCreatedAt'))}:</strong> ${escapeHTML(this.formatDate(revisionInfo.createdAt))}</span>`);
  }
  return `<div class="revision-transition-line">${items.join('<span class="dot"></span>')}</div>`;
}

function ecnReleasePrerequisitesHtml() {
  const revisionInfo = this.selectedProductRevisionInfo();
  const isGatedDraft = ['LGS433', 'LGS434'].includes(this.state.currentSku)
    && revisionInfo?.revision === (this.state.currentSku === 'LGS433' ? 'V5' : 'V6')
    && revisionInfo.current
    && revisionInfo.workflowState === 'draft'
    && revisionInfo.releasePrerequisites;
  if (!isGatedDraft) return '';

  const prerequisites = revisionInfo.releasePrerequisites;
  const items = [
    ['layerDrawingsVerified', 'ecnPrerequisiteLayerDrawings'],
    ['assemblyDrawingsVerified', 'ecnPrerequisiteAssemblyDrawings'],
    ['weldedFootGeometryVerified', 'ecnPrerequisiteWeldedFoot'],
  ];
  const complete = items.every(([key]) => prerequisites[key] === true);
  return `<section class="detail-card ecn-release-prerequisites" aria-labelledby="ecnReleasePrerequisitesTitle">
    <div class="ecn-release-prerequisites-header">
      <div>
        <h2 id="ecnReleasePrerequisitesTitle"><span class="material-symbols-outlined">fact_check</span>${escapeHTML(this.label('ecnReleasePrerequisitesTitle'))}</h2>
        <p>${escapeHTML(this.label('ecnReleasePrerequisitesHelp'))}</p>
      </div>
      <span class="status-badge ${complete ? 'effective' : 'draft'}">${escapeHTML(this.label(complete ? 'ecnPrerequisitesComplete' : 'ecnPrerequisitesIncomplete'))}</span>
    </div>
    <div class="ecn-release-prerequisite-list">${items.map(([key, labelKey]) => {
      const verified = prerequisites[key] === true;
      const action = this.isAdmin() && !verified
        ? `<button class="btn btn-outline" type="button" data-action="confirm-ecn-release-prerequisite" data-prerequisite-key="${escapeHTML(key)}">${escapeHTML(this.label('ecnPrerequisiteConfirm'))}</button>`
        : '';
      return `<div class="ecn-release-prerequisite-row"><span>${escapeHTML(this.label(labelKey))}</span><span class="ecn-release-prerequisite-state ${verified ? 'verified' : 'pending'}">${escapeHTML(this.label(verified ? 'ecnPrerequisiteVerified' : 'ecnPrerequisitePending'))}</span>${action}</div>`;
    }).join('')}</div>
  </section>`;
}

function headerActionsHtml() {
  if (!this.isAdmin()) return '';
  const revisionInfo = this.selectedProductRevisionInfo();
  const readOnlyKey = this.isHistoricalRevision() ? 'historicalRevisionReadOnly' : 'releasedRevisionReadOnly';
  const editButton = this.canEditProductRevision()
    ? `<button class="btn btn-outline ${this.state.editMode ? 'active' : ''}" type="button" data-action="toggle-edit"><span class="material-symbols-outlined">edit</span>${escapeHTML(this.state.editMode ? this.label('done') : this.label('edit'))}</button>`
    : `<span class="read-only-note">${escapeHTML(this.label(readOnlyKey))}</span>`;
  const assemblyButton = this.productModels3d().length
    ? `<button class="btn btn-outline" type="button" data-product-model3d-index="0"><span class="material-symbols-outlined">architecture</span>${escapeHTML(this.label('viewAssembly'))}</button>`
    : '';
  const releaseButton = revisionInfo?.current && revisionInfo.workflowState === 'draft'
    ? `<button class="btn btn-primary" type="button" data-action="release-product-revision"><span class="material-symbols-outlined">publish</span>${escapeHTML(this.label('releaseRevision'))}</button>`
    : '';
  return `${editButton}
    ${releaseButton}
    ${assemblyButton}
    <button class="btn btn-outline" type="button" data-action="copy"><span class="material-symbols-outlined">content_copy</span>${escapeHTML(this.label('copy'))}</button>
    <button class="btn btn-primary" type="button" data-action="exportExcel"><span class="material-symbols-outlined">download</span>${escapeHTML(this.label('export'))}</button>`;
}

function productSpecCardHtml(product, colorData) {
  const editing = this.canEditProductRevision() && this.state.editMode;
  const rows = [
    [this.label('size'), editing ? this.productInput(colorData.size || '', 'size', 'edit-small') : escapeHTML(colorData.size || '-')],
    [this.label('colors'), escapeHTML(Object.keys(product.color_info || {}).length)],
    [this.label('total'), escapeHTML(this.bomRows().length)],
    [this.label('manual'), this.manualButtons()]
  ];
  return `<section class="detail-card spec-card">
    <h2><span class="material-symbols-outlined">info</span>${escapeHTML(this.label('productSpecifications'))}</h2>
    <div class="spec-list">${rows.map(([label, value]) => `<div class="spec-row"><span>${escapeHTML(label)}</span><strong>${value}</strong></div>`).join('')}</div>
  </section>`;
}

function assemblyPreviewHtml(colorData) {
  const models = this.productModels3d();
  const preview = models[0]?.previewUrl || models[0]?.url || '';
  const viewer = preview
    ? `<model-viewer class="assembly-model" src="${escapeHTML(preview)}" camera-controls auto-rotate shadow-intensity="1" exposure="0.72" environment-image="neutral"></model-viewer>`
    : `<div class="assembly-placeholder"><span class="material-symbols-outlined">deployed_code</span><strong>${escapeHTML(colorData.sku || this.state.currentSku)}</strong><small>${escapeHTML(this.label('modelPreview'))}</small></div>`;
  const buttons = models.length ? this.productModel3dButtons(models) : '';
  return `<section class="detail-card preview-card model-preview-card">
    <div class="preview-dots"></div>
    <div class="preview-label">${escapeHTML(this.label('modelPreview'))}</div>
    ${viewer}
    <div class="preview-actions">${buttons}</div>
  </section>`;
}

function productImagePreviewHtml(colorData) {
  const image = this.productPreviewImage(colorData);
  const url = assetDisplayUrl(image, globalThis.location, this.config);
  const viewer = url
    ? `<img class="assembly-image" src="${escapeHTML(url)}" alt="${escapeHTML(image.name || this.localizedProductName(colorData))}" loading="lazy">`
    : `<div class="assembly-placeholder"><span class="material-symbols-outlined">image</span><strong>${escapeHTML(colorData.sku || this.state.currentSku)}</strong><small>${escapeHTML(this.label('productImage'))}</small></div>`;
  return `<section class="detail-card preview-card product-image-preview">
    <div class="preview-dots"></div>
    <div class="preview-label">${escapeHTML(this.label('productImage'))}</div>
    ${viewer}
  </section>`;
}

function productPreviewImage(colorData) {
  const colorKeys = [
    this.state.currentColor,
    colorData?.color_ver,
    colorData?.color_zh,
    colorData?.color_ver_vi,
    colorData?.color_vi,
    'default'
  ].filter(Boolean);
  const assets = resolveProductAssets(
    this.state.payload,
    this.state.currentSku,
    typeof this.selectedProductRevision === 'function' ? this.selectedProductRevision() : '',
  );
  return resolveProductImage(assets, colorKeys);
}

function productAssetsEditorHtml(colorData) {
  if (!this.isAdmin()) return '';
  const productCode = this.state.currentSku;
  const revision = this.selectedProductRevision();
  const assets = resolveProductAssets(this.state.payload, productCode, revision);
  const colorKey = this.state.currentColor || colorData?.color_ver || colorData?.color_zh || 'default';
  const colorLabel = this.colorLabel(colorData) || colorKey;
  const image = resolveProductImage(assets, [
    colorKey,
    colorData?.color_ver,
    colorData?.color_zh,
    colorData?.color_ver_vi,
    colorData?.color_vi,
    'default',
  ]);
  const manuals = assets.manuals.length ? assets.manuals : [{}];
  const models = assets.assemblyModels.length ? assets.assemblyModels : [{}];
  const editable = this.canEditProductRevision();
  const rowHtml = (typeKey, asset, index, rowColor = '') => {
    const pending = asset.pendingAssetId && this.state.pendingMaterialAssets?.[asset.pendingAssetId];
    const assetUrl = asset.url || asset.previewUrl || '';
    const statusKey = pending ? 'assetPendingUpload' : assetUrl ? 'assetUploadedStatus' : 'assetNotUploaded';
    const accept = typeKey === 'manual'
      ? '.pdf,application/pdf'
      : typeKey === 'assembly'
        ? '.glb,.gltf,model/gltf-binary,model/gltf+json'
        : '.jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp';
    const viewLabel = typeKey === 'manual' ? 'viewManual' : typeKey === 'assembly' ? 'viewAssembly' : 'view';
    const view = assetUrl
      ? `<button class="drawing-btn primary" type="button" data-action="open-product-asset" data-product-asset-type="${typeKey}" data-product-asset-index="${index}" data-product-asset-color="${escapeHTML(rowColor)}">${escapeHTML(this.label(viewLabel))}</button>`
      : '';
    const controls = editable
      ? `<button class="drawing-btn" type="button" data-action="upload-product-asset-file">${escapeHTML(this.label(assetUrl || asset.pendingAssetId ? 'replaceAsset' : 'uploadAsset'))}</button>
        <input class="product-asset-file-input" type="file" hidden accept="${accept}" data-product-asset-file-input data-product-asset-type="${typeKey}" data-product-asset-index="${index}" data-product-asset-color="${escapeHTML(rowColor)}">
        ${(assetUrl || asset.pendingAssetId) ? `<button class="drawing-btn danger" type="button" data-action="remove-product-asset" data-product-asset-type="${typeKey}" data-product-asset-index="${index}" data-product-asset-color="${escapeHTML(rowColor)}">${escapeHTML(this.label('removeProductAsset'))}</button>` : ''}`
      : '';
    const label = typeKey === 'image' ? colorLabel : (asset.name || this.label(typeKey === 'manual' ? 'manual' : 'assemblyModel'));
    const feedback = this.state.materialAssetFeedback;
    const feedbackHtml = feedback?.ownerType === 'product'
      && feedback.productCode === productCode
      && feedback.revision === revision
      && feedback.typeKey === typeKey
      && feedback.index === index
      && feedback.color === rowColor
      ? `<small class="asset-inline-feedback error">${escapeHTML(feedback.message)}</small>`
      : '';
    return `<div class="product-asset-entry">
      <div class="product-asset-summary"><strong>${escapeHTML(label)}</strong><span>${escapeHTML(this.label(statusKey))}</span>${pending ? `<small>${escapeHTML(pending.originalName || asset.name || '')}</small>` : asset.name ? `<small>${escapeHTML(asset.name)}</small>` : ''}${feedbackHtml}</div>
      <div class="product-asset-actions">${view}${controls}</div>
    </div>`;
  };
  return `<section class="detail-card product-assets-card" aria-labelledby="productAssetsTitle">
    <div class="product-assets-header"><div><h2 id="productAssetsTitle">${escapeHTML(this.label('productAssetsTitle'))}</h2>
      <p>${escapeHTML(this.label('spu'))}: ${escapeHTML(productCode)} · ${escapeHTML(this.label('revision'))}: ${escapeHTML(revision)}</p></div>
      ${editable ? '' : `<span class="read-only-note">${escapeHTML(this.label(this.isHistoricalRevision() ? 'historicalRevisionReadOnly' : 'releasedRevisionReadOnly'))}</span>`}</div>
    <div class="product-assets-group"><h3>${escapeHTML(this.label('manual'))}</h3>${manuals.map((asset, index) => rowHtml('manual', asset, index)).join('')}</div>
    <div class="product-assets-group"><h3>${escapeHTML(this.label('assemblyModel'))}</h3>${models.map((asset, index) => rowHtml('assembly', asset, index)).join('')}</div>
    <div class="product-assets-group"><h3>${escapeHTML(this.label('productImage'))} · ${escapeHTML(colorLabel)}</h3>${rowHtml('image', image || {}, 0, colorKey)}</div>
  </section>`;
}

function renderSku(colorData) {
  return this.canEditProductRevision() && this.state.editMode
    ? this.productInput(colorData.sku || '', 'sku', 'edit-subtitle')
    : escapeHTML(colorData.sku || '');
}

function metaHtml(product, colorData) {
  const editing = this.canEditProductRevision() && this.state.editMode;
  const items = [
    this.metaItem('size', editing ? this.productInput(colorData.size || '', 'size', 'edit-small') : escapeHTML(colorData.size || '')),
    this.metaItem('colors', Object.keys(product.color_info || {}).length),
    this.metaItem('total', this.bomRows().length),
    this.metaItem('manual', this.manualButtons())
  ];
  const productModels = this.productModels3d();
  if (productModels.length) items.push(this.metaItem('model3d', this.productModel3dButtons(productModels)));
  return items.join('');
}

function metaItem(labelKey, value) {
  return `<div class="meta-item"><span class="label">${escapeHTML(this.label(labelKey))}</span><span class="value">${value}</span></div>`;
}

function colorTabsHtml(product) {
  return (product.colors || []).map((color) => {
    const active = color === this.state.currentColor ? 'active' : '';
    const label = this.colorLabel(product.color_info[color]);
    return `<button class="color-tab ${active}" type="button" data-color="${escapeHTML(color)}">${escapeHTML(label)}</button>`;
  }).join('');
}

function localizedProductName(colorData) {
  return this.state.lang === 'vi'
    ? (colorData.name_vi || colorData.name_zh || colorData.name || '')
    : (colorData.name_zh || colorData.name || colorData.name_vi || '');
}

function colorLabel(colorData) {
  return this.state.lang === 'vi'
    ? (colorData.color_ver_vi || colorData.color_vi || colorData.color_ver || colorData.color_zh || '')
    : (colorData.color_ver || colorData.color_zh || colorData.color_ver_vi || colorData.color_vi || '');
}

function productInput(value, field, className) {
  return `<input class="edit-input ${className || ''}" data-product-edit="${field}" value="${escapeHTML(value)}">`;
}

function manualButtons() {
  const manuals = resolveProductAssets(
    this.state.payload,
    this.state.currentSku,
    typeof this.selectedProductRevision === 'function' ? this.selectedProductRevision() : '',
  ).manuals;
  if (!manuals.length) return escapeHTML(this.label('noManual'));
  return manuals.map((manual, index) => {
    const suffix = manuals.length > 1 ? ` ${index + 1}` : '';
    return `<button class="drawing-btn primary" type="button" data-manual-index="${index}">${escapeHTML(this.label('viewManual') + suffix)}</button>`;
  }).join('');
}

function productModel3dButtons(models) {
  return models.map((model, index) => {
    const suffix = models.length > 1 ? ` ${index + 1}` : '';
    return `<button class="drawing-btn primary" type="button" data-product-model3d-index="${index}">${escapeHTML(this.label('viewDrawing') + suffix)}</button>`;
  }).join('');
}

export const catalogViewMethods = {
  renderProductList,
  moduleButtonHtml,
  filteredProductItems,
  productSelectHtml,
  productButtonHtml,
  productName,
  renderProductCatalog,
  productCatalogRows,
  productCatalogRowHtml,
  productDisabled,
  getSpuVersion,
  revisionSelectorHtml,
  revisionStatusBadgesHtml,
  revisionTransitionHtml,
  ecnReleasePrerequisitesHtml,
  productColorDotHtml,
  colorDotClass,
  contentHeaderHtml,
  bomHistoryHtml,
  showBomHistoryModal,
  headerActionsHtml,
  productSpecCardHtml,
  assemblyPreviewHtml,
  productImagePreviewHtml,
  productPreviewImage,
  productAssetsEditorHtml,
  renderSku,
  metaHtml,
  metaItem,
  colorTabsHtml,
  localizedProductName,
  colorLabel,
  productInput,
  manualButtons,
  productModel3dButtons,
};
