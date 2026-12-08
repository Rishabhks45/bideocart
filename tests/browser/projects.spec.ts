import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

function wave() {
    const rate=8000, count=rate*.75;
    const b=Buffer.alloc(44+count*2);
    b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
    b.writeUInt32LE(rate,24); b.writeUInt32LE(rate*2,28);
    b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(count*2,40);
    for(let i=0;i<count;i++) b.writeInt16LE(Math.round(3500*Math.sin(i*2*Math.PI*325/rate)),44+i*2);
    return b;
}
test('saved clips and reviews reopen, then a full project joins two real scene renders', async ({page},info)=>{
    test.setTimeout(75_000);
    const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN;
    test.skip(!origin,'Run against the published loopback studio and FFmpeg.');
    const audio=wave(); let voiceCalls=0;
    await page.route('**/api/voice/line', route=>{voiceCalls++;return route.fulfill({contentType:'audio/wav',body:audio});});
    await page.goto(origin!);
    await page.getByRole('button',{name:'Add story'}).click();
    await page.getByLabel('Paste your script').fill('# Scene 1: Veranda\nStoryteller: पहली शाम।\nSudha: एक बात।\n# Scene 2: A later conversation\nChander: हाँ, बोलो।');
    await page.getByRole('button',{name:'Review scenes'}).click();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    for(const name of ['Storyteller','Sudha','Chander']){
        const field=page.getByLabel('Voice ID for '+name);await field.fill('voice-'+name);await field.blur();
    }
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    const render=page.getByRole('button',{name:'Render full project'});
    await page.getByRole('button',{name:'Export',exact:true}).click();
    await expect(render).toBeDisabled();
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    for(const line of [2,3]) {
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    await page.getByRole('button',{name:'Mark scene reviewed'}).click();
    await page.getByRole('button',{name:/A later conversation/}).click();
    await page.getByRole('button',{name:'Generate line 5',exact:true}).click();
    await expect(page.getByText('Line 5 is ready to play.',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Mark scene reviewed'}).click();
    await page.getByRole('button',{name:'Projects',exact:true}).click();
    await page.getByLabel('Project name').fill('Saved veranda');
    await page.getByRole('button',{name:'Save project'}).click();
    await expect(page.getByText('Saved “Saved veranda” in this browser.')).toBeVisible();
    await page.reload();
    await page.getByRole('button',{name:'Projects',exact:true}).click();
    await page.getByLabel('Saved project',{exact:true}).selectOption('Saved veranda');
    await page.getByRole('button',{name:'Open project'}).click();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    await expect(page.getByLabel('Voice ID for Sudha')).toHaveValue('voice-Sudha');
    await page.getByRole('button',{name:'Export',exact:true}).click();
    await expect(page.getByRole('region',{name:'Render queue'}).getByRole('listitem').filter({hasText:/· Reviewed$/})).toHaveCount(2);
    await expect(render).toBeEnabled();
    await render.click();
    const link=page.getByRole('link',{name:'Download full MP4'});
    await expect(link).toBeVisible({timeout:45000});
    const promised=page.waitForEvent('download');
    await link.click();const downloaded=await promised;
    const path=info.outputPath('bideocart-two-scenes.mp4');await downloaded.saveAs(path);
    const out=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
    expect(out.streams.find((s:{codec_type:string})=>s.codec_type==='video').width).toBe(720);
    expect(out.streams.find((s:{codec_type:string})=>s.codec_type==='audio').codec_name).toBe('aac');
    expect(Number(out.format.duration)).toBeGreaterThan(2.35);
    expect(voiceCalls).toBe(3);
    await page.getByRole('button',{name:'Clear completed job'}).click();
    await expect(link).toHaveCount(0);
});

test('saved projects can be deleted from the browser workspace', async ({ page }) => {
    await page.goto('/');
    await page.getByRole('button', { name: 'Load Hindi example', exact: true }).click();
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await page.getByLabel('Project name', { exact: true }).fill('Disposable project');
    await page.getByRole('button', { name: 'Save project', exact: true }).click();
    await expect(page.getByText('Saved “Disposable project” in this browser.')).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    const picker = page.getByLabel('Saved project', { exact: true });
    await picker.selectOption('Disposable project');
    await page.getByRole('button', { name: 'Delete project', exact: true }).click();
    await expect(page.getByText('Deleted “Disposable project” from this browser.')).toBeVisible();
    await expect(picker.locator('option').filter({ hasText: 'Disposable project' })).toHaveCount(0);
    await page.reload();
    await page.getByRole('button', { name: 'Projects', exact: true }).click();
    await expect(picker.locator('option').filter({ hasText: 'Disposable project' })).toHaveCount(0);
});
