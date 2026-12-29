import type { Stage2ReportData } from './stage2-audit.js';
import {
  escapeHtml,
  renderArtifactCheckRows,
  renderCrossRegistryRows,
  renderLineAuditRows,
  renderSelfTestRows,
  renderSyncedAppRows,
  statusPill,
} from './stage2-html-tables.js';

const REPORT_CSS = `
  :root { --bg:#F5F6F8; --card:#FFFFFF; --border:#E5E7EB; --ink:#18181B; --muted:#52525B; --accent:#2F5D8A; }
  * { box-sizing:border-box; }
  body { margin:0; font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif; background:var(--bg); color:var(--ink); line-height:1.6; }
  .wrap { max-width:1160px; margin:0 auto; padding:32px 20px 64px; }
  header { display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:12px; margin-bottom:24px; }
  h1 { margin:0; font-size:24px; font-weight:700; letter-spacing:-0.01em; }
  h2 { margin:0 0 14px; font-size:16px; font-weight:600; }
  .sub { font-size:12.5px; color:var(--muted); }
  .grid { display:grid; grid-template-columns:repeat(auto-fit,minmax(230px,1fr)); gap:16px; margin-bottom:24px; }
  .card { background:var(--card); border:1px solid var(--border); border-radius:16px; padding:20px; margin-bottom:20px; }
  .kpi { font-size:28px; font-weight:700; font-variant-numeric:tabular-nums; color:var(--accent); margin:6px 0 4px; }
  .pill { display:inline-flex; align-items:center; gap:7px; font-size:12.5px; color:var(--ink); background:#F9FAFB; border:1px solid var(--border); border-radius:999px; padding:3px 10px; white-space:nowrap; }
  .dot { width:8px; height:8px; border-radius:999px; display:inline-block; flex:none; }
  .table-wrap { width:100%; overflow-x:auto; -webkit-overflow-scrolling:touch; }
  table { width:100%; border-collapse:collapse; font-size:13.5px; }
  th, td { text-align:left; padding:10px 12px; border-bottom:1px solid var(--border); vertical-align:middle; }
  th { font-size:12px; text-transform:uppercase; letter-spacing:0.03em; color:var(--muted); background:#FAFAFA; white-space:nowrap; }
  .num, .mono { font-family:ui-monospace,SFMono-Regular,Menlo,monospace; font-variant-numeric:tabular-nums; }
  .num { text-align:right; }
  .app-cell { display:flex; align-items:center; gap:10px; min-width:210px; }
  .app-icon { width:36px; height:36px; border-radius:10px; border:1px solid var(--border); background:#F9FAFB; object-fit:cover; flex:none; }
  .alert { background:#FEF2F2; border:1px solid #FECACA; color:#991B1B; border-radius:12px; padding:14px 16px; margin-bottom:20px; font-size:14px; }
  footer { margin-top:24px; font-size:12px; color:var(--muted); text-align:center; }
`;

function renderKpiCards(data: Stage2ReportData): string {
  const selfPassed = data.selfTests.filter((t) => t.passed).length;
  const maxLines = Math.max(0, ...data.lineAudit.map((f) => f.effectiveLines));
  const gzipKb = (data.latestVersionsGzipBytes / 1024).toFixed(2);
  return `<section class="grid">
    <div class="card">
      <div class="sub">真实线上同步软件</div>
      <div class="kpi">${data.syncedAppsCount}/${data.expectedAppsCount}</div>
      <div class="sub">全量 96×96 本地 WebP 图标 · 0 外链</div>
    </div>
    <div class="card">
      <div class="sub">三档供应链信任分布</div>
      <div class="kpi">A:${data.tierCounts.A} · B:${data.tierCounts.B} · C:${data.tierCounts.C}</div>
      <div class="sub">异常冻结：${data.tierCounts.frozen} 款</div>
    </div>
    <div class="card">
      <div class="sub">跨源 SHA-256 哈希互证</div>
      <div class="kpi">${data.crossStats.verified} 命中</div>
      <div class="sub">滞后 ${data.crossStats.pending} · 中性 ${data.crossStats.unavailable} · 冲突 ${data.crossStats.mismatch}</div>
    </div>
    <div class="card">
      <div class="sub">更新雷达与防巨石指标</div>
      <div class="kpi">${gzipKb} KB</div>
      <div class="sub">latest-versions gzip (&lt;5 KB) · 哨兵 ${selfPassed}/${data.selfTests.length} · 峰值 ${maxLines} 行</div>
    </div>
  </section>`;
}

function renderReportSections(data: Stage2ReportData): string {
  return `<section class="card">
    <h2>1. 静态 API / 图标 / 锁文件完整性核查</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>产物路径</th><th>核查明细</th><th>状态</th></tr></thead>
      <tbody>${renderArtifactCheckRows(data.artifactChecks)}</tbody>
    </table></div>
  </section>
  <section class="card">
    <h2>2. 异常冻结哨兵与跨源哈希防误报自检（${data.selfTests.length} 项）</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>模块</th><th>测试场景</th><th>预期结果</th><th>实际结果</th><th>状态</th></tr></thead>
      <tbody>${renderSelfTestRows(data.selfTests)}</tbody>
    </table></div>
  </section>
  <section class="card">
    <h2>3. 跨源 SHA-256 哈希互证详情（Homebrew Cask &amp; Scoop · ${data.crossRows.length} 条记录）</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>软件</th><th>GitHub Tag</th><th>注册源</th><th>上游版本</th><th>SHA-256</th><th>核验状态</th></tr></thead>
      <tbody>${renderCrossRegistryRows(data.crossRows)}</tbody>
    </table></div>
  </section>
  <section class="card">
    <h2>4. ${data.syncedAppsCount} 款软件全量真实同步明细（本地 96×96 WebP 图标）</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>软件</th><th>最新版本</th><th>开源协议</th><th>平台 / 资产</th><th>信任等级</th><th>仓库主键钉扎</th><th>本地图标</th></tr></thead>
      <tbody>${renderSyncedAppRows(data.appRows)}</tbody>
    </table></div>
  </section>
  <section class="card">
    <h2>5. 源文件防巨石有效行数核查（DESIGN.md §9.1）</h2>
    <div class="table-wrap"><table>
      <thead><tr><th>文件路径</th><th class="num">有效行数</th><th class="num">软限 / 硬限</th><th>状态</th></tr></thead>
      <tbody>${renderLineAuditRows(data.lineAudit)}</tbody>
    </table></div>
  </section>`;
}

export function renderStage2HtmlReport(data: Stage2ReportData): string {
  const errorBlock =
    data.errors.length > 0
      ? `<div class="alert"><strong>发现 ${data.errors.length} 项核查错误：</strong><ul>${data.errors
          .map((e) => `<li>${escapeHtml(e)}</li>`)
          .join('')}</ul></div>`
      : '';

  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<title>RelDock — Stage 2 数据管道与信任引擎核查报告</title>
<style>${REPORT_CSS}</style>
</head>
<body>
<div class="wrap">
  <header>
    <div>
      <h1>RelDock · Stage 2 数据管道与信任引擎实测报告</h1>
      <div class="sub">生成时间：${escapeHtml(data.generatedAt)} · 全部图标为内联本地 96×96 WebP · 零外部请求</div>
    </div>
    ${statusPill(data.overallPassed ? 'ok' : 'error', data.overallPassed ? '全部门禁通过' : '存在阻塞项')}
  </header>
  ${renderKpiCards(data)}
  ${errorBlock}
  ${renderReportSections(data)}
  <footer>RelDock Stage 2 Verification · Zero External Requests · Strict USD 0/mo</footer>
</div>
</body>
</html>`;
}
