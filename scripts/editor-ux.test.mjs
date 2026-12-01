import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const [app, styles, html] = await Promise.all([
  fs.readFile(new URL("../app.js", import.meta.url), "utf8"),
  fs.readFile(new URL("../styles.css", import.meta.url), "utf8"),
  fs.readFile(new URL("../index.html", import.meta.url), "utf8"),
]);

test("新增标点 stays on the persistent toolbar, not inside the workbench", () => {
  const groupsStart = app.indexOf("function setupEditorWorkbench() {");
  const groupsEnd = app.indexOf("function syncEditorWorkbench()", groupsStart);
  const workbenchSetup = app.slice(groupsStart, groupsEnd);

  assert.match(app, /toolbar\.appendChild\(addButton\)/);
  assert.doesNotMatch(workbenchSetup, /#editor-add/);
});

test("map-layer icons use the same configurable Lucide stroke as other editor icons", () => {
  const mapLayerButtons = html.match(/<button id="(?:map-layers|blur-adjust)-toggle"[\s\S]*?<\/button>/g) || [];

  assert.equal(mapLayerButtons.length, 2);
  for (const button of mapLayerButtons) {
    assert.match(button, /fill="none"/);
    assert.match(button, /stroke="currentColor"/);
    assert.match(button, /stroke-width="var\(--icon-stroke, 1\.7\)"/);
    assert.match(button, /stroke-linecap="round"/);
    assert.match(button, /stroke-linejoin="round"/);
  }
});

test("marker preview is a separate compact window from marker settings", () => {
  assert.match(app, /class="marker-preview-window"/);
  assert.match(app, /class="texts-editor marker-editor"/);
  assert.match(styles, /\.marker-preview-window\s*\{/);
});

test("marker preview uses status rows and category/group/auto columns with centered row labels", () => {
  const rendererStart = app.indexOf("function renderMarkerPreviewItems() {");
  const rendererEnd = app.indexOf("function updateMarkerPreview()", rendererStart);
  const renderer = app.slice(rendererStart, rendererEnd);

  assert.match(renderer, /<table class="marker-preview-table\$\{isDark \? " is-dark-bg" : ""\}">/);
  assert.match(renderer, /data-marker-preview-bg-toggle/);
  assert.match(renderer, /MARKER_CATEGORIES\.map\(\(cat\) => `<th scope="col"/);
  assert.match(renderer, /data-marker-preview-type="group"/);
  assert.match(renderer, /data-marker-preview-type="auto"/);
  assert.match(renderer, /rows\.map\(\(row\) => `<tr>[\s\S]*?<th scope="row">/);
  assert.match(styles, /\.marker-preview-table tbody th\[scope="row"\][^{]*\{[^}]*text-align:\s*center/s);
  assert.match(styles, /\.marker-preview-table\s*\{/);
  assert.match(styles, /\.marker-preview-table-wrap\s*\{[^}]*overflow: auto/s);
});

test("marker preview uses compact sidebar layout with wrapping row labels", () => {
  assert.match(styles, /\.marker-editor-overlay\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*row/s);
  assert.match(styles, /\.marker-preview-window\s*\{[^}]*width:\s*min\(320px,\s*30vw\)/s);
  assert.match(styles, /\.marker-preview-table\s*\{[^}]*min-width:\s*240px/s);
  assert.match(styles, /\.marker-preview-table tbody th\[scope="row"\][^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
});

test("collection and auto-cluster styles are grouped with marker types in the 普通 tab", () => {
  const bodyStart = app.indexOf("function renderMarkerEditorBody() {");
  const bodyEnd = app.indexOf("function markerGroupStyleEditor(", bodyStart);
  const body = app.slice(bodyStart, bodyEnd);
  assert.match(body, /data-marker-tab="type"[^>]*>普通<\/button>/);
  assert.match(body, /MARKER_CATEGORIES\.map[\s\S]*?markerGroupStyleEditor\(draft,\s*"markerGroupStyle"/);
  assert.match(body, /markerGroupStyleEditor\(draft,\s*"autoClusterStyle"/);
  assert.match(app, /function markerGroupStyleEditor\(draft/);
});

test("status adjustment controls remain in the 聚焦 tab without per-category line and region colors", () => {
  const bodyStart = app.indexOf("function renderMarkerEditorBody() {");
  const bodyEnd = app.indexOf("function markerGroupStyleEditor(", bodyStart);
  const body = app.slice(bodyStart, bodyEnd);
  const stateEditorStart = app.indexOf("function markerStateEditor(stateKey, draft) {");
  const stateEditorEnd = app.indexOf("function markerStateRange(", stateEditorStart);
  const stateEditor = app.slice(stateEditorStart, stateEditorEnd);
  assert.match(body, /data-marker-tab="state"[^>]*>聚焦<\/button>/);
  assert.match(body, /MARKER_STATE_KEYS\.map\(\(stateKey\) =>[\s\S]*?markerStateEditor\(stateKey, draft\)/);
  assert.match(stateEditor, /整体缩放/);
  assert.match(stateEditor, /聚焦线宽/);
  assert.match(stateEditor, /中心点/);
  assert.doesNotMatch(stateEditor, /markerStateCategoryRow/);
});

test("marker color controls use clear part names without SVG tag summaries", () => {
  for (const label of ["外部线段", "主体颜色"]) {
    assert.ok(app.includes(label), `missing marker color label: ${label}`);
  }
  const categoryEditorStart = app.indexOf("function markerCategoryEditor(cat, draft) {");
  const categoryEditorEnd = app.indexOf("function markerColorControl(", categoryEditorStart);
  const categoryEditor = app.slice(categoryEditorStart, categoryEditorEnd);
  assert.doesNotMatch(categoryEditor, /markerPartsList\(parts\)/);
  assert.match(styles, /\.marker-color-grid\s*\{[^}]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(styles, /\.marker-color-row\s*\{[^}]*grid-template-columns:\s*minmax\(44px,\s*0\.9fr\)\s+26px\s+minmax\(58px,\s*1\.1fr\)/s);
});

test("copy editor groups editable copy under page-level tabs and sections", () => {
  assert.match(app, /data-texts-filter="stats">Archive<\/button>/);
  assert.match(app, /data-texts-filter="type">Type<\/button>/);
  assert.match(app, /data-texts-filter="about">About<\/button>/);
  for (const page of ["stats", "type", "about"]) {
    assert.match(app, new RegExp(`<section class="texts-page-group" data-texts-page="${page}"`));
  }
});
