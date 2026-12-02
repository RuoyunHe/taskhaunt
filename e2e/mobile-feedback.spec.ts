import {expect, test, type Page} from '@playwright/test'

const button = (page:Page, name:string) => page.getByRole('button', {name, exact:true})
const keepsake = 'Back up the photos'

async function reachLastTask(page:Page) {
  await page.setViewportSize({width:360, height:640})
  await page.goto('/?room=demo')
  await button(page,'Eight tasks').click()
  const complete = button(page,'Complete '+keepsake)
  await complete.scrollIntoViewIfNeeded()
  await complete.evaluate(node => node.scrollIntoView({block:'center',behavior:'instant'}))
  await expect(page.locator('.spirit-anchor[data-task-id="sample-H"]')).not.toBeInViewport()
  return complete
}

test('the off-screen keeper settles at its task row and quick undo restores the same task',async({page}, info)=>{
  const complete=await reachLastTask(page)
  await complete.click()
  const farewell=page.locator('[data-farewell-entry="sample-H"]')
  await expect(farewell).toBeInViewport()
  await expect(farewell).toContainText(keepsake)
  await expect(farewell.locator('.ghost-body use')).toHaveAttribute('href', /#keepsakes$/)
  await expect(farewell.locator('.keepsake')).toHaveCount(2)
  await expect(page.getByTestId('spirits-count')).toHaveText('7')
  await info.attach('phone-farewell',{body:await page.screenshot(),contentType:'image/png'})
  await button(page,'Undo').click()
  await expect(farewell).toHaveCount(0)
  await expect(page.locator('[data-entry="sample-H"]')).toHaveCount(1)
  await expect(page.getByTestId('spirits-count')).toHaveText('8')
  await page.reload()
  await expect(page.locator('.spirit-anchor[data-task-id="sample-H"]')).toHaveCount(1)
})

test('reduced-motion users get the completed task and its still portrait', async({page})=>{
  await page.emulateMedia({reducedMotion:'reduce'})
  const complete=await reachLastTask(page)
  await complete.click()
  const farewell=page.locator('[data-farewell-entry="sample-H"]')
  await expect(farewell).toBeInViewport()
  await expect(farewell).toContainText('The keys come to rest.')
  await expect(farewell.locator('.ghost-body')).toHaveCSS('animation-name','none')
  await expect(farewell.locator('.prop-0')).toHaveCSS('animation-name','none')
  await expect(farewell).toHaveCount(0)
  await expect(button(page,'Undo')).toBeVisible()
})

test('failed phone saves leave the original ledger row and no departure', async({page})=>{
  const complete=await reachLastTask(page)
  await page.evaluate(()=>{
    IDBObjectStore.prototype.put=function(){throw new DOMException('Storage full','QuotaExceededError')}
  })
  await complete.click()
  await expect(page.getByRole('status')).toContainText('Could not save')
  await expect(page.locator('[data-farewell-entry]')).toHaveCount(0)
  await expect(complete).toBeVisible()
  await expect(page.getByTestId('spirits-count')).toHaveText('8')
})

test('a visible desk spirit keeps its farewell in the room', async({page})=>{
  await page.goto('/?room=demo')
  const spirit=page.locator('.spirit-anchor[data-task-id="sample-A"]')
  await expect(spirit).toBeInViewport({ratio:1})
  await button(page,'Complete Review machine learning').click()
  await expect(page.locator('.is-leaving[data-task-id="sample-A"]')).toBeVisible()
  await expect(page.locator('[data-farewell-entry="sample-A"]')).toHaveCount(0)
})

test('the enlarged room closes before focusing the task, and Escape returns to its opener',async({page})=>{
  await page.goto('/?room=demo')
  const opener=button(page,'Enlarge room')
  const dialog=page.getByRole('dialog',{name:'Enlarged room'})
  await opener.click()
  await expect(dialog).toBeVisible()
  await page.keyboard.press('Tab')
  expect(await dialog.evaluate(el=>el.contains(document.activeElement))).toBe(true)
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect(opener).toBeFocused()
  await opener.click()
  await dialog.getByRole('button',{name:'Find task · Organize lecture notes'}).click()
  // Its card opens inside the enlarged room. Opening the ledger closes the enlargement first.
  await expect(dialog.getByRole('group',{name:'Organize lecture notes'})).toBeVisible()
  await dialog.getByRole('button',{name:'Open in ledger'}).click()
  await expect(dialog).toHaveCount(0)
  const row=button(page,'Select Organize lecture notes')
  await expect(row).toBeFocused()
  await expect(row).toBeInViewport()
  await expect(page.locator('.spirit-anchor[data-task-id="sample-B"]')).toHaveClass(/is-selected/)
})
