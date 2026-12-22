/* eslint-disable @typescript-eslint/no-require-imports */
// Campaigns that read a Google Sheet.
// How many run: lib/work/categories.ts
require('dotenv').config({ path: '.env.local' });

import { workerProgram } from '../lib/work/runner';

workerProgram('Sheet Worker', ['sheet']);
