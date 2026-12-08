import { expect, test } from '@playwright/test';

test('approved studio layout has aligned columns, a 9:16 stage, editable dialogue and a bottom timeline',async({page},info)=>{
  await page.setViewportSize({width:1440,height:900});
  await page.goto('/');
  await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
  const scenes=page.getByRole('complementary',{name:'Chapters and scenes'});
  const editor=page.getByRole('region',{name:'Dialogue editor'});
  const preview=page.getByRole('region',{name:'Scene preview'});
  const timeline=page.getByRole('region',{name:'Scene timeline'});
  await expect(editor.getByRole('heading',{name:'The veranda'})).toBeVisible();
  const left=(await scenes.boundingBox())!, middle=(await editor.boundingBox())!, right=(await preview.boundingBox())!, bottom=(await timeline.boundingBox())!;
  expect(left.x).toBeLessThan(middle.x);
  expect(middle.x).toBeLessThan(right.x);
  expect([left.y,middle.y]).toEqual([right.y,right.y]);
  expect(bottom.y).toBeGreaterThan(right.y);
  const image=(await preview.locator('.veranda-stage').boundingBox())!;
  expect(image.width/image.height).toBeCloseTo(9/16,2);
  await editor.getByRole('button',{name:/Sudha.*चंदर/}).click();
  await expect(editor.getByText('Lip-sync · Sudha only')).toBeVisible();
  const rate=8000, count=rate*2, wave=Buffer.alloc(44+count*2);
  wave.write('RIFF'); wave.writeUInt32LE(wave.length-8,4); wave.write('WAVEfmt ',8);
  wave.writeUInt32LE(16,16); wave.writeUInt16LE(1,20); wave.writeUInt16LE(1,22); wave.writeUInt32LE(rate,24);
  wave.writeUInt32LE(rate*2,28); wave.writeUInt16LE(2,32); wave.writeUInt16LE(16,34); wave.write('data',36); wave.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++) wave.writeInt16LE(Math.round(2800*Math.sin(i*2*Math.PI*220/rate)),44+i*2);
  await page.route('**/api/voice/line',r=>r.fulfill({contentType:'audio/wav',body:wave}));
  await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
  for(const name of ['Storyteller','Sudha','Chander']){
    const field=page.getByLabel('Voice ID for '+name); await field.fill('test-'+name); await field.blur();
  }
  await page.getByRole('button',{name:'Studio',exact:true}).click();
  for(const line of [2,3,4]){
    await editor.getByRole('button',{name:'Generate line '+line,exact:true}).click();
    await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
  }
  await editor.getByRole('button',{name:/Sudha.*चंदर/}).click();
  await expect(timeline.locator('.bc-clip')).toHaveCount(3);
  await page.screenshot({path:info.outputPath('bideocart-actual-desktop.png')});
  await editor.getByRole('button',{name:'Edit line'}).click();
  await editor.getByLabel('Dialogue text').fill('चंदर, ज़रा सुनिए।');
  await editor.getByRole('button',{name:'Save line'}).click();
  await expect(editor.getByText('चंदर, ज़रा सुनिए।')).toBeVisible();
  await expect(editor.getByRole('button',{name:'Play line 3',exact:true})).toBeDisabled();
  await expect(editor.getByRole('button',{name:'Play line 4',exact:true})).toBeEnabled();
  await page.getByRole('button',{name:'Add story',exact:true}).click();
  await expect(page.getByLabel('Paste your script')).toHaveValue(/Sudha: चंदर, ज़रा सुनिए।/);
  await page.getByRole('button',{name:'Studio',exact:true}).click();
  await page.setViewportSize({width:390,height:844});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await expect(preview).toBeVisible();
  await page.screenshot({path:info.outputPath('bideocart-actual-mobile.png'),fullPage:true});
});

test('only the new Studio is exposed on the home screen', async ({page})=>{
  const requests: string[] = [];
  page.on('request', request=>requests.push(new URL(request.url()).pathname));
  await page.goto('/');
  const studio = page.getByRole('region',{name:'Bideocart dialogue studio'});
  await expect(studio).toBeVisible();
  await studio.getByRole('button',{name:'Load Hindi example',exact:true}).click();
  await expect(studio.getByRole('heading',{name:'The veranda'})).toBeVisible();
  await expect(page.getByText('Legacy JSON renderer',{exact:true})).toHaveCount(0);
  await expect(page.getByText('Character workshop',{exact:true})).toHaveCount(0);
  expect(requests.filter(path=>/\/(character|studio|story)\.js$|\/story\.css$/.test(path))).toEqual([]);
});
