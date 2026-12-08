import {expect, test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('four-step studio supports a local voice and a widescreen video', async ({page},info)=>{
    test.setTimeout(60_000);
    await page.addInitScript(()=>{
        class ObservedRecorder extends MediaRecorder {
            constructor(stream:MediaStream,options?:MediaRecorderOptions){
                super(stream,options);
                document.documentElement.dataset.exportAudio=String(stream.getAudioTracks().length);
            }
        }
        window.MediaRecorder=ObservedRecorder;
    });
    await page.goto('/');
    await page.getByText('Legacy JSON renderer',{exact:true}).click();
    await page.getByRole('button',{name:'Moonlit legend'}).click();
    await expect(page.getByRole('button',{name:'Moonlit legend'})).toHaveAttribute('aria-pressed','true');
    await page.getByRole('button',{name:'Next: Story'}).click();
    const path=new URL('./story-fixture.json',import.meta.url);
    const script=await readFile(path);
    await page.locator('input[accept=".json,application/json"]').setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:script});
    const stage=page.locator('#story-stage');
    await expect(stage).toHaveAttribute('data-scene-id','meet');
    await page.getByRole('button',{name:'Next: Voice'}).click();
    const hz=8000,samples=hz*3;
    const wav=Buffer.alloc(44+samples*2);
    wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
    wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(hz,24);wav.writeUInt32LE(hz*2,28);
    wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
    for(let i=0;i<samples;i++)wav.writeInt16LE(Math.round(4000*Math.sin(i*2*Math.PI*240/hz)),44+i*2);
    await page.locator('#voice-file').setInputFiles({name:'test-recording.wav',mimeType:'audio/wav',buffer:wav});
    await expect(page.locator('#voice-name')).toContainText('test-recording.wav');
    await page.getByRole('button',{name:'Play story',exact:true}).click();
    await expect(page.getByRole('button',{name:'Pause story',exact:true})).toBeEnabled();
    await page.getByRole('button',{name:'Pause story',exact:true}).click();
    await page.getByRole('button',{name:'Next: Download'}).click();
    await page.getByRole('button',{name:'16:9 YouTube'}).click();
    await expect(stage.locator('canvas')).toHaveAttribute('width','1280');
    await expect(stage.locator('canvas')).toHaveAttribute('height','720');
    await page.getByLabel('Quality').selectOption('1080');
    const videoPromise=page.waitForEvent('download',{timeout:20_000});
    await page.locator('#export-story').click();
    const video=await videoPromise;
    await video.saveAs(info.outputPath('voice-'+video.suggestedFilename()));
    await expect(page.locator('html')).toHaveAttribute('data-export-audio','1');
    await page.setViewportSize({width:390,height:844});
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await page.getByRole('button',{name:'3 Voice'}).click();
    await page.getByRole('button',{name:'Use no voice'}).click();
    await expect(page.locator('#voice-name')).toHaveCount(0);
});
