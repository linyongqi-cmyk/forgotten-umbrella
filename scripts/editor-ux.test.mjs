import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs/promises";

const editorCssDir = new URL("../styles/editor/", import.meta.url);
const editorCssFiles = (await fs.readdir(editorCssDir)).filter((f) => f.endsWith(".css")).sort();
const editorJsDir = new URL("../js/editor/", import.meta.url);
const editorJsFiles = (await fs.readdir(editorJsDir)).filter((f) => f.endsWith(".mjs")).sort();
const [editorMainJs, editorSubJsChunks, editorStyleChunks, html] = await Promise.all([
  fs.readFile(new URL("../editor.js", import.meta.url), "utf8"),
  Promise.all(editorJsFiles.map((f) => fs.readFile(new URL(f, editorJsDir), "utf8"))),
  Promise.all(editorCssFiles.map((f) => fs.readFile(new URL(f, editorCssDir), "utf8"))),
  fs.readFile(new URL("../index.html", import.meta.url), "utf8"),
]);
const editorJs = [editorMainJs, ...editorSubJsChunks].join("\n");
const editorStyles = editorStyleChunks.join("\n");

test("新增标点 stays on the persistent toolbar, not inside the workbench", () => {
  const groupsStart = editorJs.indexOf("function setupEditorWorkbench() {");
  const groupsEnd = editorJs.indexOf("function syncEditorWorkbench()", groupsStart);
  const workbenchSetup = editorJs.slice(groupsStart, groupsEnd);

  assert.match(editorJs, /toolbar\.appendChild\(addButton\)/);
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
  assert.match(editorJs, /class="marker-preview-window"/);
  assert.match(editorJs, /class="texts-editor marker-editor"/);
  assert.match(editorStyles, /\.marker-preview-window\s*\{/);
});

test("marker preview uses status rows and category/group/auto columns with centered row labels", () => {
  const rendererStart = editorJs.indexOf("function renderMarkerPreviewItems() {");
  const rendererEnd = editorJs.indexOf("function updateMarkerPreview()", rendererStart);
  const renderer = editorJs.slice(rendererStart, rendererEnd);

  assert.match(renderer, /<table class="marker-preview-table\$\{isDark \? " is-dark-bg" : ""\}">/);
  assert.match(renderer, /data-marker-preview-bg-toggle/);
  assert.match(renderer, /MARKER_CATEGORIES\.map\(\(cat\) => `<th scope="col"/);
  assert.match(renderer, /data-marker-preview-type="group"/);
  assert.match(renderer, /data-marker-preview-type="auto"/);
  assert.match(renderer, /rows\.map\(\(row\) => `<tr>[\s\S]*?<th scope="row">/);
  assert.match(editorStyles, /\.marker-preview-table tbody th\[scope="row"\][^{]*\{[^}]*text-align:\s*center/s);
  assert.match(editorStyles, /\.marker-preview-table\s*\{/);
  assert.match(editorStyles, /\.marker-preview-table-wrap\s*\{[^}]*overflow: auto/s);
});

test("marker preview uses compact sidebar layout with wrapping row labels", () => {
  assert.match(editorStyles, /\.marker-editor-overlay\s*\{[^}]*display:\s*flex[^}]*flex-direction:\s*row/s);
  assert.match(editorStyles, /\.marker-preview-window\s*\{[^}]*width:\s*min\(320px,\s*30vw\)/s);
  assert.match(editorStyles, /\.marker-preview-table\s*\{[^}]*min-width:\s*240px/s);
  assert.match(editorStyles, /\.marker-preview-table tbody th\[scope="row"\][^{]*\{[^}]*overflow-wrap:\s*anywhere/s);
});

test("collection and auto-cluster styles are grouped with marker types in the 普通 tab", () => {
  const bodyStart = editorJs.indexOf("function renderMarkerEditorBody() {");
  const bodyEnd = editorJs.indexOf("function markerGroupStyleEditor(", bodyStart);
  const body = editorJs.slice(bodyStart, bodyEnd);
  assert.match(body, /data-marker-tab="type"[^>]*>普通<\/button>/);
  assert.match(body, /MARKER_CATEGORIES\.map[\s\S]*?markerGroupStyleEditor\(draft,\s*"markerGroupStyle"/);
  assert.match(body, /markerGroupStyleEditor\(draft,\s*"autoClusterStyle"/);
  assert.match(editorJs, /function markerGroupStyleEditor\(draft/);
});

test("status adjustment controls remain in the 聚焦 tab without per-category line and region colors", () => {
  const bodyStart = editorJs.indexOf("function renderMarkerEditorBody() {");
  const bodyEnd = editorJs.indexOf("function markerGroupStyleEditor(", bodyStart);
  const body = editorJs.slice(bodyStart, bodyEnd);
  const stateEditorStart = editorJs.indexOf("function markerStateEditor(stateKey, draft) {");
  const stateEditorEnd = editorJs.indexOf("function markerStateRange(", stateEditorStart);
  const stateEditor = editorJs.slice(stateEditorStart, stateEditorEnd);
  assert.match(body, /data-marker-tab="state"[^>]*>聚焦<\/button>/);
  assert.match(body, /MARKER_STATE_KEYS\.map\(\(stateKey\) =>[\s\S]*?markerStateEditor\(stateKey, draft\)/);
  assert.match(stateEditor, /整体缩放/);
  assert.match(stateEditor, /聚焦线宽/);
  assert.match(stateEditor, /中心点/);
  assert.doesNotMatch(stateEditor, /markerStateCategoryRow/);
});

test("marker color controls use clear part names without SVG tag summaries", () => {
  for (const label of ["外部线段", "主体颜色"]) {
    assert.ok(editorJs.includes(label), `missing marker color label: ${label}`);
  }
  const categoryEditorStart = editorJs.indexOf("function markerCategoryEditor(cat, draft) {");
  const categoryEditorEnd = editorJs.indexOf("function markerColorControl(", categoryEditorStart);
  const categoryEditor = editorJs.slice(categoryEditorStart, categoryEditorEnd);
  assert.doesNotMatch(categoryEditor, /markerPartsList\(parts\)/);
  assert.match(editorStyles, /\.marker-color-grid\s*\{[^}]*repeat\(4,\s*minmax\(0,\s*1fr\)\)/s);
  assert.match(editorStyles, /\.marker-color-row\s*\{[^}]*grid-template-columns:\s*minmax\(44px,\s*0\.9fr\)\s+26px\s+minmax\(58px,\s*1\.1fr\)/s);
});

test("copy editor groups editable copy under page-level tabs and sections", () => {
  assert.match(editorJs, /data-texts-filter="stats">Archive<\/button>/);
  assert.match(editorJs, /data-texts-filter="type">Type<\/button>/);
  assert.match(editorJs, /data-texts-filter="about">About<\/button>/);
  for (const page of ["stats", "type", "about"]) {
    assert.match(editorJs, new RegExp(`<section class="texts-page-group" data-texts-page="${page}"`));
  }
});
