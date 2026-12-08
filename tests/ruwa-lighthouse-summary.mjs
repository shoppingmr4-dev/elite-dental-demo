import { readFile, appendFile } from "node:fs/promises";

const files = process.argv.slice(2);
if (files.length !== 4) {
  throw new Error("Expected four Lighthouse JSON reports: before mobile, after mobile, before desktop, after desktop.");
}
const labels = ["Baseline · mobile","Updated · mobile","Baseline · desktop","Updated · desktop"];
const categories = [
  ["Performance","performance"],
  ["Accessibility","accessibility"],
  ["Best Practices","best-practices"],
  ["SEO","seo"]
];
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
  const scores=Object.fromEntries(categories.map(([label,id])=>{
    const value=report.categories?.[id]?.score;
    return [label,value===null||value===undefined?"N/A":Math.round(value*100)+"/100"];
  }));
  const values=metrics.map(([label,id])=>{
    const audit=report.audits?.[id];
    return label+": "+(audit?.displayValue||String(audit?.numericValue??"not available"));
  });
  rows.push({label:labels[index],scores,version:report.lighthouseVersion,values});
  console.log(labels[index]+" | "+categories.map(([label])=>label+" "+scores[label]).join(" | ")+" | Lighthouse "+report.lighthouseVersion);
  for(const value of values)console.log("  "+value);
}
const table=[
  "| Run | Performance | Accessibility | Best Practices | SEO | FCP | LCP | TBT | CLS | Speed Index |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...rows.map(row=>{
    const cells=row.values.map(value=>value.split(": ").slice(1).join(": "));
    return "| "+row.label+" | "+categories.map(([label])=>row.scores[label]).join(" | ")+" | "+cells.join(" | ")+" |";
  })
].join("\n");
console.log("\n"+table);
if(process.env.GITHUB_STEP_SUMMARY)await appendFile(process.env.GITHUB_STEP_SUMMARY,"\n## RUWA Lighthouse before/after\n\n"+table+"\n");
