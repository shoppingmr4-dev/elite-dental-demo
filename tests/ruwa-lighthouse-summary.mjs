import { readFile, appendFile } from "node:fs/promises";

const files = process.argv.slice(2);
if (files.length !== 4) {
  throw new Error("Expected four Lighthouse JSON reports: before mobile, after mobile, before desktop, after desktop.");
}
const labels = ["Baseline · mobile","Updated · mobile","Baseline · desktop","Updated · desktop"];
const metrics = [
  ["FCP","first-contentful-paint"],
  ["LCP","largest-contentful-paint"],
  ["TBT","total-blocking-time"],
  ["CLS","cumulative-layout-shift"],
  ["Speed Index","speed-index"]
];
const rows=[];
for(let index=0;index<files.length;index++) {
  const report=JSON.parse(await readFile(files[index],"utf8"));
  const values=metrics.map(([label,id])=>{
    const audit=report.audits?.[id];
    return label+": "+(audit?.displayValue||String(audit?.numericValue??"not available"));
  });
  const score=Math.round((report.categories?.performance?.score??0)*100);
  rows.push({label:labels[index],score,version:report.lighthouseVersion,values});
  console.log(labels[index]+" | Performance "+score+"/100 | Lighthouse "+report.lighthouseVersion);
  for(const value of values)console.log("  "+value);
}
const table=[
  "| Run | Performance | FCP | LCP | TBT | CLS | Speed Index |",
  "|---|---:|---:|---:|---:|---:|---:|",
  ...rows.map(row=>{
    const cells=row.values.map(value=>value.split(": ").slice(1).join(": "));
    return "| "+row.label+" | "+row.score+" | "+cells.join(" | ")+" |";
  })
].join("\n");
console.log("\n"+table);
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,"\n## RUWA Lighthouse before/after\n\n"+table+"\n");
