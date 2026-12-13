/**
 * Extension point: the Pro edition installs its branded HTML reporter here.
 * The Free edition never sets it, so it contains no Pro report code.
 */
export type HtmlReporter = (projectDir: string, opts?: { resultsPath?: string; title?: string; outputPath?: string }) => string;

let htmlReporter: HtmlReporter | undefined;

export function setHtmlReporter(r: HtmlReporter): void {
  htmlReporter = r;
}

export function getHtmlReporter(): HtmlReporter | undefined {
  return htmlReporter;
}
