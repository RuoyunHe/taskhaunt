import {defineConfig} from '@playwright/test'
const production=process.env.TASKHAUNT_PREVIEW==='1'
const port=production?4184:5184
const baseURL='http://127.0.0.1:'+port
export default defineConfig({
  testDir:'./e2e',retries:0,workers:2,timeout:35_000,
  use:{baseURL,viewport:{width:1360,height:900},
    channel:process.env.TASKHAUNT_BROWSER||undefined,
    trace:'retain-on-failure',screenshot:'only-on-failure'},
  webServer:{command:'npm run '+(production?'preview':'dev')+' -- --port '+port+' --strictPort',url:baseURL,reuseExistingServer:!process.env.CI}
})
