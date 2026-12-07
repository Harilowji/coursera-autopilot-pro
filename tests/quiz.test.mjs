import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { GEMINI_MODELS, OPENROUTER_MODELS, detectProviderFromKey } = require('../shared/providers.js');
const { extractJsonFromText, resolveOptionIndices } = require('../shared/quiz-utils.js');

test('GEMINI_MODELS prioritizes real GA models first without non-existent v3/v4 IDs', () => {
  assert.equal(GEMINI_MODELS[0], 'gemini-2.5-flash');
  assert.ok(GEMINI_MODELS.includes('gemini-2.0-flash'));
  assert.ok(!GEMINI_MODELS.some((m) => /gemini-(3\.|4)/.test(m)));
  assert.ok(!OPENROUTER_MODELS.some((m) => m.includes('gemini-4')));
});

test('detectProviderFromKey identifies provider from key prefix', () => {
  assert.equal(detectProviderFromKey('AIzaSyDemo123', 'groq'), 'gemini');
  assert.equal(detectProviderFromKey('gsk_demo123', 'gemini'), 'groq');
  assert.equal(detectProviderFromKey('sk-or-v1-demo', 'gemini'), 'openrouter');
  assert.equal(detectProviderFromKey('sk-proj-demo', 'gemini'), 'openai');
});

test('extractJsonFromText parses fenced JSON with comments, trailing commas, and smart quotes', () => {
  const raw = 'Here is the answer:\n```json\n{\n  // comment\n  "1": “Option A”,\n  "2": [0, 2,],\n}\n```';
  assert.deepEqual(extractJsonFromText(raw), { '1': 'Option A', '2': [0, 2] });
  assert.equal(extractJsonFromText('not json'), null);
});

test('resolveOptionIndices resolves numeric indices, letter labels, and text matches', () => {
  const options = [
    { index: 0, text: 'Linear Regression' },
    { index: 1, text: 'Logistic Regression' },
    { index: 2, text: 'Decision Tree' }
  ];
  assert.deepEqual(resolveOptionIndices(1, options), [1]);
  assert.deepEqual(resolveOptionIndices(['A', 'C. Decision Tree'], options), [0, 2]);
  assert.deepEqual(resolveOptionIndices('Logistic Regression', options), [1]);
});
