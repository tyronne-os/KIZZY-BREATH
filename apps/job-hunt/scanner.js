#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PROFILE = JSON.parse(fs.readFileSync(path.join(ROOT,'apps/job-hunt/profile/profile.json'),'utf8'));
const TARGETS = JSON.parse(fs.readFileSync(path.join(ROOT,'apps/job-hunt/alerts/targets.json'),'utf8'));
const LOG_DIR = path.join(ROOT,'apps/job-hunt/logs');
const APP_LOG = path.join(LOG_DIR,'applications.jsonl');
const INTERACTION_LOG = path.join(LOG_DIR,'interactions.jsonl');

fs.mkdirSync(LOG_DIR,{recursive:true});

const ts = new Date().toISOString();
const entry = {
  timestamp: ts,
  identity: PROFILE.identity,
  action: 'scan',
  targets: TARGETS.target_keywords.slice(0,5),
  companies: TARGETS.target_companies
};

fs.appendFileSync(APP_LOG, JSON.stringify(entry)+'\n');
fs.appendFileSync(INTERACTION_LOG, JSON.stringify({timestamp:ts,type:'scan_start',identity:PROFILE.identity})+'\n');

console.log('Kizzy Job Hunter - LinkedIn first');
console.log('Identity:', PROFILE.identity);
console.log('Target keywords:', TARGETS.target_keywords.slice(0,5));
console.log('Ready to scrape LinkedIn public listings');
console.log('Log written to', APP_LOG);
