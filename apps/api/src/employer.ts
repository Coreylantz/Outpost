export function companyName(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/^careers\.([\w-]+)\.(com|ca)$/, "$1")
    .replace(/\s+/g, " ")
    .replace(/,?\s+(inc|llc|ltd|corp|corporation)\.?$/, "")
    .trim();
}
