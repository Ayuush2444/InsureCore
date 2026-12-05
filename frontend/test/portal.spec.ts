import {test,expect,type Page} from "@playwright/test";
import {randomUUID} from "node:crypto";

const password=process.env.DEMO_PASSWORD??"";
const evidence="../evidence/assessment-01-frontend/";
async function signIn(page:Page,role:string){
  await page.goto("/");
  await page.getByLabel("Email address").fill(role+"@insurecore.test");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Sign in",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();
  await expect(page.getByText("Workspace shortcuts")).toBeVisible();
  await expect(page.locator(".metric").first()).toBeVisible();
}
for(const role of ["policyholder","agent","underwriter","claims","finance","admin"]){
  test(role+" workspace loads live data",async({page})=>{
    await signIn(page,role);
    await page.screenshot({path:evidence+role+"-dashboard.png",fullPage:true});
    if(role==="admin"){
      await page.getByRole("navigation").getByRole("button",{name:"Reports",exact:true}).click();
      await expect(page.getByRole("heading",{name:"Claims by status"})).toBeVisible();
      await page.screenshot({path:"../evidence/assessment-06-analytics/claims-report.png",fullPage:true});
    }
  });
}
test("register, request quote, and issue policy",async({page})=>{
  await page.goto("/");
  await page.screenshot({path:evidence+"login.png"});
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByLabel("Full name")).toBeVisible();
  await page.screenshot({path:evidence+"registration.png"});
  await page.getByLabel("Full name").fill("Browser Test Policyholder");
  await page.getByLabel("Email address").fill(randomUUID()+"@insurecore.test");
  await page.getByLabel("Password",{exact:true}).fill(password);
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Overview"})).toBeVisible();
  const nav=page.getByRole("navigation");
  await nav.getByRole("button",{name:"Products",exact:true}).click();
  await page.getByRole("button",{name:"View",exact:true}).first().click();
  await page.getByRole("button",{name:"Request quote",exact:true}).click();
  await page.screenshot({path:evidence+"quote-form.png"});
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByText("Request quote completed.")).toBeVisible();
  await nav.getByRole("button",{name:"Quotes",exact:true}).click();
  await page.getByRole("button",{name:"View",exact:true}).first().click();
  await page.getByRole("button",{name:"Issue policy",exact:true}).click();
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByText("Issue policy completed.")).toBeVisible();
  await nav.getByRole("button",{name:"Policies",exact:true}).click();
  await expect(page.getByText("Active",{exact:true})).toBeVisible();
  await page.screenshot({path:evidence+"issued-policy.png"});
  await nav.getByRole("button",{name:"Claims",exact:true}).click();
  await page.getByRole("button",{name:"Submit claim",exact:true}).click();
  await page.screenshot({path:evidence+"claim-form.png"});
});
test("mobile dashboard navigation",async({page})=>{
  await page.setViewportSize({width:390,height:844});
  await signIn(page,"policyholder");
  await page.getByRole("button",{name:"Toggle navigation"}).click();
  await page.getByRole("navigation").getByRole("button",{name:"Policies",exact:true}).click();
  await expect(page.getByRole("heading",{name:"Policies",exact:true})).toBeVisible();
  await expect(page.getByText("Active",{exact:true})).toBeVisible();
  await page.screenshot({path:evidence+"mobile-policies.png",fullPage:true});
});

test("submit supporting evidence and verify its download",async({page})=>{
  await signIn(page,"policyholder");
  const nav=page.getByRole("navigation");
  await nav.getByRole("button",{name:"Policies",exact:true}).click();
  await page.getByRole("button",{name:"View",exact:true}).first().click();
  const policyId=(await page.locator("dl div").filter({has:page.getByText("Id",{exact:true})}).locator("dd").textContent())!;
  await nav.getByRole("button",{name:"Claims",exact:true}).click();
  await page.getByRole("button",{name:"Submit claim",exact:true}).click();
  await page.getByLabel("Policy ID").selectOption(policyId);
  await page.getByLabel("Incident date").fill(new Date().toISOString().slice(0,10));
  const category="Browser evidence "+randomUUID().slice(0,8);
  await page.getByLabel("Category").fill(category);
  await page.getByLabel("Incident details").fill("Synthetic incident recorded during the browser test.");
  await page.getByLabel("Claim amount").fill("1200.00");
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByText("Submit claim completed.")).toBeVisible();
  await page.getByRole("row").filter({hasText:category}).getByRole("button",{name:"View",exact:true}).click();
  await page.getByRole("button",{name:"Upload evidence",exact:true}).click();
  await page.getByLabel("Supporting file").setInputFiles({name:"synthetic-incident.pdf",mimeType:"application/pdf",buffer:Buffer.from("%PDF-1.4\n%%EOF")});
  await page.screenshot({path:evidence+"evidence-upload.png",fullPage:true});
  await page.getByRole("button",{name:"Confirm",exact:true}).click();
  await expect(page.getByText("Upload evidence completed.")).toBeVisible();
  await page.getByRole("row").filter({hasText:category.toLowerCase()}).getByRole("button",{name:"View",exact:true}).click();
  const download=page.waitForEvent("download");
  await page.getByRole("button",{name:"synthetic-incident.pdf"}).click();
  expect((await download).suggestedFilename()).toBe("synthetic-incident.pdf");
  await page.screenshot({path:evidence+"claim-with-evidence.png",fullPage:true});
});

test("renders the Express Swagger contract",async({page})=>{
  await page.goto("http://localhost:12412/docs/");
  await expect(page.getByRole("heading",{name:/InsureCore API/})).toBeVisible();
  await page.screenshot({path:"../evidence/assessment-13-api-documentation/swagger.png",fullPage:true});
});

