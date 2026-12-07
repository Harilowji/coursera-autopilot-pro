(() => {
  const GEMINI_MODELS = [
    'gemini-2.5-flash',
    'gemini-2.0-flash',
    'gemini-2.0-flash-lite',
    'gemini-1.5-flash',
    'gemini-1.5-pro'
  ];

  const GROQ_MODELS = [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant'
  ];

  const OPENROUTER_MODELS = [
    'google/gemini-2.0-flash-001',
    'meta-llama/llama-3.3-70b-instruct',
    'deepseek/deepseek-chat',
    'google/gemini-flash-1.5'
  ];

  const OPENAI_MODELS = ['gpt-4o-mini'];

  function normalizeApiKey(rawKey) {
    return typeof rawKey === 'string'
      ? rawKey.trim().replace(/^["']|["']$/g, '')
      : '';
  }

  function detectProviderFromKey(apiKey, fallbackProvider = 'gemini') {
    const key = normalizeApiKey(apiKey);
    if (key.startsWith('sk-or-')) return 'openrouter';
    if (key.startsWith('gsk_')) return 'groq';
    if (key.startsWith('AIzaSy')) return 'gemini';
    if (key.startsWith('sk-') && fallbackProvider !== 'openrouter') return 'openai';
    return fallbackProvider || 'gemini';
  }

  const api = {
    GEMINI_MODELS,
    GROQ_MODELS,
    OPENROUTER_MODELS,
    OPENAI_MODELS,
    normalizeApiKey,
    detectProviderFromKey
  };

  globalThis.__courseraProviders = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
