/** Downloads the small search model (about 23 MB) into backend/.cache/models, so a deployed server starts with it. */
process.env.JWT_SECRET ??= 'only-needed-to-load-the-config-file-here';
process.env.ML_SERVICE_API_KEY ??= 'only-needed-to-load-the-config';
const { embed } = await import('../src/assistant/search.js');
const v = await embed('ready?');
console.log(v ? `Search model ready (${v.length} numbers per text)` : 'The model could not be downloaded; keyword search will be used');
process.exit(v ? 0 : 1);
