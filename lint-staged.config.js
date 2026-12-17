const format = "oxfmt --write --no-error-on-unmatched-pattern";

export default {
  "*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}": [format, "oxlint --deny-warnings"],
  "*.{css,json,yml,yaml,md}": format,
};
