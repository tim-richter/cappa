#!/usr/bin/env node

// Before anything else is loaded: on an older Node the imports below fail with
// a stack trace that says nothing about the version. Keep this file parseable
// by the Node versions it turns away.
const required = require("../package.json").engines.node.replace(">=", "");
const [major, minor] = required.split(".").map(Number);
const [currentMajor, currentMinor] = process.versions.node
  .split(".")
  .map(Number);

if (currentMajor < major || (currentMajor === major && currentMinor < minor)) {
  console.error(
    `cappa needs Node.js ${required} or newer, but this is ${process.versions.node}.`,
  );
  process.exit(1);
}

import("../dist/index.cjs").then(({ run }) => {
  process.title = "Cappa";
  run();
});
