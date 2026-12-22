/* eslint-disable @typescript-eslint/no-require-imports */
// Numbers for the dashboard and campaign pages, and delivery updates from WhatsApp.
// How many run: lib/work/categories.ts
require('dotenv').config({ path: '.env.local' });

import { workerProgram } from '../lib/work/runner';

workerProgram('Stats Worker', ['delivery', 'stats']);
