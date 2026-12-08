import {expect, test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('storyboard rejects bad imports and a non-present speaker, then previews and exports valid scenes', async ({page}, testInfo) => {
  test.setTimeout(100_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  const fixture = JSON.parse(await readFile(new URL('./story-fixture.json', import.meta.url), 'utf8'));
  await page.goto('/');
    await page.getByText('Legacy JSON renderer',{exact:true}).click();
  const input = page.locator('#story-json');
  const stage = page.locator('#story-stage');
  const load = page.locator('#load-story');
  const error = page.locator('#story-error');

  await page.locator('#preview-example').click({timeout:60_000});
  await expect(stage.locator('canvas')).toBeVisible();
  const demoScene = await stage.getAttribute('data-scene-id');
  expect(demoScene).toBeTruthy();

  await input.fill('{"scenes":');
  await load.click();
  await expect(error).toContainText('Invalid JSON');
  await expect(stage).toHaveAttribute('data-scene-id', demoScene!);

  const badSpeaker = structuredClone(fixture);
  badSpeaker.scenes[0].actors = badSpeaker.scenes[0].actors.filter((actor: {characterId:string}) => actor.characterId !== 'guide');
  await input.fill(JSON.stringify(badSpeaker));
  await load.click();
  await expect(error).toContainText('must be on stage');
  await expect(stage).toHaveAttribute('data-scene-id', demoScene!);

  await input.fill(JSON.stringify(fixture));
  await load.click();
  await expect(error).toBeHidden();
  await expect(stage).toHaveAttribute('data-scene-id', 'meet');
  const seek = page.locator('#story-seek');
  for (const [time, scene, speaker] of [['0.25','meet','guide'],['1.25','turn','traveler'],['2.25','arrive','']]) {
    await seek.fill(time);
    await expect(stage).toHaveAttribute('data-scene-id', scene);
    await expect(stage).toHaveAttribute('data-speaker-id', speaker);
  }
  await seek.fill('0');
  await page.locator('#play-story').click();
  await expect(stage).toHaveAttribute('data-scene-id', 'turn', {timeout:3500});
  await page.locator('#pause-story').click();
  await expect(page.locator('#play-story')).toBeEnabled();
  const pausedSeek = await seek.inputValue();
  await page.waitForTimeout(400);
  expect(await seek.inputValue()).toBe(pausedSeek);

  await page.getByRole('button',{name:'4 Download'}).click();
  const downloadPromise = page.waitForEvent('download', {timeout:25_000});
  await page.locator('#export-story').click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.(webm|mp4)$/i);
  const video = testInfo.outputPath(download.suggestedFilename());
  await download.saveAs(video);
  const data = await readFile(video);
  expect(data.byteLength).toBeGreaterThan(1024);
  if (download.suggestedFilename().endsWith('.mp4')) expect(data.toString('ascii',4,8)).toBe('ftyp');
  else expect(data.subarray(0,4).toString('hex')).toBe('1a45dfa3');
  await page.setViewportSize({width:390,height:844});
  await expect(stage.locator('canvas')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({path:testInfo.outputPath('storyboard-mobile.png'),fullPage:true});
  expect(errors).toEqual([]);
});
