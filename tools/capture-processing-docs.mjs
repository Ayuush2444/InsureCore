import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const requireFromFrontend=createRequire(new URL("../frontend/package.json",import.meta.url));
const {chromium}=requireFromFrontend("@playwright/test");
const browser=await chromium.launch();
try {
  const page=await browser.newPage({viewport:{width:1280,height:800}});
  await page.goto("http://localhost:12812/docs");
  await page.getByRole("heading",{name:/InsureCore Processing/}).waitFor({timeout:10000});
  await page.screenshot({path:fileURLToPath(new URL("../evidence/assessment-06-analytics/fastapi-swagger.png",import.meta.url)),fullPage:true});
}finally{
  await browser.close();
}
