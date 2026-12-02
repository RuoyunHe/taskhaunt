import { expect, test } from '@playwright/test'

test('a first real task gets its own spirit, focus and persisted identity', async ({page}) => {
  // My room is where the app opens. The demo is never the starting point.
  await page.goto('/')
  await expect(page.locator('.app-shell')).toHaveAttribute('data-room', 'personal')
  const form = page.getByRole('form', {name: 'Your first task'})
  const title = form.getByRole('textbox', {name: 'What will you do today?'})
  await expect(form.getByRole('button', {name: 'Add & meet my spirit'})).toBeDisabled()
  await form.getByRole('radio', {name: 'Window seat'}).check()
  await expect(form).toContainText('Two little notes')
  await title.fill('Write a note to Sam')
  await title.press('Enter')
  const ghost = page.getByRole('button', {name: 'Find task · Write a note to Sam'})
  await expect(ghost).toBeFocused()
  const id = await ghost.locator('..').getAttribute('data-task-id')
  expect(id).toBeTruthy()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await expect(page.locator('[data-entry="' + id + '"]')).toHaveAttribute('data-category', 'letters')
  await page.reload()
  await expect(page.locator('[data-task-id="' + id + '"]')).toHaveCount(1)
  await expect(form).toHaveCount(0)
  await page.getByRole('button', {name: 'Complete Write a note to Sam'}).click()
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await expect(form).toHaveCount(0)
})

test.describe('initial language', () => {
  test.use({locale:'zh-SG'})
  test('opens in Chinese and remembers an explicit switch to English', async ({page}) => {
    await page.goto('/?room=personal')
    await expect(page.getByRole('form',{name:'第一件任务'})).toBeVisible()
    await page.getByRole('button',{name:'Switch to English'}).click()
    await page.reload()
    await expect(page.getByRole('form',{name:'Your first task'})).toBeVisible()
  })
})

test('mobile Chinese first-task flow brings the saved ghost into the viewport', async ({page}) => {
  await page.setViewportSize({width: 360, height: 640})
  await page.emulateMedia({reducedMotion: 'reduce'})
  await page.goto('/?room=personal')
  await page.getByRole('button', {name: 'Switch to Chinese'}).click()
  const form = page.getByRole('form', {name: '第一件任务'})
  await form.getByRole('textbox', {name: '今天想完成哪件事？'}).fill('把相机照片备份到硬盘')
  await form.getByRole('radio', {name: '储物箱'}).check()
  await expect(form).toContainText('两把钥匙')
  await form.getByRole('button', {name: '添加并见见幽灵'}).click()
  const spirit = page.getByRole('button', {name: '定位任务 · 把相机照片备份到硬盘'})
  await expect(spirit).toBeFocused()
  await expect(spirit).toBeInViewport({ratio: 1})
  await spirit.press('Enter')
  await expect(page.getByRole('group', {name: '把相机照片备份到硬盘'})).toBeFocused()
  await page.getByRole('button', {name: '在任务簿中打开'}).click()
  await expect(page.getByRole('button', {name: '选择 把相机照片备份到硬盘'})).toBeFocused()
})

test('a failed first save leaves the draft editable and retry creates one spirit', async ({page}) => {
  await page.goto('/?room=personal')
  const form = page.getByRole('form', {name: 'Your first task'})
  const field = form.getByRole('textbox')
  await field.fill('A real task')
  await page.evaluate(() => {
    const original = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function() {
      IDBObjectStore.prototype.put = original
      throw new DOMException('Simulated full disk', 'QuotaExceededError')
    }
  })
  const submit = form.getByRole('button', {name: 'Add & meet my spirit'})
  await submit.click()
  await expect(form.getByRole('alert')).toContainText('retry')
  await expect(field).toHaveValue('A real task')
  await expect(page.getByTestId('spirits-count')).toHaveText('0')
  await submit.click()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await expect(page.getByRole('button', {name: 'Find task · A real task'})).toBeFocused()
})

test('a task arriving from another tab preserves the first-task draft already being written', async ({page,context}) => {
  await page.goto('/?room=personal')
  const form = page.getByRole('form', {name: 'Your first task'})
  await form.getByRole('textbox').fill('Finish the handwritten letter')
  const second = await context.newPage()
  await second.goto('/?room=personal')
  const other = second.getByRole('form', {name: 'Your first task'})
  await other.getByRole('textbox').fill('Read the first chapter')
  await other.getByRole('button', {name: 'Add & meet my spirit'}).click()
  await expect(page.getByTestId('spirits-count')).toHaveText('1')
  await expect(form.getByRole('textbox')).toHaveValue('Finish the handwritten letter')
  await form.getByRole('button', {name: 'Add & meet my spirit'}).click()
  await expect(page.getByRole('button', {name: 'Find task · Finish the handwritten letter'})).toBeFocused()
  await expect(second.getByTestId('spirits-count')).toHaveText('2')
})
