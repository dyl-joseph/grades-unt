const fs = require("node:fs");

function cell(value) {
  return String(value).replace(/[\r\n]+/g, " ").replaceAll("|", "&#124;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function summarize(reports) {
  const clicks = reports.reduce((total, report) => total + (report.actions.Click ?? 0), 0);
  const routes = new Set(reports.flatMap(report => report.visited));
  const lines = [
    "## Bombadil exploration",
    "",
    `${reports.length} traces recorded ${clicks} clicks across ${routes.size} distinct paths.`,
    "",
    "| Starting URL | Viewport | Clicks | Text entries | Key presses | Scrolls | Controls clicked on the starting page |",
    "| --- | --- | ---: | ---: | ---: | ---: | --- |",
  ];
  for (const { path, viewport, actions, startingPageClicks } of reports) {
    const scrolls = (actions.ScrollDown ?? 0) + (actions.ScrollUp ?? 0);
    const controls = startingPageClicks.map(cell).join(", ") || "No click recorded";
    lines.push(`| ${cell(path)} | ${viewport.width} × ${viewport.height} | ${actions.Click ?? 0} | ${actions.TypeText ?? 0} | ${actions.PressKey ?? 0} | ${scrolls} | ${controls} |`);
  }
  return lines.join("\n");
}

if (require.main === module) {
  const files = fs.globSync("unt-grade-distribution/build/verification/**/coverage.json").sort();
  const reports = files.map(file => JSON.parse(fs.readFileSync(file, "utf8")));
  console.log(summarize(reports));
}

module.exports = { summarize };
