#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const PROFILE = JSON.parse(fs.readFileSync('apps/job-hunt/profile/profile.json','utf8'));
const TARGETS = JSON.parse(fs.readFileSync('apps/job-hunt/alerts/targets.json','utf8'));

console.log('Kizzy Job Hunter - LinkedIn first');
console.log('Identity:', PROFILE.identity);
console.log('Target keywords:', TARGETS.target_keywords.slice(0,5));
console.log('Ready to scrape LinkedIn public listings');
