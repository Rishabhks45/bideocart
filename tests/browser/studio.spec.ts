import {test,expect} from '@playwright/test';
test('WASM studio loads, changes preset and pauses; captures desktop and mobile',async({page})=>{
 const errors:string[]=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('/');await page.getByText('Character workshop',{exact:true}).click();const stage=page.getByTestId('stage');
 await expect(stage.locator('svg')).toHaveAttribute('aria-label','krishna procedural character',{timeout:60000});
 await page.getByRole('button',{name:'Pause',exact:true}).click();
 const body=stage.locator('[data-rig="body"]');const a=await body.getAttribute('transform');await page.waitForTimeout(250);expect(await body.getAttribute('transform')).toBe(a);
 await page.screenshot({path:'test-results/krishna-desktop.png',fullPage:true});
 await page.locator('#preset').selectOption('shiva');await expect(stage.locator('svg')).toHaveAttribute('aria-label','shiva procedural character');
 await page.locator('#json').fill('{"skin":"invalid"}');await page.getByRole('button',{name:'Apply JSON'}).click();await expect(page.getByRole('alert')).toBeVisible();
 await page.locator('#json').fill('{"preset":"rama","motion":"gesture","skin":"#628fc2","cloth":"#dd9e42"}');await page.getByRole('button',{name:'Apply JSON'}).click();await expect(stage.locator('svg')).toHaveAttribute('aria-label','rama procedural character');
 await page.setViewportSize({width:390,height:844});await page.screenshot({path:'test-results/rama-mobile.png',fullPage:true});expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);expect(errors).toEqual([]);
});