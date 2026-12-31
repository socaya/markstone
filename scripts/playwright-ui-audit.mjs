import { chromium } from 'playwright-core';

const CHROMIUM_PATH =
  '/ms-playwright/chromium_headless_shell-1247/chrome-headless-shell-linux64/chrome-headless-shell';
const BASE_URL = process.env.AUDIT_URL || 'http://127.0.0.1:3000';

function rectsOverlap(a, b, tolerance = 1) {
  if (!a || !b) return false;
  if (a.width <= 0 || a.height <= 0 || b.width <= 0 || b.height <= 0) return false;
  return !(
    a.x + a.width <= b.x + tolerance ||
    b.x + b.width <= a.x + tolerance ||
    a.y + a.height <= b.y + tolerance ||
    b.y + b.height <= a.y + tolerance
  );
}

async function getBox(locator) {
  try {
    const count = await locator.count();
    if (count === 0) return null;
    const visible = await locator.first().isVisible();
    if (!visible) return null;
    return await locator.first().boundingBox();
  } catch {
    return null;
  }
}

async function auditViewport(browser, vp) {
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
  });
  const page = await context.newPage();

  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      if (!txt.includes('WebSocket') && !txt.includes('hmr')) {
        consoleErrors.push(txt);
      }
    }
  });
  page.on('pageerror', (err) => {
    pageErrors.push(String(err));
  });

  const report = {
    viewport: vp,
    publicPages: [],
    mapExplorer: {},
    dashboard: {},
    modules: [],
    consoleErrors,
    pageErrors,
  };

  // 1. Audit public SaaS pages
  const publicRoutes = [
    { name: 'Home', hash: '/' },
    { name: 'Features', hash: '/#/features' },
    { name: 'Pricing', hash: '/#/pricing' },
    { name: 'Contact', hash: '/#/contact' },
  ];

  for (const r of publicRoutes) {
    await page.goto(`${BASE_URL}${r.hash}`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(450);
    const metrics = await page.evaluate(() => {
      const html = document.documentElement;
      const body = document.body;
      return {
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() || null,
        overflowX: html.scrollWidth > window.innerWidth + 1,
        fontFamily: getComputedStyle(body).fontFamily,
        scrollbarWidth: getComputedStyle(html).scrollbarWidth,
      };
    });
    report.publicPages.push({ route: r.name, ...metrics });
  }

  // 2. Audit Map Explorer
  await page.goto(`${BASE_URL}/#/w/ws-meridian/map`, {
    waitUntil: 'domcontentloaded',
    timeout: 25000,
  });
  await page.waitForTimeout(900);

  const explorerChecks = {};

  // Unified top nav present (zero sidebar)
  explorerChecks.navigation = await page.evaluate(() => ({
    hasUnifiedTopNav: Boolean(document.querySelector('[data-testid="workspace-top-nav"]')),
    hasLegacySidebar: Boolean(document.querySelector('aside[aria-label="Workspace navigation"]')),
  }));

  // Check overflow, ribbon cleanliness, zero 50x100 button, Select & Pan modes, zero duplicates across tabs
  const baseMetrics = await page.evaluate(() => {
    const html = document.documentElement;
    const ribbon = document.querySelector('[data-testid="gis-ribbon"]');
    const ribbonText = ribbon ? ribbon.textContent || '' : '';
    return {
      overflowX: html.scrollWidth > window.innerWidth + 1,
      scrollWidth: html.scrollWidth,
      innerWidth: window.innerWidth,
      fontFamily: getComputedStyle(document.body).fontFamily,
      scrollbarWidth: getComputedStyle(html).scrollbarWidth,
      ribbonHeight: ribbon ? Math.round(ribbon.getBoundingClientRect().height) : 0,
      ribbonHas50x100: ribbonText.includes('50×100') || ribbonText.includes('50x100'),
      ribbonHasSelect: Boolean(ribbon?.querySelector('[data-ribbon-cmd="select"]')),
      ribbonHasPan: Boolean(ribbon?.querySelector('[data-ribbon-cmd="pan"]')),
      ribbonHasPlotOnMap: Boolean(ribbon?.querySelector('[data-ribbon-cmd="plot-map"]')),
      selectActiveByDefault:
        ribbon?.querySelector('[data-ribbon-cmd="select"]')?.getAttribute('aria-pressed') === 'true',
    };
  });
  explorerChecks.base = baseMetrics;

  // Check bounding-box geometry of ribbon, search, map canvas
  const ribbonBox = await getBox(page.locator('[data-testid="gis-ribbon"]'));
  const searchBox = await getBox(page.locator('[data-testid="ribbon-map-search"]'));
  const mapCanvasBoxBefore = await getBox(page.locator('[data-testid="explorer-map-canvas"]'));

  explorerChecks.geometry = {
    ribbonBox,
    searchBox,
    mapCanvasBoxBefore,
    searchOverlapsMapCanvas: rectsOverlap(searchBox, mapCanvasBoxBefore),
    searchInsideRibbon:
      ribbonBox && searchBox
        ? searchBox.y >= ribbonBox.y - 2 &&
          searchBox.y + searchBox.height <= ribbonBox.y + ribbonBox.height + 2
        : null,
  };

  // Test Select ↔ Pan toggle
  const panBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="pan"]');
  const selectBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="select"]');
  if ((await panBtn.count()) > 0 && (await panBtn.first().isVisible())) {
    await panBtn.first().click();
    await page.waitForTimeout(200);
    const panPressed = await panBtn.first().getAttribute('aria-pressed');
    await selectBtn.first().click();
    await page.waitForTimeout(200);
    const selectPressed = await selectBtn.first().getAttribute('aria-pressed');
    explorerChecks.selectPanToggle = {
      panActivated: panPressed === 'true',
      selectRestored: selectPressed === 'true',
    };
  }

  // Test Plot on map: MUST keep map canvas 100% visible (same height) AND dock tool panel inside #ms-explorer-tool-portal
  const plotBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="plot-map"]');
  if ((await plotBtn.count()) > 0 && (await plotBtn.first().isVisible())) {
    await plotBtn.first().click();
    await page.waitForTimeout(450);
    const mapCanvasBoxDuringPlot = await getBox(page.locator('[data-testid="explorer-map-canvas"]'));
    const toolPortalState = await page.evaluate(() => {
      const portal = document.getElementById('ms-explorer-tool-portal');
      const plotBar = document.querySelector('[data-testid="remote-plot-bar"]');
      return {
        portalExists: Boolean(portal),
        plotBarInsidePortal: Boolean(portal && plotBar && portal.contains(plotBar)),
        plotBarText: plotBar ? (plotBar.textContent || '').slice(0, 120) : null,
      };
    });

    // Switch to Custom Size tab inside docked tool pane and verify arbitrary Feet / Meters size inputs
    let customSizeVerified = false;
    const customTab = page.locator('#ms-explorer-tool-portal button', { hasText: /Custom Size/i });
    if ((await customTab.count()) > 0 && (await customTab.first().isVisible())) {
      await customTab.first().click();
      await page.waitForTimeout(200);
      customSizeVerified = await page.evaluate(() => {
        const portal = document.getElementById('ms-explorer-tool-portal');
        if (!portal) return false;
        const txt = portal.textContent || '';
        return (
          txt.includes('Feet') &&
          txt.includes('Meters') &&
          portal.querySelectorAll('input[type="number"]').length >= 2
        );
      });
    }

    explorerChecks.dockedPlotTool = {
      clicked: true,
      mapHeightBefore: mapCanvasBoxBefore ? Math.round(mapCanvasBoxBefore.height) : 0,
      mapHeightDuringPlot: mapCanvasBoxDuringPlot ? Math.round(mapCanvasBoxDuringPlot.height) : 0,
      mapHeightPreserved:
        mapCanvasBoxBefore && mapCanvasBoxDuringPlot
          ? Math.abs(mapCanvasBoxDuringPlot.height - mapCanvasBoxBefore.height) <= 2
          : false,
      ...toolPortalState,
      customSizeVerified,
    };

    // Close plot tool via Cancel button
    const cancelPlot = page.locator('#ms-explorer-tool-portal button', { hasText: /Cancel|Close/i });
    if ((await cancelPlot.count()) > 0) {
      await cancelPlot.first().click();
      await page.waitForTimeout(250);
    }
  }

  // Test Edit Boundary: MUST also dock inside #ms-explorer-tool-portal and keep map canvas 100% full height
  const editBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="edit"]');
  if ((await editBtn.count()) > 0 && (await editBtn.first().isVisible()) && (await editBtn.first().isEnabled())) {
    await editBtn.first().click();
    await page.waitForTimeout(350);
    const mapCanvasBoxDuringEdit = await getBox(page.locator('[data-testid="explorer-map-canvas"]'));
    const portalChildCount = await page.evaluate(() => {
      const portal = document.getElementById('ms-explorer-tool-portal');
      return portal ? portal.children.length : 0;
    });
    explorerChecks.dockedEditTool = {
      clicked: true,
      mapHeightPreserved:
        mapCanvasBoxBefore && mapCanvasBoxDuringEdit
          ? Math.abs(mapCanvasBoxDuringEdit.height - mapCanvasBoxBefore.height) <= 2
          : false,
      dockedInPortal: portalChildCount > 0,
    };
    const cancelEdit = page.locator('#ms-explorer-tool-portal button', { hasText: /Cancel/i });
    if ((await cancelEdit.count()) > 0) {
      await cancelEdit.first().click();
      await page.waitForTimeout(250);
    }
  }

  // Verify ALL 4 Ribbon Tabs and check for duplicate command IDs across tabs
  const ribbonTabs = ['Home', 'Land & Subdivision', 'Survey & GNSS', 'View & Output'];
  const commandsByTab = {};
  const allCommands = [];
  const duplicates = [];

  for (const tabName of ribbonTabs) {
    const tabBtn = page.locator('[data-testid="gis-ribbon"] [role="tab"]', { hasText: tabName });
    if ((await tabBtn.count()) > 0) {
      await tabBtn.first().click();
      await page.waitForTimeout(160);
      const cmds = await page.evaluate(() => {
        const ribbon = document.querySelector('[data-testid="gis-ribbon"]');
        if (!ribbon) return [];
        const excluded = new Set(['basemap', 'layers', 'inspector', 'collapse-ribbon', 'fullscreen']);
        return Array.from(ribbon.querySelectorAll('button[data-ribbon-cmd]'))
          .map((b) => ({
            cmd: b.getAttribute('data-ribbon-cmd'),
            label: (b.textContent || '').trim(),
          }))
          .filter((c) => c.cmd && !excluded.has(c.cmd));
      });
      commandsByTab[tabName] = cmds.map((c) => c.cmd);
      for (const c of cmds) {
        if (allCommands.includes(c.cmd)) {
          duplicates.push({ cmd: c.cmd, tab: tabName });
        } else {
          allCommands.push(c.cmd);
        }
      }
    }
  }
  // Verify Nearby Control Points in Map View Options (View & Output tab + Layers + Beacons + Inspector)
  const viewOutputTab = page.locator('[data-testid="gis-ribbon"] [role="tab"]', { hasText: 'View & Output' });
  const nearbyControlCheck = {
    ribbonTogglePresent: false,
    ribbonToggleWorked: false,
    layersOptionPresent: false,
    nearbyListCount: 0,
    inspectorCardOpened: false,
    mapHeightPreserved: false,
  };
  if ((await viewOutputTab.count()) > 0) {
    await viewOutputTab.first().click();
    await page.waitForTimeout(180);
    const nearbyBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="nearby-control"]');
    if ((await nearbyBtn.count()) > 0) {
      nearbyControlCheck.ribbonTogglePresent = true;
      const beforePressed = await nearbyBtn.first().getAttribute('aria-pressed');
      await nearbyBtn.first().click();
      await page.waitForTimeout(160);
      const afterOff = await nearbyBtn.first().getAttribute('aria-pressed');
      await nearbyBtn.first().click();
      await page.waitForTimeout(160);
      const afterOn = await nearbyBtn.first().getAttribute('aria-pressed');
      nearbyControlCheck.ribbonToggleWorked =
        beforePressed === 'true' && afterOff === 'false' && afterOn === 'true';
    }
  }

  // Open Layers drawer if closed (tablet/mobile) and check Nearby Uganda control option
  const layersBtn = page.locator('[data-testid="gis-ribbon"] [data-ribbon-cmd="layers"]');
  if ((await layersBtn.count()) > 0) {
    const isPressed = await layersBtn.first().getAttribute('aria-pressed');
    if (isPressed !== 'true') {
      await layersBtn.first().click();
      await page.waitForTimeout(220);
    }
  }
  const layersTabBtn = page.locator('button', { hasText: /^Layers$/i });
  if ((await layersTabBtn.count()) > 0 && (await layersTabBtn.first().isVisible())) {
    await layersTabBtn.first().click();
    await page.waitForTimeout(180);
  }
  nearbyControlCheck.layersOptionPresent =
    (await page.locator('[data-testid="nearby-control-layer-options"]').count()) > 0;

  // Switch Left Drawer to Beacons tab and click first nearby Uganda control station
  const beaconsTabBtn = page.locator('button', { hasText: /^Beacons\b/i });
  if ((await beaconsTabBtn.count()) > 0 && (await beaconsTabBtn.first().isVisible())) {
    await beaconsTabBtn.first().click();
    await page.waitForTimeout(250);
    const nearbyItems = page.locator('[data-testid^="nearby-control-item-"]');
    nearbyControlCheck.nearbyListCount = await nearbyItems.count();
    if (nearbyControlCheck.nearbyListCount > 0) {
      await nearbyItems.first().click();
      await page.waitForTimeout(300);
      const card = page.locator('[data-testid="selected-control-station-card"]');
      nearbyControlCheck.inspectorCardOpened = (await card.count()) > 0;
      const mapBoxAfterSelect = await getBox(page.locator('[data-testid="explorer-map-canvas"]'));
      nearbyControlCheck.mapHeightPreserved =
        mapCanvasBoxBefore && mapBoxAfterSelect
          ? Math.abs(mapBoxAfterSelect.height - mapCanvasBoxBefore.height) <= 2
          : true;
    }
  }
  explorerChecks.nearbyUgandaControl = nearbyControlCheck;

  // Return to Home tab
  await page.locator('[data-testid="gis-ribbon"] [role="tab"]', { hasText: 'Home' }).click();
  await page.waitForTimeout(150);

  explorerChecks.ribbonTabs = {
    tabsFound: Object.keys(commandsByTab),
    commandsByTab,
    duplicateCommandsAcrossTabs: duplicates,
  };

  // Check Resize Handles on Desktop
  if (vp.width >= 1024) {
    const leftHandle = await page.locator('[data-testid="left-panel-resize"]').count();
    const rightHandle = await page.locator('[data-testid="right-panel-resize"]').count();
    explorerChecks.resizeHandles = { leftHandle, rightHandle };
  }

  // Test Ribbon Collapse & Expand
  const collapseBtn = page.locator('[data-testid="gis-ribbon"] button[data-ribbon-cmd="collapse-ribbon"]');
  if ((await collapseBtn.count()) > 0) {
    const beforeH = (await getBox(page.locator('[data-testid="gis-ribbon"]')))?.height || 0;
    await collapseBtn.first().click();
    await page.waitForTimeout(200);
    const collapsedH = (await getBox(page.locator('[data-testid="gis-ribbon"]')))?.height || 0;
    await collapseBtn.first().click();
    await page.waitForTimeout(200);
    const expandedH = (await getBox(page.locator('[data-testid="gis-ribbon"]')))?.height || 0;
    explorerChecks.ribbonCollapse = {
      beforeH: Math.round(beforeH),
      collapsedH: Math.round(collapsedH),
      expandedH: Math.round(expandedH),
      worked: collapsedH < beforeH && expandedH >= beforeH - 2,
    };
  }

  report.mapExplorer = explorerChecks;

  // 3. Audit Enhanced Practice Dashboard & Full Measurement Unit Names
  await page.goto(`${BASE_URL}/#/w/ws-meridian/dashboard`, {
    waitUntil: 'domcontentloaded',
    timeout: 25000,
  });
  await page.waitForTimeout(600);

  report.dashboard = await page.evaluate(() => {
    const html = document.documentElement;
    const dash = document.querySelector('[data-testid="dashboard-workspace"]');
    const text = dash ? dash.textContent || '' : document.body.textContent || '';
    const hasUnifiedTopNav = Boolean(document.querySelector('[data-testid="workspace-top-nav"]'));
    const hasLegacySidebar = Boolean(document.querySelector('aside[aria-label="Workspace navigation"]'));
    const hasPortfolioSvg = Boolean(dash?.querySelector('svg[viewBox]'));
    // Check for informal abbreviations like "1.25 ac" or "12.5 dec"
    const hasInformalAc = /\d\s+ac\b/.test(text);
    const hasInformalDec = /\d\s+dec\b/.test(text);
    const hasFullUnits = /\b(acres|hectares|decimals|sq ft)\b/i.test(text);
    return {
      rendered: Boolean(dash),
      hasUnifiedTopNav,
      hasLegacySidebar,
      hasPortfolioSvg,
      hasFullUnits,
      hasInformalAc,
      hasInformalDec,
      overflowX: html.scrollWidth > window.innerWidth + 1,
    };
  });

  // 4. Audit Remaining Canonical Workspace Modules (verify unified top nav & zero overflow everywhere)
  const moduleRoutes = [
    { name: 'Projects', hash: '/#/w/ws-meridian/projects' },
    { name: 'Land', hash: '/#/w/ws-meridian/land' },
    { name: 'Surveys', hash: '/#/w/ws-meridian/surveys' },
    { name: 'Reports', hash: '/#/w/ws-meridian/reports' },
    { name: 'Tools', hash: '/#/w/ws-meridian/tools' },
    { name: 'Settings', hash: '/#/w/ws-meridian/settings' },
  ];

  for (const m of moduleRoutes) {
    await page.goto(`${BASE_URL}${m.hash}`, { waitUntil: 'domcontentloaded', timeout: 25000 });
    await page.waitForTimeout(380);
    const modMetrics = await page.evaluate(() => {
      const html = document.documentElement;
      const main = document.querySelector('main');
      const heading =
        document.querySelector('main h1, main h2, header h1')?.textContent?.trim() || null;
      return {
        heading,
        hasUnifiedTopNav: Boolean(document.querySelector('[data-testid="workspace-top-nav"]')),
        hasLegacySidebar: Boolean(document.querySelector('aside[aria-label="Workspace navigation"]')),
        overflowX: html.scrollWidth > window.innerWidth + 1,
        mainVisible: main ? main.getBoundingClientRect().height > 80 : true,
      };
    });
    report.modules.push({ module: m.name, ...modMetrics });
  }

  await context.close();
  return report;
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROMIUM_PATH,
    args: ['--no-sandbox', '--disable-gpu'],
  });

  const viewports = [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'tablet', width: 820, height: 1180 },
    { name: 'mobile', width: 390, height: 844 },
  ];

  const results = [];
  for (const vp of viewports) {
    results.push(await auditViewport(browser, vp));
  }

  await browser.close();
  console.log(JSON.stringify(results, null, 2));
}

main().catch((err) => {
  console.error('AUDIT_FATAL:', err);
  process.exit(1);
});
