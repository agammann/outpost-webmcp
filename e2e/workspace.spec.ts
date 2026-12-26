import { test, expect, type Page } from '@playwright/test';
import { mkdir, readFile } from 'node:fs/promises';

const unrated = /Triage score\s*Not rated\s*Add a finding or load an example\.$/;

async function open(page: Page) {
  await page.goto('/');
  await expect(
    page.getByRole('button', { name: 'Add finding', exact: true }),
  ).toBeEnabled();
}
async function add(page: Page, title = 'Review backup retention') {
  await page.getByRole('button', { name: 'Add finding', exact: true }).click();
  await page.getByLabel('Title', { exact: true }).fill(title);
  await page.getByLabel('Component', { exact: true }).fill('Backups');
  await page
    .getByLabel('Description', { exact: true })
    .fill('Retention needs a documented review.');
  await page
    .getByLabel('Reasoning', { exact: true })
    .fill('Review and confirm the current policy.');
  await page
    .getByLabel('Remediation plan', { exact: true })
    .fill('Document the retention period and record the verification.');
  await page.getByRole('button', { name: 'Save finding', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
}
async function navigate(page: Page, name: string) {
  if (await page.getByRole('button', { name: 'Open navigation' }).isVisible())
    await page.getByRole('button', { name: 'Open navigation' }).click();
  await page
    .getByRole('navigation')
    .getByRole('button', { name: new RegExp(`^${name}( \\d+)?$`) })
    .click();
}
async function example(page: Page) {
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(
    page.getByRole('heading', { name: 'Atlas example review' }),
  ).toBeVisible();
}

test('entry document revalidates privately and references complete client assets', async ({
  request,
}) => {
  let html = '';
  for (let round = 0; round < 2; round++) {
    for (const path of ['/', '/?_rsc=release-cache-check']) {
      for (const method of ['GET', 'HEAD']) {
        const response = await request.fetch(path, {
          method,
          headers: path.includes('_rsc') ? { RSC: '1' } : {},
        });
        expect(response.status()).toBe(200);
        const policy = response.headers()['cache-control'];
        expect(policy).toContain('private');
        expect(policy).toContain('no-cache');
        expect(policy).toContain('max-age=0');
        expect(policy).toContain('must-revalidate');
        expect(policy).not.toMatch(/s-maxage|stale-while-revalidate|no-store/);
        if (method === 'HEAD') expect((await response.body()).length).toBe(0);
        else if (path === '/') html = await response.text();
      }
    }
  }
  const assets = [
    ...new Set(
      [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
        .map((match) => match[1])
        .filter(
          (path) =>
            path.startsWith('/_next/static/') && /\.(js|css)$/.test(path),
        ),
    ),
  ];
  expect(assets.some((path) => path.endsWith('.js'))).toBe(true);
  expect(assets.some((path) => path.endsWith('.css'))).toBe(true);
  for (const path of assets) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    expect(response.headers()['content-type']).toMatch(
      path.endsWith('.css') ? /text\/css/ : /(?:java|ecma)script/,
    );
    expect(await response.body()).toEqual(await readFile('dist/client' + path));
  }
  expect(
    (
      await request.get('/_next/static/chunks/missing-outpost-release-check.js')
    ).status(),
  ).toBe(404);
});
test('empty reviews lead with a fictional example and stay unrated until populated', async ({
  page,
}) => {
  await open(page);
  const score = page.locator('.tc-risk');
  const load = page.getByRole('button', { name: 'Load example', exact: true });
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 568 });
    await expect(score).toBeInViewport({ ratio: 1 });
    await expect(score).toHaveText(unrated);
    await expect(load).toHaveAccessibleDescription(/fictional findings/);
    await expect(load).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
    await load.press('Enter');
    await expect(page.getByRole('heading', { name: 'Atlas example review' }))
      .toBeVisible();
    await expect(score).toHaveText(/Triage score\s*[1-9]\d*\/100$/);
    await expect(score).toHaveAccessibleDescription(/Higher means more recorded unresolved exposure; lower means less/);
    await expect(page.getByText('18 findings', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Undo', exact: true }).click();
    await expect(score).toHaveText(unrated);
  }
});

test('fictional sprint review shows the reduction after marking a sample finding resolved', async ({
  page,
}) => {
  await open(page);
  await example(page);
  await navigate(page, 'Remediation Sprint');
  await page.getByRole('button', { name: 'Create suggested sprint' }).click();
  const practice = page.getByRole('region', {
    name: 'Fictional finding review practice',
  });
  await expect(practice).toContainText('fictional exercise only');
  const review = practice.getByRole('button', {
    name: /Review F-\d+ \(fictional\)/,
  });
  const id = (await review.innerText()).match(/F-\d+/)![0];
  await review.click();
  await page
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption('resolved');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(practice.getByRole('status')).toContainText(`${id}: resolved`);
  await expect(practice.getByRole('status')).toContainText(
    'no longer in the sprint',
  );
  await expect(page.getByRole('button', { name: `Remove ${id}` })).toHaveCount(
    0,
  );
  await practice.getByRole('button', { name: 'Clear comparison' }).click();
  await expect(practice).toContainText('fictional exercise only');
});

test('personal finding → note → sprint → resolve → backup → restore', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await open(page);
  await add(page);
  const finding = page.getByRole('button', {
    name: 'Open F-101: Review backup retention',
  });
  const dialog = page.getByRole('dialog');
  const close = dialog.getByRole('button', { name: 'Close dialog' });
  const firstNote = 'Owner will review on Monday.';
  const secondNote = 'Follow up on Tuesday.';
  const addNote = async (text: string) => {
    await dialog.getByLabel('Analyst note').fill(text);
    await dialog.getByRole('button', { name: 'Add note', exact: true }).click();
    await expect(dialog.getByText(text, { exact: true })).toBeVisible();
  };
  const reloadClosed = async () => {
    await page.reload();
    await expect(finding).toBeVisible();
    await expect(dialog).toHaveCount(0);
  };

  const storedSelection = () =>
    page.evaluate(() =>
      JSON.parse(localStorage.getItem('outpost-workspace-v1')!).workspace.selectedFindingId,
    );

  await finding.click();
  await addNote(firstNote);
  await close.click();
  await reloadClosed();
  expect(await storedSelection()).toBeNull();
  await finding.click();
  await expect(dialog.getByText(firstNote, { exact: true })).toBeVisible();
  await close.click();

  // Older v1 workspaces could contain the selection from an in-dialog edit.
  await page.evaluate(() => {
    const key = 'outpost-workspace-v1';
    const saved = JSON.parse(localStorage.getItem(key)!);
    saved.workspace.selectedFindingId = 'F-101';
    localStorage.setItem(key, JSON.stringify(saved));
  });
  await reloadClosed();
  await finding.click();
  await expect(dialog.getByText(firstNote, { exact: true })).toBeVisible();
  await addNote(secondNote);
  expect(await storedSelection()).toBeNull();
  await close.click();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  expect(await storedSelection()).toBeNull();
  await finding.click();
  await expect(dialog.getByText(firstNote, { exact: true })).toBeVisible();
  await expect(dialog.getByText(secondNote, { exact: true })).toHaveCount(0);
  await close.click();
  await navigate(page, 'Remediation Sprint');
  await page.getByRole('button', { name: 'Create suggested sprint' }).click();
  await expect(page.getByText('1 / 5 days', { exact: true })).toBeVisible();
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Add finding', exact: true }),
  ).toBeEnabled();
  await page
    .getByRole('button', { name: 'Open F-101: Review backup retention' })
    .click();
  await page
    .getByRole('combobox', { name: 'Status', exact: true })
    .selectOption('resolved');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  const score = page.locator('.tc-risk');
  await expect(score).toHaveText(/Triage score\s*0\/100$/);
  await navigate(page, 'Remediation Sprint');
  await expect(page.getByText('0 / 5 days', { exact: true })).toBeVisible();
  const saved = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export backup' }).click();
  const download = await saved;
  const backup = await download.path();
  expect(backup).toBeTruthy();
  page.on('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: 'New workspace' }).click();
  await page.setViewportSize({ width: 320, height: 568 });
  await expect(score).toBeVisible();
  await expect(score).toHaveText(unrated);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Load example' })).toBeEnabled();
  await expect(score).toHaveText(unrated);
  await page.getByLabel('Import workspace backup').setInputFiles(backup!);
  await expect(score).toHaveText(/Triage score\s*0\/100$/);
  await navigate(page, 'Dashboard');
  await expect(
    page.getByRole('button', { name: 'Open F-101: Review backup retention' }),
  ).toBeVisible();
  await expect(page.getByText('100%', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});
test('invalid import preserves existing findings', async ({ page }) => {
  await open(page);
  await add(page);
  await page
    .getByLabel('Import workspace backup')
    .setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"findings":[]}'),
    });
  await expect(page.getByRole('status')).toContainText(
    'Import failed; current workspace kept.',
  );
  await expect(
    page.getByRole('button', { name: 'Open F-101: Review backup retention' }),
  ).toBeVisible();
});
test('corrupt stored data remains recoverable and is never silently cleared', async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem('outpost-workspace-v1', '{broken'),
  );
  await page.goto('/');
  await expect(page.getByRole('alert')).toContainText('Existing data was kept');
  await expect(
    page.getByRole('button', { name: 'Add finding', exact: true }),
  ).toBeDisabled();
  expect(
    await page.evaluate(() => localStorage.getItem('outpost-workspace-v1')),
  ).toBe('{broken');
});
test('storage failure does not show an unsaved finding as saved', async ({
  page,
}) => {
  await open(page);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('Storage quota exceeded');
    };
  });
  await page.getByRole('button', { name: 'Load example' }).click();
  await expect(page.getByRole('status')).toContainText(
    'Storage quota exceeded',
  );
  await expect(
    page.getByRole('heading', { name: 'My security review' }),
  ).toBeVisible();
});
test('another tab blocks stale changes until reload', async ({
  page,
  context,
}) => {
  await open(page);
  const other = await context.newPage();
  await open(other);
  await add(other);
  await expect(page.getByRole('alert')).toContainText('Another tab changed');
  await expect(
    page.getByRole('button', { name: 'Add finding', exact: true }),
  ).toBeDisabled();
  await page.getByRole('button', { name: 'Reload', exact: true }).click();
  await expect(
    page.getByRole('button', { name: 'Open F-101: Review backup retention' }),
  ).toBeVisible();
});
test('page-side WebMCP persists changes, preserves locks, and refuses personal reset', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const tools: Record<string, WebMcpTool> = {};
    Object.assign(window, { outpostTestTools: tools });
    Object.defineProperty(document, 'modelContext', {
      value: {
        registerTool: async (
          tool: WebMcpTool,
          options: { signal: AbortSignal },
        ) => {
          tools[tool.name] = tool;
          options.signal.addEventListener('abort', () => {
            delete tools[tool.name];
          });
        },
      },
    });
  });
  await open(page);
  await add(page);
  const call = (name: string, input: Record<string, unknown>) =>
    page.evaluate(
      async ({ name, input }) => {
        const tools = (
          window as unknown as { outpostTestTools: Record<string, WebMcpTool> }
        ).outpostTestTools;
        return JSON.parse(String(await tools[name].execute(input)));
      },
      { name, input },
    );
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          Object.keys(
            (window as unknown as { outpostTestTools: object })
              .outpostTestTools,
          ).length,
      ),
    )
    .toBe(14);
  expect(
    (
      await call('add_finding_note', {
        findingId: 'F-101',
        note: 'Review the documented retention policy.',
      })
    ).ok,
  ).toBe(true);
  expect(
    (await call('create_remediation_sprint', { capacityDays: 1 })).usedDays,
  ).toBe(1);
  expect(
    (
      await call('mark_finding_human_locked', {
        findingId: 'F-101',
        locked: true,
        reason: 'Preserve analyst planning.',
      })
    ).ok,
  ).toBe(true);
  expect(
    (
      await call('remove_from_remediation_sprint', {
        findingId: 'F-101',
        reason: 'Attempt automatic removal.',
      })
    ).ok,
  ).toBe(false);
  expect(
    (await call('reset_demo_workspace', { confirmation: 'RESET' })).ok,
  ).toBe(false);
  await page.reload();
  await expect(
    page.getByRole('button', { name: 'Open F-101: Review backup retention' }),
  ).toBeVisible();
  const result = await call('inspect_finding', { findingId: 'F-101' });
  expect(result.finding.humanLocked).toBe(true);
  expect(result.finding.notes[0].authorType).toBe('agent');
  expect(result.finding.status).toBe('scheduled');
});

for (const width of [320, 768]) {
  test(`mobile keyboard navigation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page);
    const opener = page.getByRole('button', { name: 'Open navigation' });
    const close = page.getByRole('button', { name: 'Close navigation' });
    const nav = page.getByRole('navigation', { name: 'Primary navigation' });

    async function openMenu() {
      await expect(opener).toBeFocused();
      await expect(opener).toHaveAttribute('aria-expanded', 'false');
      await expect(nav).toHaveCount(0);
      await page.keyboard.press('Enter');
      await expect(opener).toHaveAttribute('aria-expanded', 'true');
      await expect(close).toBeFocused();
      await expect(close).toBeInViewport();
    }

    await page.keyboard.press('Tab');
    await openMenu();
    await expect(opener).toHaveAttribute('aria-controls', 'primary-sidebar');
    await expect(page.locator('#primary-sidebar')).toHaveCSS(
      'transition-duration',
      '0s',
    );
    await page.keyboard.press('Tab');
    await expect(nav.getByRole('button', { name: 'Dashboard' })).toBeFocused();
    await page.keyboard.press('Escape');

    await openMenu();
    await page.keyboard.press('Enter');

    await openMenu();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Search findings')).toBeVisible();
    await expect(opener).toBeFocused();
    await expect(opener).toHaveAttribute('aria-expanded', 'false');
  });
}

test('desktop keyboard navigation stays in the sidebar', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 844 });
  await open(page);
  const nav = page.getByRole('navigation', { name: 'Primary navigation' });
  await page.keyboard.press('Tab');
  await expect(nav.getByRole('button', { name: 'Dashboard' })).toBeFocused();
  await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await expect(page.getByLabel('Search findings')).toBeVisible();
  await expect(nav.getByRole('button', { name: /^Findings/ })).toBeFocused();
});

test('desktop and mobile workflows render without page overflow', async ({
  page,
}) => {
  await open(page);
  await example(page);
  const output = process.env.OUTPOST_SCREENSHOTS;
  if (output) {
    await mkdir(output, { recursive: true });
    await page.screenshot({
      path: `${output}/outpost-desktop.png`,
      fullPage: false,
    });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await navigate(page, 'Findings');
  await page.getByLabel('Search findings').fill('F-101');
  await page
    .getByRole('button', { name: /Missing authorization check/ })
    .click();
  await expect(page.getByRole('dialog')).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (output)
    await page.screenshot({
      path: `${output}/outpost-mobile.png`,
      fullPage: true,
    });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('manual editing and explicit sprint scope respect capacity and support undo', async ({
  page,
}) => {
  await open(page);
  await add(page);
  await page
    .getByRole('button', { name: 'Open F-101: Review backup retention' })
    .click();
  await page.getByRole('button', { name: 'Edit finding', exact: true }).click();
  await page.getByLabel('Engineering days', { exact: true }).fill('2');
  await page.getByRole('button', { name: 'Save finding', exact: true }).click();
  await page
    .getByRole('button', { name: 'Open F-101: Review backup retention' })
    .click();
  page.once('dialog', (d) => d.accept('1'));
  await page
    .getByRole('button', { name: 'Add to sprint', exact: true })
    .click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('exceeding the 1-day capacity');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(page.getByRole('alert')).toContainText(
    'exceeding the 1-day capacity',
  );
  await page
    .getByRole('button', { name: 'Open F-101: Review backup retention' })
    .click();
  page.once('dialog', (d) => d.accept('5'));
  await page
    .getByRole('button', { name: 'Add to sprint', exact: true })
    .click();
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await navigate(page, 'Remediation Sprint');
  await expect(page.getByText('2 / 5 days', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Remove F-101', exact: true }).click();
  await expect(page.getByText('0 / 5 days', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(page.getByText('2 / 5 days', { exact: true })).toBeVisible();
});

test('first run explains sprint choices', async ({ page }) => {
  await open(page);
  await example(page);
  await navigate(page, 'Remediation Sprint');
  await page
    .getByRole('button', { name: 'Create suggested sprint' })
    .press('Enter');
  const choices = page.getByLabel('Sprint choices');
  await expect(choices).toContainText(/In · .+priority points/);
  await expect(choices).toContainText(
    /Out · .+(remaining|ineligible|locked|excluded)/,
  );
  for (const width of [320, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth))
      .toBeLessThanOrEqual(width);
  }
  await page
    .getByRole('button', { name: /^Remove / })
    .first()
    .click();
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(choices).toContainText('Out ·');
  expect(await choices.evaluate((node) => node.scrollWidth <= node.clientWidth)).toBe(true);
  await expect(page.getByText('Human exclusions preserved')).toBeVisible();
});

test('Move before inserts across ranks and keeps the other findings in order', async ({ page }) => {
  await open(page);
  await example(page);
  await navigate(page, 'Findings');
  const rows = page.locator('.tc-findings-list button');
  const move = async (id: string, target: string) => {
    await rows.filter({ hasText: id }).click();
    page.once('dialog', (prompt) => prompt.accept(target));
    await page.getByRole('button', { name: /Move before/ }).click();
    await page.getByRole('button', { name: 'Close dialog' }).click();
  };
  await move('F-103', 'F-101');
  await expect(rows.nth(1)).toContainText('F-101');
  await move('F-103', 'F-104');
  await expect(rows.nth(2)).toContainText('F-103');
  await expect(rows.nth(3)).toContainText('F-104');
});

test('accessible finding comparison is local until confirmed and enforces two to six', async ({ page }) => {
  await open(page);
  await example(page);
  const trigger = page.getByRole('button', { name: 'Compare findings', exact: true });
  const stored = () => page.evaluate(() => localStorage.getItem('outpost-workspace-v1'));
  const before = await stored();
  for (const width of [320, 1280]) {
    await page.setViewportSize({ width, height: 760 });
    await trigger.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Compare findings' });
    await expect(dialog).toBeVisible();
    const boxes = dialog.getByRole('checkbox');
    const submit = dialog.getByRole('button', { name: 'Compare selected findings' });
    await expect(dialog.getByText('2 of 6 selected')).toBeVisible();
    const checked = dialog.getByRole('checkbox', { checked: true });
    await checked.first().uncheck();
    await expect(submit).toBeDisabled();
    await checked.first().uncheck();
    await expect(submit).toBeDisabled();
    for (let index = 0; index < 6; index++) await boxes.nth(index).check();
    await expect(dialog.getByText('6 of 6 selected')).toBeVisible();
    await expect(boxes.nth(6)).toBeDisabled();
    await expect(submit).toBeEnabled();
    expect(await dialog.evaluate((node) => node.scrollWidth)).toBeLessThanOrEqual(
      await dialog.evaluate((node) => node.clientWidth),
    );
    expect(await stored()).toEqual(before);
    if (width === 320) await page.keyboard.press('Escape');
    else await dialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await stored()).toEqual(before);
  }
  await trigger.click();
  const dialog = page.getByRole('dialog', { name: 'Compare findings' });
  const chosen = await dialog.getByRole('checkbox', { checked: true }).evaluateAll(
    (nodes) => nodes.map((node) => node.closest('label')?.textContent?.split(':')[0]),
  );
  await dialog.getByRole('button', { name: 'Compare selected findings' }).click();
  await expect(dialog).toHaveCount(0);
  const panel = page.locator('.tc-comparison-panel');
  await expect(panel.getByRole('heading', { name: 'Finding priorities side by side' })).toBeVisible();
  await expect(panel.locator('.tc-comparison-grid article')).toHaveCount(2);
  for (const id of chosen) await expect(panel.getByText(id!, { exact: true })).toBeVisible();
  const oldState = JSON.parse(before ?? '{}').workspace;
  const newState = JSON.parse(await stored() ?? '{}').workspace;
  expect(newState.findings).toEqual(oldState.findings);
  expect(newState.sprint).toEqual(oldState.sprint);
  expect(newState.comparisonIds).toEqual(chosen);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(panel).toHaveCount(0);
  expect(await stored()).toEqual(before);
});
