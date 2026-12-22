/* eslint-disable @typescript-eslint/no-require-imports */
// Messages to customers: chat follow-ups, appointments, store orders and carts, drip steps.
// How many run: lib/work/categories.ts
require('dotenv').config({ path: '.env.local' });

import { workerProgram } from '../lib/work/runner';

workerProgram('Message Worker', ['followups', 'appointments', 'ecommerce', 'drip']);
