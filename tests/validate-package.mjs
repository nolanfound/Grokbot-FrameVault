import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
const rules = JSON.parse(fs.readFileSync(path.join(root, 'rules.json'), 'utf8'));

const required = [
  'manifest.json', 'background.js', 'inject.js', 'content.js', 'content.css',
  'sidepanel.html', 'sidepanel.js', 'sidepanel.css', 'rules.json',
  'icons/icon16.png', 'icons/icon32.png', 'icons/icon48.png', 'icons/icon128.png',
  '_locales/zh_CN/messages.json', '_locales/en/messages.json'
];

assert.equal(manifest.manifest_version, 3);
assert.ok(manifest.version);
assert.ok(!JSON.stringify(manifest).includes('<all_urls>'));
for (const file of required) {
  assert.ok(fs.existsSync(path.join(root, file)), `missing ${file}`);
}
assert.equal(new Set(rules.map((r) => r.id)).size, rules.length);
for (const filter of ['tiktokcdn-eu.com', 'snssdk.com', 'toutiaocdn.com', 'fbcdn.net', 'xhscdn.com', 'rednotecdn.com', 'rednote.com']) {
  assert.ok(rules.some((r) => r.condition.urlFilter === filter), `missing DNR rule ${filter}`);
}
for (const host of [
  'https://*.tiktokcdn-eu.com/*',
  'https://*.snssdk.com/*',
  'https://*.toutiaocdn.com/*',
  'https://*.fbcdn.net/*',
  'https://douyin.com/*',
  'https://tiktok.com/*',
  'https://*.rednote.com/*',
  'https://rednote.com/*',
  'https://*.rednotecdn.com/*'
]) {
  assert.ok(manifest.host_permissions.includes(host), `missing host permission ${host}`);
}
for (const match of ['https://*.rednote.com/*', 'https://rednote.com/*']) {
  assert.ok(manifest.content_scripts.every((cs) => cs.matches.includes(match)), `missing content match ${match}`);
}

console.log(`package validation ok (${required.length} files, ${rules.length} DNR rules)`);
