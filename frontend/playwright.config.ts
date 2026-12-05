import {defineConfig} from "@playwright/test";
export default defineConfig({
  testDir:"./test",
  workers:1,
  use:{baseURL:"http://localhost:12312",trace:"retain-on-failure"},
  outputDir:"../evidence/assessment-01-frontend/browser-results",
  reporter:[["list"],["junit",{outputFile:"../evidence/assessment-01-frontend/playwright.xml"}]],
});
