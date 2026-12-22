/* eslint-disable @typescript-eslint/no-require-imports */
// Facebook and Instagram posts, and Telegram broadcasts.
// How many run: lib/work/categories.ts
require('dotenv').config({ path: '.env.local' });

import { workerProgram } from '../lib/work/runner';

workerProgram('Social Worker', ['social', 'telegram']);
