import {expect, test} from '@playwright/test';
import {execFileSync} from 'node:child_process';

function tone(freq:number) {
    const rate=24_000, samples=rate/2, b=Buffer.alloc(44+2*samples);
    b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
    b.writeUInt32LE(rate,24); b.writeUInt32LE(rate*2,28); b.writeUInt16LE(2,32);
    b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++) b.writeInt16LE(Math.round(4000*Math.sin(i*2*Math.PI*freq/rate)),44+i*2);
    return b;
}

test('downloads the separate voices together as an MP3 without scene reviews or a video render', async({page}, info) => {
    const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN;
    test.skip(!origin,'Run against the local Studio server with FFmpeg.');
    await page.route('**/api/voice/status',r=>r.fulfill({json:{providers:{elevenlabs:true,openai:false},saved:{elevenlabs:true,openai:false}}}));
    const voices=[{voiceId:'a',name:'Narrator'},{voiceId:'b',name:'Sudha',gender:'female'},{voiceId:'c',name:'Chander',gender:'male'}];
    await page.route('**/api/voice/catalog',r=>r.fulfill({json:{voices}}));
    const posts:string[]=[];
    await page.route('**/api/voice/line',r=>{
        const {voiceId}=r.request().postDataJSON();
        posts.push(voiceId);
        return r.fulfill({contentType:'audio/wav', body:tone({a:200,b:400,c:600}[voiceId as 'a'|'b'|'c'])});
    });
    const renderActions:string[]=[];
    page.on('request',req=>{if(req.url().includes('/api/render/')) renderActions.push(new URL(req.url()).pathname);});

    await page.goto(origin!);
    await page.getByRole('button',{name:'Add story',exact:true}).click();
    await page.getByLabel('Paste your script').fill('# Characters\nStoryteller: narrator\nSudha: builtin:sudha\nChander: builtin:chander\n# Story\n# Scene 1: Morning\nStoryteller: फिर सुबह हुई।\nSudha: चंदर, सुनो।\n# Scene 2: Answer\nChander: हाँ, कहो।');
    await expect(page.getByText('2 scene(s) · 3 speaker(s) · 3 line(s)',{exact:true})).toBeVisible();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    const button=page.getByRole('button',{name:'Download MP3',exact:true});
    await expect(button).toBeDisabled();
    await expect(page.getByLabel('ElevenLabs voice for Sudha')).toHaveValue('b');
    await page.getByRole('button',{name:'Generate All Voices',exact:true}).click();
    await expect(button).toBeEnabled();
    const pending=page.waitForEvent('download');
    await button.click();
    const download=await pending;
    expect(download.suggestedFilename()).toMatch(/-audio\.mp3$/);
    const dest=info.outputPath('voices.mp3');
    await download.saveAs(dest);
    expect(posts).toEqual(['a','b','c']);
    expect(renderActions).toEqual(['/api/render/project-mp3']);
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-of','json',dest],{encoding:'utf8'}));
    expect(probe.streams).toHaveLength(1);
    expect(probe.streams[0]).toMatchObject({codec_type:'audio',codec_name:'mp3'});
    const pcm=execFileSync('ffmpeg',['-v','error','-i',dest,'-f','s16le','-ar','24000','-ac','1','-']);
    const frequencyAt=(seconds:number)=>{
        let crossings=0,last=0;
        for(let i=0;i<4800;i++){
            const sample=pcm.readInt16LE(2*(Math.round(seconds*24000)+i));
            if(sample>0 && last<=0) crossings++;
            last=sample;
        }
        return crossings*5;
    };
    expect(Math.abs(frequencyAt(.15)-200)).toBeLessThanOrEqual(10);
    expect(Math.abs(frequencyAt(.8)-400)).toBeLessThanOrEqual(10);
    expect(Math.abs(frequencyAt(1.3)-600)).toBeLessThanOrEqual(10);
});
