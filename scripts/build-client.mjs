/**
 * 把 lib/redteam/client.js 抽成可嵌入的工厂片段，
 * 写进 client.js 里的 DSH_PURGE_DRILL 标记之间。
 *
 * 用法：
 *   node scripts/build-client.mjs          重新生成并写盘
 *   node scripts/build-client.mjs --check  只渲染不写盘，与磁盘产物比对（CI / npm run check:build）
 *
 * 对外导出 buildClient({ write })，供 scripts/check-build.mjs 复用，
 * 保证「检查」和「构建」走同一条渲染路径。
 */
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

const BEGIN = "/* __DSH_PURGE_DRILL_BEGIN__ */";
const END = "/* __DSH_PURGE_DRILL_END__ */";
const THEME_BEGIN = "/* __DSH_PURGE_THEME_BEGIN__ */";
const THEME_END = "/* __DSH_PURGE_THEME_END__ */";

function embedJavaScript(source, markerBegin, markerEnd, script, factoryMarker) {
	const fragment = markerBegin + "\n" + script.trim() + "\n" + markerEnd;
	const previousStart = source.indexOf(markerBegin);
	if (previousStart >= 0) {
		const previousEnd = source.indexOf(markerEnd, previousStart + markerBegin.length);
		if (previousEnd < 0) throw new Error("theme markers out of order");
		return source.slice(0, previousStart) + fragment + source.slice(previousEnd + markerEnd.length);
	}
	const factoryStart = source.indexOf(factoryMarker);
	if (factoryStart < 0) throw new Error("factory marker missing for shared theme");
	const insertAt = source.indexOf("\n", factoryStart) + 1;
	if (insertAt <= 0) throw new Error("factory line missing for shared theme");
	return source.slice(0, insertAt) + fragment + "\n" + source.slice(insertAt);
}

// Keep authored styles separate while shipping the same dependency-free bundle.
const escapeTemplateCss = (css) => css.replaceAll("\\", "\\\\").replaceAll("`", "\\`").replaceAll("${", "\\${");

function embedStyles(source, declaration, marker, css) {
	const cssStart = source.indexOf(declaration);
	if (cssStart < 0) throw new Error("style declaration missing: " + declaration);
	const cssEnd = source.indexOf("\n`", cssStart + declaration.length);
	if (cssEnd < 0) throw new Error("style terminator missing: " + declaration);
	const begin = `/* __${marker}_BEGIN__ */`;
	const end = `/* __${marker}_END__ */`;
	const fragment = begin + "\n" + escapeTemplateCss(css) + "\n" + end;
	const previousStart = source.indexOf(begin, cssStart);
	if (previousStart >= 0 && previousStart < cssEnd) {
		const previousEnd = source.indexOf(end, previousStart);
		if (previousEnd < 0 || previousEnd > cssEnd) throw new Error("style markers out of order");
		return source.slice(0, previousStart) + fragment + source.slice(previousEnd + end.length);
	}
	return source.slice(0, cssEnd) + "\n" + fragment + source.slice(cssEnd);
}

/**
 * 渲染 drill 源码片段与 client.js 全文。
 * @param {{ write?: boolean }} [options] write=false 时不落盘，只返回结果供比对
 * @returns {{ drill: { source: string, next: string }, client: { before: string, after: string }, fragmentBytes: number }}
 */
export function buildClient({ write = true } = {}) {
	const drillSrc = join(root, "lib", "redteam", "client.js");
	const clientPath = join(root, "client.js");

	let raw = readFileSync(drillSrc, "utf8").replace(/\r\n/g, "\n");
	const drillBefore = readFileSync(drillSrc, "utf8");
	const sharedThemeJs = readFileSync(join(root, "lib", "ui-theme.js"), "utf8")
		.replace(/\nexport\s*\{[^}]+\};?\s*$/m, "\n")
		.replace(/\r\n/g, "\n");
	const fullscreenJs = readFileSync(join(root, "lib", "ui-fullscreen.js"), "utf8")
		.replace(/\nexport\s*\{[^}]+\};?\s*$/m, "\n")
		.replace(/\bexport\s+(?=function|const|let|class)/g, "")
		.replace(/\r\n/g, "\n");
	raw = embedJavaScript(raw, THEME_BEGIN, THEME_END, sharedThemeJs, "factory: (require) => {");
	raw = embedJavaScript(raw, "/* __DSH_PURGE_FULLSCREEN_BEGIN__ */", "/* __DSH_PURGE_FULLSCREEN_END__ */", fullscreenJs, "factory: (require) => {");
	const styleSources = ["workspace-skin.css", "assets-view.css", "collaboration-view.css", "settings-view.css", "skills-view.css", "sessions-view.css", "unified-layout.css", "unified-components.css", "studio-skin.css", "overview-workbench.css", "responsive-dock.css"];
	const sharedTheme = readFileSync(join(root, "lib", "ui-theme.css"), "utf8");
	const glassSkin = readFileSync(join(root, "lib", "glass-skin.css"), "utf8");
	const detailSurfaces = readFileSync(join(root, "lib", "redteam", "detail-surfaces.css"), "utf8");
	const workbenchLayout = readFileSync(join(root, "lib", "redteam", "workbench-layout.css"), "utf8");
	const productStyles = sharedTheme + "\n\n" + styleSources.map((name) => readFileSync(join(root, "lib", "redteam", name), "utf8")).join("\n\n") + "\n\n" + glassSkin + "\n\n" + detailSurfaces + "\n\n" + workbenchLayout;
	raw = embedStyles(raw, "const CSS = `", "DSH_PRODUCT_SKIN", productStyles);
	const drillNext = raw;
	if (write && drillBefore !== drillNext) writeFileSync(drillSrc, drillNext);

	const startMark = "factory: (require) => {";
	const start = raw.indexOf(startMark);
	if (start < 0) throw new Error("cannot find ModuleLoader factory in drill client");
	const endMark = "\n    return module.exports\n  },\n})";
	const end = raw.lastIndexOf(endMark);
	if (end < 0) throw new Error("cannot find factory end in drill client");
	let body = raw.slice(start + startMark.length, end);

	// 去掉末尾 exports（return 已在 endMark 外）
	body = body
		.replace(/\n\s*exports\.apply\s*=\s*apply\s*\n/, "\n")
		.replace(/\n\s*exports\.inject\s*=\s*inject\s*\n/, "\n");

	// 替换 apply(ctx)：不再自己注册槽位，只导出 Panel / CSS / 状态
	const applyAt = body.lastIndexOf("function apply(ctx) {");
	if (applyAt < 0) throw new Error("apply(ctx) not found in drill client");
	// apply() 本体没有嵌套函数花括号冲突到 CSS（CSS 在前面），用括号深度即可
	let d = 0;
	let j = body.indexOf("{", applyAt);
	for (; j < body.length; j += 1) {
		const ch = body[j];
		if (ch === "{") d += 1;
		else if (ch === "}") {
			d -= 1;
			if (d === 0) {
				j += 1;
				break;
			}
		}
	}
	const applyParts = `function applyDrillParts() {
      return { CSS: CSS, Panel: Panel, setUI: setUI, useUI: useUI, isFullWindow: isFullWindow, setDockWidth: setDockWidth };
    }
`;
	body = body.slice(0, applyAt) + applyParts + body.slice(j);

	const fragment = `${BEGIN}
		// 内嵌演练台（源码在 lib/redteam，已并进本插件）
		const __dshPurgeDrill = (() => {
			var module = { exports: {} };
			var exports = module.exports;
${body}
			return applyDrillParts();
		})();
${END}`;

	const clientBefore = readFileSync(clientPath, "utf8");
	let client = clientBefore;
	client = embedStyles(client, "const PURGE_CSS = `", "DSH_PRODUCT_SHELL", sharedTheme + "\n\n" + readFileSync(join(root, "lib", "product-shell.css"), "utf8") + "\n\n" + glassSkin + "\n\n" + workbenchLayout);
	client = embedJavaScript(client, THEME_BEGIN, THEME_END, sharedThemeJs, "factory: (require) => {");
	client = embedJavaScript(client, "/* __DSH_PURGE_FULLSCREEN_BEGIN__ */", "/* __DSH_PURGE_FULLSCREEN_END__ */", fullscreenJs, "factory: (require) => {");
	if (!client.includes(BEGIN) || !client.includes(END)) {
		throw new Error("client.js missing drill markers; run patch-client-dock.mjs first");
	}
	const beginAt = client.indexOf(BEGIN);
	const endAt = client.indexOf(END);
	if (beginAt < 0 || endAt < 0 || endAt < beginAt) throw new Error("drill markers out of order");
	client = client.slice(0, beginAt) + fragment + client.slice(endAt + END.length);
	if (write) writeFileSync(clientPath, client);

	return {
		drill: { source: drillBefore, next: drillNext },
		client: { before: clientBefore, after: client },
		fragmentBytes: Buffer.byteLength(fragment),
	};
}

const isEntry = (() => {
	try {
		return process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url;
	} catch {
		return false;
	}
})();

if (isEntry) {
	const check = process.argv.includes("--check");
	const out = buildClient({ write: !check });
	if (check) {
		const sameClient = out.client.before === out.client.after;
		const sameDrill = out.drill.source === out.drill.next;
		console.log(`drill 源码 → 嵌入体: ${sameDrill ? "已是最新" : "需重建"}`);
		console.log(`client.js        : ${sameClient ? "已是最新" : "需重建"}`);
		if (!sameClient || !sameDrill) process.exit(1);
	} else {
		console.log("embedded drill client into client.js (" + out.fragmentBytes + " bytes fragment)");
	}
}
