import {expect, test, type Page} from '@playwright/test'
import {readFile} from 'node:fs/promises'

const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const anchor = (page:Page, title:string) => page.locator('.spirit-anchor[data-leaving="false"]').filter({has:button(page, 'Find task · '+title)})
const body = (page:Page, title:string) => anchor(page, title).locator('.ghost-body')
const imageOf = (page:Page, title:string) => body(page, title).locator('image').getAttribute('href')
const fileInput = (page:Page) => page.getByLabel('Spirit image file')

// Draws a test picture in the page and returns its PNG bytes. Opaque by default; `round` leaves
// transparent corners, like a drawn character.
async function picture(page:Page, colour:string, {round = false, width = 120, height = 90} = {}) {
  const bytes = await page.evaluate(async ({colour, round, width, height}) => {
    const canvas = new OffscreenCanvas(width, height), ctx = canvas.getContext('2d')!
    ctx.fillStyle = colour
    if (round) { ctx.beginPath(); ctx.ellipse(width / 2, height / 2, width / 2.4, height / 2.4, 0, 0, Math.PI * 2); ctx.fill() }
    else ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = '#fff'
    ctx.fillRect(width * .2, height * .3, width * .15, height * .15)
    const blob = await canvas.convertToBlob({type:'image/png'})
    return [...new Uint8Array(await blob.arrayBuffer())]
  }, {colour, round, width, height})
  return Buffer.from(bytes)
}
async function addTask(page:Page, title:string) {
  await button(page, 'Add a task').click()
  await page.getByLabel('Task name').fill(title)
  await button(page, 'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}
async function edit(page:Page, title:string) {
  const row = button(page, 'Select '+title)
  if (await row.getAttribute('aria-pressed') !== 'true') await row.click()
  await page.locator('.entry.chosen').getByRole('button', {name:'Edit'}).click()
  await expect(page.getByRole('dialog', {name:'Edit task'})).toBeVisible()
}
async function upload(page:Page, name:string, mimeType:string, buffer:Buffer) {
  await fileInput(page).setInputFiles({name, mimeType, buffer})
}
/** Saves the task form and waits for the save to finish. The form closes only once My room has stored the task. */
async function saveTask(page:Page) {
  await button(page, 'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
}

test.beforeEach(async ({page}) => {
  await page.goto('/')
  await addTask(page, 'Feed the cat')
})

test('an uploaded image becomes the spirit in the room and on its card, and the spirit still answers', async ({page}) => {
  await edit(page, 'Feed the cat')
  const field = page.getByRole('group', {name:'Spirit image'})
  await expect(field).toContainText('It wears its corner’s costume.')
  await expect(field.getByRole('button', {name:'Use the default spirit'})).toHaveCount(0)
  await upload(page, 'cat.png', 'image/png', await picture(page, '#d9822b'))
  await expect(field).toContainText('New image ready. Save the task to keep it.')
  await expect(field.locator('.spirit-image-preview image')).toHaveAttribute('href', /^data:image\/(webp|png);base64,/)
  await button(page, 'Save task').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // In the room: the image replaces the costume, and the corner's belongings stay.
  const href = await imageOf(page, 'Feed the cat')
  expect(href).toMatch(/^data:image\/webp;base64,/)
  expect(href!.length).toBeLessThan(400_000)
  await expect(body(page, 'Feed the cat').locator('use')).toHaveCount(0)
  await expect(anchor(page, 'Feed the cat').locator('.keepsake')).toHaveCount(2)
  await expect(button(page, 'Find task · Feed the cat')).toHaveAccessibleDescription('It wears the image you chose, with two loose pages beside it.')
  // Tapping it still greets you and opens its card, which shows the same image.
  await button(page, 'Find task · Feed the cat').click()
  await expect(anchor(page, 'Feed the cat')).toHaveAttribute('data-greeting', 'true')
  const card = page.locator('.spirit-card')
  await expect(card.locator('.spirit-card-portrait image')).toHaveAttribute('href', href!)
  await expect(page.getByRole('complementary', {name:'Spirit notes'}).locator('.specimen image')).toHaveAttribute('href', href!)
  // Focus, Tomorrow, the farewell and Undo all keep it.
  await card.getByRole('button', {name:'Focus for 5 min'}).click()
  await expect(page.getByRole('region', {name:'Focus candle'})).toContainText('Feed the cat')
  await button(page, 'End session').click()
  await button(page, 'Tomorrow').click()
  await expect(page.locator('.ledger-tabs')).toContainText(/Upcoming\s*1/)
  expect(await imageOf(page, 'Feed the cat')).toBe(href)
  await page.getByRole('button', {name:/^Upcoming/}).click()
  await button(page, 'Complete Feed the cat').click()
  await expect(page.locator('.is-leaving .ghost-wave image')).toHaveAttribute('href', href!)
  await button(page, 'Undo').click()
  expect(await imageOf(page, 'Feed the cat')).toBe(href)
  await page.reload()
  expect(await imageOf(page, 'Feed the cat')).toBe(href)
})

test('the image can be replaced or the default spirit restored, and right-hand spirits are not mirrored', async ({page}) => {
  await addTask(page, 'Brush the dog')
  await expect(anchor(page, 'Brush the dog')).toHaveClass(/right-spirit/)
  await edit(page, 'Brush the dog')
  await upload(page, 'dog.png', 'image/png', await picture(page, '#3b7dd8', {round:true}))
  await expect(page.getByRole('group', {name:'Spirit image'})).toContainText('New image ready.')
  await saveTask(page)
  const image = body(page, 'Brush the dog').locator('image')
  await expect(image).toHaveAttribute('href', /^data:image\/webp;base64,/)
  const first = await imageOf(page, 'Brush the dog')
  // A mirrored photo would show its text backwards, so a right-hand spirit's image stays as it is.
  await expect(body(page, 'Brush the dog')).toHaveCSS('transform', 'none')

  await edit(page, 'Brush the dog')
  const field = page.getByRole('group', {name:'Spirit image'})
  await expect(field.getByRole('button', {name:'Replace image'})).toBeVisible()
  await upload(page, 'dog2.png', 'image/png', await picture(page, '#5aa05a'))
  await expect(field).toContainText('New image ready.')
  // Read the spirit only after the save has finished, or it may still show the first image.
  await saveTask(page)
  await expect(image).not.toHaveAttribute('href', first!)
  await expect(image).toHaveAttribute('href', /^data:image\/webp;base64,/)
  const second = await imageOf(page, 'Brush the dog')
  expect(second).not.toBe(first)
  await page.reload()
  expect(await imageOf(page, 'Brush the dog')).toBe(second)

  await edit(page, 'Brush the dog')
  await field.getByRole('button', {name:'Use the default spirit'}).click()
  await expect(field).toContainText('The default spirit is back.')
  await saveTask(page)
  await expect(body(page, 'Brush the dog').locator('image')).toHaveCount(0)
  await expect(body(page, 'Brush the dog').locator('use')).toHaveAttribute('href', /spirits\.svg#study/)
  // The other spirit was never affected.
  await expect(body(page, 'Feed the cat').locator('image')).toHaveCount(0)
})

test('room backups keep the image, so restoring brings it back', async ({page}) => {
  await edit(page, 'Feed the cat')
  await upload(page, 'cat.png', 'image/png', await picture(page, '#d9822b'))
  await expect(page.getByRole('group', {name:'Spirit image'})).toContainText('New image ready.')
  await saveTask(page)
  const href = await imageOf(page, 'Feed the cat')
  await button(page, 'Room backup').click()
  const download = page.waitForEvent('download')
  await button(page, 'Export JSON backup').click()
  const file = (await (await download).path())!
  const backup = JSON.parse(await readFile(file, 'utf8'))
  expect(backup.tasks[0].image).toBe(href)
  await button(page, 'Close / 关闭').click()
  // Change it, then restore the backup.
  await edit(page, 'Feed the cat')
  await page.getByRole('group', {name:'Spirit image'}).getByRole('button', {name:'Use the default spirit'}).click()
  await saveTask(page)
  await expect(body(page, 'Feed the cat').locator('image')).toHaveCount(0)
  await button(page, 'Room backup').click()
  await page.locator('input[type=file]').setInputFiles(file)
  await button(page, 'Replace and restore').click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  expect(await imageOf(page, 'Feed the cat')).toBe(href)
})

test('files that are not usable images are refused with a reason, and the task keeps its look', async ({page}) => {
  await edit(page, 'Feed the cat')
  const field = page.getByRole('group', {name:'Spirit image'})
  await upload(page, 'ghost.svg', 'image/svg+xml', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))
  await expect(field.getByRole('alert')).toHaveText('Choose a PNG, JPEG, WebP or GIF image.')
  await upload(page, 'broken.png', 'image/png', Buffer.from('this is not a picture'))
  await expect(field.getByRole('alert')).toHaveText('This image couldn’t be read. Try another file.')
  await upload(page, 'huge.png', 'image/png', Buffer.alloc(16 * 1024 * 1024))
  await expect(field.getByRole('alert')).toHaveText('That image is larger than 15 MB. Choose a smaller one.')
  await saveTask(page)
  await expect(body(page, 'Feed the cat').locator('use')).toHaveCount(1)
  await expect(body(page, 'Feed the cat').locator('image')).toHaveCount(0)
})

test('a new task can start with an image, chosen by keyboard', async ({page}) => {
  await button(page, 'Add a task').click()
  await page.getByLabel('Task name').fill('Water the fern')
  const upload = page.getByRole('group', {name:'Spirit image'}).getByRole('button', {name:'Upload image'})
  await upload.focus()
  const chooser = page.waitForEvent('filechooser')
  await page.keyboard.press('Enter')
  await (await chooser).setFiles({name:'fern.png', mimeType:'image/png', buffer:await picture(page, '#4f9a55', {round:true})})
  await expect(page.getByRole('group', {name:'Spirit image'})).toContainText('New image ready.')
  await saveTask(page)
  expect(await imageOf(page, 'Water the fern')).toMatch(/^data:image\/webp;base64,/)
})
