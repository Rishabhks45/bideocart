import { expect, test } from '@playwright/test';

test('creates an illustrated prompt design, saves it, and reopens it after refresh', async ({ page }) => {
    await page.goto('/');
    const characters=page.getByRole('button',{name:/^Characters$|^Character Studio$/});
    await characters.click();
    const workshop=page.getByRole('region',{name:'Character Studio'});
    const library=workshop.getByLabel('Built-in and saved characters');
    await expect(library.getByRole('option',{name:'Sudha · Built-in'})).toHaveCount(1);
    await expect(library.getByRole('option',{name:'Chander · Built-in'})).toHaveCount(1);

    const save=workshop.getByRole('button',{name:'Save character',exact:true});
    await expect(save).toBeDisabled();
    await workshop.getByLabel('Character name').fill('Binati');
    await workshop.getByLabel('Look prompt').fill('Deep brown skin, black hair in a braid, forest green outfit.');
    await workshop.getByRole('button',{name:'Generate character',exact:true}).click();
    const portrait=workshop.getByRole('img',{name:'Illustrated character portrait: Binati'});
    await expect(portrait).toBeVisible();
    await expect(portrait.locator('path[fill="#275547"]')).toHaveCount(1);
    await save.click();
    await expect(workshop.getByRole('status')).toContainText('Saved Binati');

    await page.reload();
    await characters.click();
    await library.selectOption({label:'Binati'});
    await expect(portrait).toBeVisible();
    await expect(portrait.locator('path[fill="#275547"]')).toHaveCount(1);

    await page.getByRole('button',{name:'Add story',exact:true}).click();
    const intake=page.getByRole('region',{name:'Dialogue script intake'});
    await intake.getByLabel('Paste your script').fill([
        '# Characters',
        'Narrator: narrator',
        'Binati: saved:Binati',
        '# Story',
        '# Scene 1: A late visit',
        'Narrator: बिनती बरामदे में आई।',
        'Binati: नमस्ते!',
    ].join('\n'));
    await intake.getByRole('button',{name:'Review scenes',exact:true}).click();
    await intake.getByRole('button',{name:'Open studio',exact:true}).click();
    const preview=page.getByRole('region',{name:'Scene preview'});
    const scene=preview.getByRole('img',{name:'Vertical illustrated veranda with Binati',exact:true});
    await expect(scene).toBeVisible();
    await expect(scene.locator('path[fill="#275547"]')).toHaveCount(1);
    await expect(scene.locator('[data-mouth]')).toHaveCount(1);
});
