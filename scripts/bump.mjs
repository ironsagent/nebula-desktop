// Set the app version in all three places at once:  npm run bump 0.1.1
import { readFileSync, writeFileSync } from "node:fs";
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? "")) { console.error("usage: npm run bump X.Y.Z"); process.exit(1); }
const edit = (f, fn) => writeFileSync(f, fn(readFileSync(f, "utf8")));
edit("package.json", s => s.replace(/"version": "[^"]+"/, `"version": "${v}"`));
edit("src-tauri/tauri.conf.json", s => s.replace(/"version": "[^"]+"/, `"version": "${v}"`));
edit("src-tauri/Cargo.toml", s => s.replace(/^version = "[^"]+"/m, `version = "${v}"`));
edit("src-tauri/Cargo.lock", s => s.replace(/(name = "nebula"\nversion = )"[^"]+"/, `$1"${v}"`));
console.log(`version ${v}: commit and push to main; the Release workflow builds and publishes it`);
