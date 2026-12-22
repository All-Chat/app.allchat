/* eslint-disable @typescript-eslint/no-require-imports */
// Small jobs: starting scheduled campaigns, connected apps, Google Contacts, Google Sheet reports.
// How many run: lib/work/categories.ts
require('dotenv').config({ path: '.env.local' });

import { workerProgram } from '../lib/work/runner';

workerProgram('Utility Worker', ['schedule', 'integrations', 'reports']);
