import { expect, test } from '@playwright/test';
import { execFileSync } from 'node:child_process';

function cue(frequency:number) {
    const rate=8000, count=rate*5;
    const b=Buffer.alloc(44+count*2);
    b.write('RIFF'); b.writeUInt32LE(b.length-8,4); b.write('WAVEfmt ',8);
    b.writeUInt32LE(16,16); b.writeUInt16LE(1,20); b.writeUInt16LE(1,22);
    b.writeUInt32LE(rate,24); b.writeUInt32LE(rate*2,28);
    b.writeUInt16LE(2,32); b.writeUInt16LE(16,34); b.write('data',36); b.writeUInt32LE(count*2,40);
    for(let i=0;i<count;i++) b.writeInt16LE(Math.round(6500*Math.sin(i*2*Math.PI*frequency/rate)),44+i*2);
    return b;
}
test('export records the stage and its timed cues in a playable vertical MP4',async({page},info)=>{
    test.setTimeout(95000);
    const origin=process.env.BIDEOCART_EXPORT_TEST_ORIGIN;
    test.skip(!origin,'Start the published loopback studio with FFmpeg for the real encoder check.');
    let calls=0;
    await page.route('**/api/voice/line',route=> route.fulfill({contentType:'audio/wav',body:cue([220,330,440][calls++])}));
    await page.goto(origin!);
    await page.getByRole('button',{name:'Load Hindi example',exact:true}).click();
    await page.getByRole('button',{name:'Export',exact:true}).click();
    const button=page.getByRole('button',{name:'Export scene MP4'});
    await expect(button).toBeDisabled();
    await page.getByRole('button',{name:'Cast & Voices',exact:true}).click();
    for(const [i,name] of ['Storyteller','Sudha','Chander'].entries()){
        const field=page.getByLabel('Voice ID for '+name);await field.fill('voice-'+i);await field.blur();
    }
    await page.getByRole('button',{name:'Studio',exact:true}).click();
    for(const line of [2,3,4]){
        await page.getByRole('button',{name:'Generate line '+line,exact:true}).click();
        await expect(page.getByText('Line '+line+' is ready to play.',{exact:true})).toBeVisible();
    }
    await expect(page.getByTestId('timeline-summary')).toHaveText('Scene duration: 15.30 s');
    await page.getByRole('button',{name:'Export',exact:true}).click();
    const downloadPromise=page.waitForEvent('download',{timeout:80_000});
    const encode=page.waitForResponse(r=>r.url().endsWith('/api/render/scene-mp4'),{timeout:65_000});
    await button.click();
    const response=await encode;
    expect(response.status(),response.ok() ? '' : await response.text()).toBe(200);
    const file=await downloadPromise;
    expect(file.suggestedFilename()).toBe('bideocart-veranda-9x16.mp4');
    const path=info.outputPath(file.suggestedFilename());
    await file.saveAs(path);
    const probe=JSON.parse(execFileSync('ffprobe',['-v','error','-show_streams','-show_format','-of','json',path],{encoding:'utf8'}));
    const video=probe.streams.find((s:{codec_type:string})=>s.codec_type==='video');
    const audio=probe.streams.find((s:{codec_type:string})=>s.codec_type==='audio');
    expect([video.width,video.height,video.codec_name,audio.codec_name]).toEqual([720,1280,'h264','aac']);
    expect(Number(probe.format.duration)).toBeGreaterThan(15.2);
    expect(Number(probe.format.duration)).toBeLessThan(16.2);
    expect(calls).toBe(3);
    // Verify that each encoded cue retained its own frequency in sequence.
    const pcm=execFileSync('ffmpeg',['-v','error','-i',path,'-vn','-ac','1','-ar','8000','-f','s16le','-'],{maxBuffer:2_000_000});
    const frequency=(s:number)=>{
        let edges=0;
        for(let i=s*8000;i<(s+1)*8000-1;i++) if(pcm.readInt16LE(i*2)<=0 && pcm.readInt16LE(i*2+2)>0) edges++;
        return edges;
    };
    for(const [second,expected] of [[1,220],[6,330],[11,440]]) expect(Math.abs(frequency(second)-expected)).toBeLessThan(6);
    // Compare mouth-region frames; narrator should be neutral, each character should alter only their own region.
    function crop(second:number,x:number,y:number){
        return execFileSync('ffmpeg',['-v','error','-ss',String(second),'-i',path,'-frames:v','1','-vf',`crop=24:18:${x}:${y},format=gray`,'-f','rawvideo','-']);
    }
    const pixelDelta=(a:Buffer,b:Buffer)=>a.reduce((sum,value,i)=>sum+Math.abs(value-b[i]),0);
    const su=[1,6,11].map(t=>crop(t,262,648)), ch=[1,6,11].map(t=>crop(t,442,646));
    expect(pixelDelta(su[0],su[1])).toBeGreaterThan(pixelDelta(su[0],su[2])+1200);
    expect(pixelDelta(ch[0],ch[2])).toBeGreaterThan(pixelDelta(ch[0],ch[1])+1200);
});
