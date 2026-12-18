// Set the app version in all three places at once:  node scripts/bump.mjs 0.1.1
import { readFileSync, writeFileSync } from "node:fs";
const v = process.argv[2];
if (!/^\d+\.\d+\.\d+$/.test(v ?? "")) { console.error("usage: node scripts/bump.mjs X.Y.Z"); process.exit(1); }
const edit = (f, fn) => writeFileSync(f, fn(readFileSync(f, "utf8")));
edit("package.json", s => s.replace(/"version": "[^"]+"/, `"version": "${v}"`));
edit("src-tauri/tauri.conf.json", s => s.replace(/"version": "[^"]+"/, `"version": "${v}"`));
edit("src-tauri/Cargo.toml", s => s.replace(/^version = "[^"]+"/m, `version = "${v}"`));
console.log(`version ${v}: now commit, then  git tag v${v} && git push --tags`);
