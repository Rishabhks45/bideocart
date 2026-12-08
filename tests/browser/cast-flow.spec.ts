import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

function tone() {
  const rate=8000, count=rate/2, b=Buffer.alloc(44+count*2);
  b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
  b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
  b.writeUInt32LE(rate,24); b.writeUInt32LE(rate*2,28); b.writeUInt16LE(2,32);
  b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(count*2,40);
  for(let i=0;i<count;i++)b.writeInt16LE(Math.round(2700*Math.sin(i*2*Math.PI*220/rate)),44+i*2);
  return b;
}

test('cast prompt auto-splits dialogue, picks account voices, auditions, and resumes timeline generation',async({page})=>{
  const posts: Array<{voiceId:string,text:string}>=[];
  const sample=tone();
  await page.route('**/api/voice/status',route=>route.fulfill({json:{providers:{elevenlabs:true,openai:false},saved:{elevenlabs:true,openai:false}}}));
  await page.route('**/api/voice/catalog',route=>route.fulfill({json:{voices:[
    {voiceId:'narrator-voice',name:'Narrator Voice'},
    {voiceId:'female-voice',name:'Female Voice',gender:'female'},
    {voiceId:'male-voice',name:'Male Voice',gender:'male'},
    {voiceId:'alternate',name:'Alternate Voice',gender:'female'},
  ]}}));
  let rejected=false;
  await page.route('**/api/voice/line',route=>{
    const info=route.request().postDataJSON();
    posts.push(info);
    if (info.voiceId==='male-voice' && !rejected) {
      rejected=true;
      return route.fulfill({status:429,json:{error:'Voice rate limit reached.'}});
    }
    return route.fulfill({contentType:'audio/wav',body:sample});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Add story',exact:true}).click();
  await page.getByLabel('Paste your script').fill(
    '# Characters\nStoryteller: narrator\nSudha: builtin:sudha | Rose sari\nChander: builtin:chander | Ivory kurta\n# Story\n# Scene 1: New scene\nStoryteller: फिर शाम हुई।\nSudha: चंदर, सुनो।\nChander: हाँ, बोलो।'
  );
  await expect(page.getByText('1 scene(s) · 3 speaker(s) · 3 line(s)',{exact:true})).toBeVisible();
  expect(posts).toHaveLength(0);
  await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
  const sudha=page.getByLabel('ElevenLabs voice for Sudha');
  await expect(sudha).toHaveValue('female-voice');
  await expect(page.getByLabel('ElevenLabs voice for Chander')).toHaveValue('male-voice');
  await expect(page.getByLabel('ElevenLabs voice for Storyteller')).toHaveValue('narrator-voice');
  await expect(page.getByLabel('Character design for Storyteller')).toHaveCount(0);
  await sudha.selectOption('alternate');
  await page.getByRole('button',{name:'Test voice for Sudha',exact:true}).click();
  await expect(page.getByLabel('Voice audition audio')).toHaveAttribute('src',/^blob:/);
  expect(posts.map(x=>x.voiceId)).toEqual(['alternate']);
  const generate=page.getByRole('button',{name:'Generate All Voices',exact:true});
  await generate.click();
  await expect(page.getByText(/Stopped after 2 of 3 new clips/)).toBeVisible();
  await generate.click();
  await expect(page.getByText('1 voice clip(s) placed in the timeline.',{exact:true})).toBeVisible();
  expect(posts.map(x=>x.voiceId)).toEqual(['alternate','narrator-voice','alternate','male-voice','male-voice']);
  expect(posts[2].text).toBe('चंदर, सुनो।');
  await page.getByRole('button',{name:'Studio',exact:true}).click();
  const timeline=page.getByRole('region',{name:'Scene timeline'});
  await expect(timeline.getByTestId('timeline-summary')).toHaveText('Scene duration: 1.80 s');
  for (const name of ['Narrator','Sudha','Chander'])
    await expect(timeline.locator('.bc-track').filter({has:page.getByText(name,{exact:true})}).locator('.bc-clip')).toHaveCount(1);
  const stage=page.getByRole('region',{name:'Scene preview'}).locator('.veranda-stage');
  await expect(stage.locator('[data-mouth]')).toHaveCount(2);
  await page.getByRole('button',{name:'Play timeline',exact:true}).click();
  await expect(stage).toHaveAttribute('data-active-actor','speaker-2');
});

test('exports different actor layouts and a narrator-only scene as one vertical MP4', async({page},info)=>{
  test.setTimeout(75_000);
  const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN;
  test.skip(!origin,'Run against the local MP4 server and FFmpeg.');
  const sample=tone();
  await page.route('**/api/voice/line',route=>route.fulfill({contentType:'audio/wav',body:sample}));
  await page.goto(origin!);
  await page.getByRole('button',{name:'Add story',exact:true}).click();
  await page.getByLabel('Paste your script').fill(
    '# Characters\nStoryteller: narrator\nSudha: builtin:sudha\n# Story\n# Scene 1: First voice\nSudha: नमस्ते।\n# Scene 2: Ending narration\nStoryteller: कहानी यहीं रुकी।'
  );
  await expect(page.getByText('2 scene(s) · 2 speaker(s) · 2 line(s)',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
  for(const name of ['Storyteller','Sudha']){
    const field=page.getByLabel('Voice ID for '+name);
    await field.fill('fixture-'+name); await field.blur();
  }
  await page.getByRole('button',{name:'Generate All Voices',exact:true}).click();
  await expect(page.getByText('2 voice clip(s) placed in the timeline.',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Studio',exact:true}).click();
  const stage=page.getByRole('region',{name:'Scene preview'}).locator('.veranda-stage');
  await expect(stage.locator('[data-mouth]')).toHaveCount(1);
  await page.getByRole('button',{name:'Mark scene reviewed',exact:true}).click();
  await page.getByRole('button',{name:/Ending narration/}).click();
  await expect(stage.locator('[data-mouth]')).toHaveCount(0);
  await page.getByRole('button',{name:'Mark scene reviewed',exact:true}).click();
  await page.getByRole('button',{name:'Export',exact:true}).click();
  await page.getByRole('button',{name:'Render full project',exact:true}).click();
  const link=page.getByRole('link',{name:'Download full MP4',exact:true});
  await expect(link).toBeVisible({timeout:45000});
  const download=page.waitForEvent('download');
  await link.click();
  const path=info.outputPath('narrator-cut.mp4');
  await (await download).saveAs(path);
  const movie=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
  expect(movie.streams.find((stream:{codec_type:string})=>stream.codec_type==='video')).toMatchObject({width:720,height:1280});
  expect(movie.streams.find((stream:{codec_type:string})=>stream.codec_type==='audio')).toMatchObject({codec_name:'aac'});
  expect(Number(movie.format.duration)).toBeGreaterThan(1);
});

test('saving an ElevenLabs key loads the dropdown without a second action and keeps existing assignments', async({page})=>{
  let reads=0, saves=0;
  await page.route('**/api/voice/status',route=>route.fulfill({json:{
    providers:{elevenlabs:false,openai:false},saved:{elevenlabs:false,openai:false},
  }}));
  await page.route('**/api/voice/settings',route=>{
    expect(route.request().postDataJSON()).toMatchObject({provider:'elevenlabs',action:'save'});
    saves++;
    return route.fulfill({json:{providers:{elevenlabs:true,openai:false},saved:{elevenlabs:true,openai:false}}});
  });
  await page.route('**/api/voice/catalog',route=>{
    expect(saves).toBe(1);
    reads++;
    return route.fulfill({json:{voices:[
      {voiceId:'chosen-sudha',name:'Chosen Sudha',gender:'female'},
      {voiceId:'cast-chander',name:'Chander voice',gender:'male'},
      {voiceId:'cast-narrator',name:'Narrator voice'},
    ]}});
  });
  await page.goto('/');
  await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
  await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
  const assigned=page.getByLabel('Voice ID for Sudha');
  await assigned.fill('chosen-sudha');
  await assigned.blur();
  const key=page.getByLabel('ElevenLabs API key',{exact:true});
  await key.fill('fixture-eleven-key');
  expect(reads).toBe(0);
  await page.getByRole('button',{name:'Save ElevenLabs key',exact:true}).click();
  await expect(page.getByLabel('ElevenLabs voice for Sudha')).toHaveValue('chosen-sudha');
  await expect(page.getByLabel('ElevenLabs voice for Chander')).toHaveValue('cast-chander');
  await expect(page.getByLabel('ElevenLabs voice for Storyteller')).toHaveValue('cast-narrator');
  await expect(key).toHaveValue('');
  expect(reads).toBe(1);
});

test('a refused voice catalogue leaves the key saved and explains how to retry', async({page})=>{
  await page.route('**/api/voice/status',route=>route.fulfill({json:{
    providers:{elevenlabs:false,openai:false},saved:{elevenlabs:false,openai:false},
  }}));
  await page.route('**/api/voice/settings',route=>route.fulfill({json:{
    providers:{elevenlabs:true,openai:false},saved:{elevenlabs:true,openai:false},
  }}));
  await page.route('**/api/voice/catalog',route=>route.fulfill({status:403,json:{error:'Catalogue permission denied.'}}));
  await page.goto('/');
  await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
  await page.getByLabel('ElevenLabs API key',{exact:true}).fill('fixture-eleven-key');
  await page.getByRole('button',{name:'Save ElevenLabs key',exact:true}).click();
  await expect(page.getByText('ElevenLabs key saved.',{exact:true})).toBeVisible();
  await expect(page.getByRole('alert')).toContainText('Catalogue permission denied.');
  await expect(page.getByRole('button',{name:'Refresh ElevenLabs voices'})).toBeEnabled();
});
