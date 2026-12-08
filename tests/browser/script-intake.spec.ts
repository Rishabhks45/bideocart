import { expect, test } from '@playwright/test';

test('paste and upload dialogue, review both scenes, and report invalid line numbers', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add story' }).click();
  const section = page.getByRole('region', { name: 'Dialogue script intake' });
  const script = section.getByLabel('Paste your script');
  await script.fill('# Scene 1: The veranda\nStoryteller: फिर सुधा बोलती है…\nSudha: चंदर, एक बात बोलें?\nChander: हाँ, बोलो।');
  await section.getByRole('button', { name: 'Review scenes' }).click();
  await expect(section.getByRole('status').filter({hasText:/scene\(s\)/})).toHaveText('1 scene(s) · 3 speaker(s) · 3 line(s)');
  await expect(section.getByText('Storyteller · Off-screen narrator')).toBeVisible();
  await section.getByText('The veranda (3 lines)').click();
  await expect(section.getByText('चंदर, एक बात बोलें?')).toBeVisible();

  await section.getByLabel('Import text script').setInputFiles({
    name: 'chapter.TXT', mimeType: 'text/plain',
    buffer: Buffer.from('# दृश्य 1: आँगन\nकथावाचक: शुरुआत।\nSudha: नमस्ते।\n# Scene 2: Return\nStoryteller: Later.\nsudha: फिर मिलते हैं।'),
  });
  await expect(section.getByRole('status').filter({hasText:/scene\(s\)/})).toHaveText('2 scene(s) · 2 speaker(s) · 4 line(s)');
  await section.getByText('Return (2 lines)').click();
  await expect(section.getByText('फिर मिलते हैं।')).toBeVisible();
  await section.getByLabel('Import text script').setInputFiles({
    name: 'wrong.json', mimeType: 'application/json', buffer: Buffer.from('{}'),
  });
  await expect(section.getByRole('alert')).toContainText('Choose a .txt script file.');
  await expect(section.getByRole('status').filter({hasText:/scene\(s\)/})).toContainText('2 scene(s)');
  await script.fill('# Scene 1: Invalid\nMissing speaker colon');
  await expect(section.getByRole('status').filter({hasText:/scene\(s\)/})).toHaveCount(0);
  await section.getByRole('button', { name: 'Review scenes' }).click();
  await expect(section.getByRole('alert')).toContainText('Line 2: Use Speaker: dialogue.');

  await page.getByText('Legacy JSON renderer',{exact:true}).click();
  await page.getByRole('button',{name:'Next: Story'}).click();
  await page.getByRole('button', { name: 'Load Hindi example', exact: true }).click();
  await expect(page.locator('#story-stage canvas')).toBeVisible();
});
