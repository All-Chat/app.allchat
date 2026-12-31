/* eslint-disable @typescript-eslint/no-explicit-any */
// Fields a user may set on an AI Agent. Anything else in a request body is ignored,
// so a client can't change ownership (userId/tenantId) or other internal fields.

const TEXT_FIELDS = [
  'name',
  'details',
  'fallbackMessage',
  'supportEmail',
  'businessName',
  'website',
  'phone',
  'address',
  'businessHours',
  'greeting',
  'instructions',
] as const;

const MAX_LEN: Record<string, number> = {
  name: 80,
  details: 20000,
  fallbackMessage: 1000,
  supportEmail: 200,
  businessName: 120,
  website: 300,
  phone: 60,
  address: 400,
  businessHours: 300,
  greeting: 600,
  instructions: 3000,
};

export function pickAgentFields(body: any): Record<string, any> {
  const out: Record<string, any> = {};
  if (!body || typeof body !== 'object') return out;

  for (const key of TEXT_FIELDS) {
    if (typeof body[key] === 'string') out[key] = body[key].slice(0, MAX_LEN[key]);
  }
  if (body.language === 'english' || body.language === 'hindi') out.language = body.language;
  if (['professional', 'friendly', 'formal'].includes(body.tone)) out.tone = body.tone;
  if (typeof body.active === 'boolean') out.active = body.active;
  if (typeof body.voiceNotes === 'boolean') out.voiceNotes = body.voiceNotes;
  if (body.channels && typeof body.channels === 'object')
    out.channels = { whatsapp: body.channels.whatsapp !== false, facebook: body.channels.facebook === true, instagram: body.channels.instagram === true };
  return out;
}
