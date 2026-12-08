import { expect, test } from '@playwright/test';
function wave() {
    const rate=8000, count=rate*2;
    const b=Buffer.alloc(44+count*2);
    b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
    b.writeUInt32LE(rate,24); b.writeUInt32LE(rate*2,28);
    b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(count*2,40);
    for(let i=0;i<count;i++) b.writeInt16LE(Math.round(3000*Math.sin(i*2*Math.PI*220/rate)),44+i*2);
    return b;
}
test('maps three voices, plays without recharging, and regenerates only the selected line',async({page})=>{
    const calls: Array<{voiceId:string,text:string}>=[]; const audio=wave();
    await page.route('**/api/voice/test', route=>route.fulfill({json:{connected:true}}));
    await page.route('**/api/voice/line', async route=>{
        calls.push(route.request().postDataJSON());
        await route.fulfill({contentType:'audio/wav',body:audio});
    });
    await page.goto('/');
    await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    await page.getByRole('button',{name:'Test ElevenLabs connection'}).click();
    await expect(page.getByText('ElevenLabs connected.',{exact:true})).toBeVisible();
    for(const [i,name] of ['Storyteller','Sudha','Chander'].entries()) {
        const field=page.getByLabel('Voice ID for '+name);
        await field.fill('voice-'+i); await field.blur();
    }
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    for(const line of [2,3,4]) {
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    expect(calls.map(x=>x.voiceId)).toEqual(['voice-0','voice-1','voice-2']);
    expect(calls[1].text).toMatch(/चंदर/);
    await page.getByRole('button',{name:'Play line 3',exact:true}).click();
    await expect.poll(()=>page.locator('audio').first().evaluate((a:HTMLAudioElement)=>a.currentTime)).toBeGreaterThan(0);
    expect(calls).toHaveLength(3);
    await page.getByRole('button',{name:'Regenerate line 3',exact:true}).click();
    await expect(page.getByText('Line 3 is ready to play.',{exact:true})).toBeVisible();
    expect(calls.map(x=>x.voiceId)).toEqual(['voice-0','voice-1','voice-2','voice-1']);
    await expect(page.getByRole('button',{name:'Play line 2',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    const field=page.getByLabel('Voice ID for Sudha');
    await field.fill('voice-new'); await field.blur();
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    await expect(page.getByRole('button',{name:'Play line 3',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Play line 4',exact:true})).toBeEnabled();
});

test('scene timeline schedules actual audio into separate lanes without more API calls',async({page})=>{
    await page.addInitScript(() => {
        const start = AudioBufferSourceNode.prototype.start;
        AudioBufferSourceNode.prototype.start = function(when = 0, offset = 0, duration?: number) {
            const target = document.documentElement;
            const captured = JSON.parse(target.dataset.scheduled ?? '[]');
            captured.push([when, this.buffer?.duration]);
            target.dataset.scheduled = JSON.stringify(captured);
            if (duration === undefined) return start.call(this,when,offset);
            return start.call(this,when,offset,duration);
        };
    });
    let requests=0;
    const audio=wave();
    await page.route('**/api/voice/line', route=>{ requests++; return route.fulfill({contentType:'audio/wav',body:audio}); });
    await page.goto('/');
    await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    const timeline=page.getByRole('region',{name:'Scene timeline'});
    await expect(timeline.getByTestId('timeline-summary')).toContainText('3 line(s) awaiting audio');
    await expect(page.getByRole('button',{name:'Play timeline'})).toBeDisabled();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    for(const [i,name] of ['Storyteller','Sudha','Chander'].entries()) {
        const field=page.getByLabel('Voice ID for '+name);
        await field.fill('voice-'+i); await field.blur();
    }
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    for(const line of [2,3,4]) {
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    await expect(timeline.getByTestId('timeline-summary')).toHaveText('Scene duration: 6.30 s');
    await page.getByRole('button',{name:'Timing details'}).click();
    await expect(timeline.getByRole('row',{name:/Storyteller/})).toContainText('Narrator');
    await expect(timeline.getByRole('row',{name:/Sudha/})).toContainText('2.15 s');
    await expect(timeline.getByRole('row',{name:/Chander/})).toContainText('4.30 s');
    await page.getByRole('button',{name:'Play timeline'}).click();
    const progress = page.getByRole('progressbar',{name:'Timeline playback progress'});
    await expect.poll(()=>progress.evaluate(p=>(p as HTMLProgressElement).value)).toBeGreaterThan(0);
    const scheduled = await page.locator('html').getAttribute('data-scheduled');
    expect(scheduled).not.toBeNull();
    const starts = JSON.parse(scheduled!);
    expect(starts).toHaveLength(3);
    expect(starts.map((a:number[])=>a[1])).toEqual([2,2,2]);
    expect(starts[1][0] - starts[0][0]).toBeCloseTo(2.15);
    expect(starts[2][0] - starts[0][0]).toBeCloseTo(4.30);
    expect(requests).toBe(3);
    await page.getByRole('button',{name:'Stop timeline'}).click();
    await expect.poll(()=>progress.evaluate(p=>(p as HTMLProgressElement).value)).toBe(0);
});

test('vertical illustrated stage only opens the currently speaking character mouth',async({page},info)=>{
    const sample=wave();
    await page.route('**/api/voice/line', route=>route.fulfill({contentType:'audio/wav',body:sample}));
    await page.goto('/');
    await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    const stage=page.locator('.veranda-stage');
    const sudha=stage.locator('[data-mouth=sudha]');
    const chander=stage.locator('[data-mouth=chander]');
    await expect(stage).toBeVisible();
    const bounds=await stage.boundingBox();
    expect(bounds!.width/bounds!.height).toBeCloseTo(9/16,2);
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    for(const [i,name] of ['Storyteller','Sudha','Chander'].entries()) {
        const field=page.getByLabel('Voice ID for '+name);
        await field.fill('voice-'+i); await field.blur();
    }
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    for(const line of [2,3,4]) {
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    const timeline=page.getByRole('region',{name:'Scene timeline'});
    await page.getByRole('button',{name:'Play timeline'}).click();
    const progress=page.getByRole('progressbar',{name:'Timeline playback progress'});
    await expect.poll(()=>progress.evaluate(p=>(p as HTMLProgressElement).value)).toBeGreaterThan(.1);
    await expect(stage).toHaveAttribute('data-active-actor','none');
    await expect(sudha).toHaveAttribute('data-open','false');
    await expect(chander).toHaveAttribute('data-open','false');
    await expect(stage).toHaveAttribute('data-active-actor','sudha');
    await expect(sudha).toHaveAttribute('data-open','true');
    await expect(chander).toHaveAttribute('data-open','false');
    await stage.screenshot({path:info.outputPath('veranda-preview.png')});
    await expect(stage).toHaveAttribute('data-active-actor','chander');
    await expect(sudha).toHaveAttribute('data-open','false');
    await expect(chander).toHaveAttribute('data-open','true');
    await page.getByRole('button',{name:'Stop timeline'}).click();
    await expect(stage).toHaveAttribute('data-active-actor','none');
    await expect(chander).toHaveAttribute('data-open','false');
});

test('mixes OpenAI and ElevenLabs, and reopens an OpenAI take and voice preset', async ({page})=>{
    const calls: Array<{voiceId:string, text:string, provider?:string}> = [];
    const audio = wave();
    await page.route('**/api/voice/test/openai', route=>route.fulfill({json:{connected:true}}));
    await page.route('**/api/voice/line', route=>{
        calls.push(route.request().postDataJSON());
        return route.fulfill({contentType:'audio/wav',body:audio});
    });
    await page.goto('/');
    await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
    const cast = page.getByRole('button',{name:'Cast & Voices',exact:true});
    const studio = page.getByRole('button',{name:'Studio',exact:true});
    const projects = page.getByRole('button',{name:'Projects',exact:true});
    await cast.click();
    await page.getByRole('button',{name:'Test OpenAI connection'}).click();
    await expect(page.getByText('OpenAI connected.',{exact:true})).toBeVisible();
    const narrator = page.getByLabel('Voice ID for Storyteller');
    await narrator.fill('existing-narrator'); await narrator.blur();
    await page.getByLabel('Voice provider for Sudha').selectOption('openai');
    await page.getByLabel('OpenAI voice for Sudha').selectOption('coral');
    await studio.click();
    for (const line of [2,3]) {
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    expect(calls[0]).toMatchObject({voiceId:'existing-narrator'});
    expect(calls[0].provider).toBeUndefined();
    expect(calls[1]).toMatchObject({provider:'openai',voiceId:'coral'});
    expect(calls[1].text).toContain('चंदर');
    await projects.click();
    await page.getByLabel('Project name',{exact:true}).fill('Mixed voices');
    await page.getByRole('button',{name:'Save project',exact:true}).click();
    await expect(page.getByLabel('Saved project',{exact:true}).locator('option').filter({hasText:'Mixed voices'})).toHaveCount(1);
    await page.reload();
    await projects.click();
    await page.getByLabel('Saved project',{exact:true}).selectOption('Mixed voices');
    await page.getByRole('button',{name:'Open project',exact:true}).click();
    await expect(page.getByRole('button',{name:'Play line 3',exact:true})).toBeEnabled();
    await cast.click();
    await expect(page.getByLabel('Voice provider for Sudha')).toHaveValue('openai');
    await expect(page.getByLabel('OpenAI voice for Sudha')).toHaveValue('coral');
    await page.getByLabel('OpenAI voice for Sudha').selectOption('marin');
    await studio.click();
    await expect(page.getByRole('button',{name:'Play line 3',exact:true})).toBeDisabled();
    await expect(page.getByRole('button',{name:'Play line 2',exact:true})).toBeEnabled();
});

test('saves and removes a key with the real local bridge, without echoing the secret', async ({page})=>{
    const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN;
    test.skip(!origin,'Run against the published loopback studio with disposable voice settings.');
    await page.goto(origin!);
    const cast=page.getByRole('button',{name:'Cast & Voices',exact:true});
    await cast.click();
    const key=page.getByLabel('OpenAI API key',{exact:true});
    await expect(key).toHaveAttribute('type','password');
    const sample='fixture-key-for-local-storage';
    await key.fill(sample);
    const saving=page.waitForResponse(r=>r.url().endsWith('/api/voice/settings') && r.request().method()==='POST');
    await page.getByRole('button',{name:'Save OpenAI key',exact:true}).click();
    const response=await saving;
    expect(response.ok()).toBe(true);
    expect(await response.text()).not.toContain(sample);
    await expect(key).toHaveValue('');
    await expect(page.getByText(/OpenAI key saved/)).toBeVisible();
    await page.reload();
    await cast.click();
    await expect(key).toHaveValue('');
    await page.getByRole('button',{name:'Remove saved OpenAI key',exact:true}).click();
    await expect(page.getByText('OpenAI saved key removed.',{exact:true})).toBeVisible();
    await expect(page.getByRole('button',{name:'Remove saved OpenAI key',exact:true})).toHaveCount(0);
});
