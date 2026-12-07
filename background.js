importScripts('./shared/providers.js', './shared/quiz-utils.js');

const {
  GEMINI_MODELS,
  GROQ_MODELS,
  OPENROUTER_MODELS,
  OPENAI_MODELS,
  normalizeApiKey,
  detectProviderFromKey
} = globalThis.__courseraProviders;
const { extractJsonFromText } = globalThis.__courseraQuizUtils;

async function resolveProviderAndKey(requestedProvider, explicitKey) {
  let key = normalizeApiKey(explicitKey);
  let provider = detectProviderFromKey(key, requestedProvider || 'gemini');

  if (!key) {
    const storageKey = `apiKey_${provider}`;
    const stored = await chrome.storage.local.get([storageKey, 'aiProvider']);
    if (stored[storageKey]) {
      key = normalizeApiKey(stored[storageKey]);
    } else if (stored.aiProvider) {
      provider = stored.aiProvider;
      const alt = await chrome.storage.local.get([`apiKey_${provider}`]);
      key = normalizeApiKey(alt[`apiKey_${provider}`]);
    }
    provider = detectProviderFromKey(key, provider);
  }

  return { provider, apiKey: key };
}

async function callGemini({ apiKey, prompt, maxOutputTokens = 8192, jsonMode = true }) {
  let lastError = null;
  for (const model of GEMINI_MODELS) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const genConfig = { maxOutputTokens, temperature: 0.1 };
      if (jsonMode) {
        genConfig.response_mime_type = 'application/json';
      }

      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: genConfig
        })
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const candidate = json.candidates?.[0];
        if (candidate?.finishReason === 'SAFETY') {
          throw new Error('Đề thi bị bộ lọc an toàn Google Gemini chặn (SAFETY). Bạn nên chuyển sang Groq hoặc Zero-Key!');
        }
        const text = candidate?.content?.parts?.[0]?.text;
        if (!text) {
          const blockReason = json.promptFeedback?.blockReason;
          if (blockReason) {
            throw new Error(`Đề thi bị Google chặn: ${blockReason}. Hãy chuyển sang Groq hoặc Zero-Key!`);
          }
          throw new Error('Gemini không trả về văn bản đáp án.');
        }
        return { model, text };
      }

      const errMsg = json?.error?.message || `HTTP ${res.status}`;
      if (errMsg.includes('API_KEY_INVALID') || errMsg.toLowerCase().includes('api key not valid') || res.status === 401 || res.status === 403) {
        const err = new Error('API Key Google Gemini không đúng hoặc đã bị xóa.');
        err.statusLabel = 'Sai API Key';
        throw err;
      }
      if (res.status === 429 || errMsg.toLowerCase().includes('quota') || errMsg.toLowerCase().includes('exhausted')) {
        lastError = new Error(`Hạn mức Google Gemini trong ngày đã hết (Quota 429): ${errMsg}`);
        lastError.statusLabel = 'Hết Quota (429)';
        continue;
      }
      lastError = new Error(errMsg);
    } catch (err) {
      if (err.statusLabel === 'Sai API Key' || (err.message && err.message.includes('chặn'))) {
        throw err;
      }
      lastError = err;
    }
  }
  throw lastError || new Error('Không thể kết nối tới Google Gemini API.');
}

async function callOpenAiCompat({ endpoint, models, apiKey, prompt, maxTokens = 8192, jsonMode = true, extraHeaders = {} }) {
  let lastError = null;
  for (const model of models) {
    try {
      const body = {
        model,
        messages: jsonMode
          ? [
              { role: 'system', content: 'You are an expert academic assistant solving Coursera quizzes with 100% accuracy. Respond only with JSON.' },
              { role: 'user', content: prompt }
            ]
          : [{ role: 'user', content: prompt }],
        temperature: 0.1,
        max_tokens: maxTokens
      };
      if (jsonMode) {
        body.response_format = { type: 'json_object' };
      }

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${apiKey}`,
          ...extraHeaders
        },
        body: JSON.stringify(body)
      });

      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        const text = json.choices?.[0]?.message?.content;
        if (!text) throw new Error('Provider không trả về nội dung đáp án.');
        return { model, text };
      }

      const errMsg = json?.error?.message || `HTTP ${res.status}`;
      if (res.status === 401 || errMsg.toLowerCase().includes('invalid_api_key') || errMsg.toLowerCase().includes('unauthorized')) {
        const err = new Error('API Key không hợp lệ hoặc chưa được xác thực.');
        err.statusLabel = 'Sai API Key';
        throw err;
      }
      if (res.status === 429) {
        lastError = new Error(`Chạm hạn mức tốc độ (Rate Limit 429): ${errMsg}`);
        lastError.statusLabel = 'Chạm Rate Limit (429)';
        continue;
      }
      lastError = new Error(errMsg);
    } catch (err) {
      if (err.statusLabel === 'Sai API Key') {
        throw err;
      }
      lastError = err;
    }
  }
  throw lastError || new Error('Không thể kết nối tới AI provider.');
}

async function dispatchAiCall({ provider, apiKey, prompt, maxTokens = 8192, jsonMode = true }) {
  if (provider === 'gemini') {
    return callGemini({ apiKey, prompt, maxOutputTokens: maxTokens, jsonMode });
  }
  if (provider === 'groq') {
    return callOpenAiCompat({
      endpoint: 'https://api.groq.com/openai/v1/chat/completions',
      models: GROQ_MODELS,
      apiKey,
      prompt,
      maxTokens,
      jsonMode
    });
  }
  if (provider === 'openrouter') {
    return callOpenAiCompat({
      endpoint: 'https://openrouter.ai/api/v1/chat/completions',
      models: OPENROUTER_MODELS,
      apiKey,
      prompt,
      maxTokens,
      jsonMode,
      extraHeaders: {
        'HTTP-Referer': 'https://coursera.org',
        'X-Title': 'Coursera Autopilot Pro'
      }
    });
  }
  if (provider === 'openai') {
    return callOpenAiCompat({
      endpoint: 'https://api.openai.com/v1/chat/completions',
      models: OPENAI_MODELS,
      apiKey,
      prompt,
      maxTokens,
      jsonMode
    });
  }
  throw new Error(`Provider không được hỗ trợ: ${provider}`);
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id && chrome.runtime?.id && sender.id !== chrome.runtime.id) {
    return false;
  }
  if (!message || typeof message !== 'object') {
    return false;
  }

  if (message.action === 'TEST_AI_CONNECTION') {
    const startTime = Date.now();
    resolveProviderAndKey(message.provider, message.apiKey)
      .then(async ({ provider, apiKey }) => {
        if (!apiKey) {
          sendResponse({ success: false, status: 'Thiếu Key', message: 'Vui lòng nhập API Key.' });
          return;
        }
        const result = await dispatchAiCall({
          provider,
          apiKey,
          prompt: 'ping',
          maxTokens: 5,
          jsonMode: false
        });
        sendResponse({
          success: true,
          provider,
          model: result.model,
          timeMs: Date.now() - startTime
        });
      })
      .catch((err) => {
        sendResponse({
          success: false,
          status: err.statusLabel || 'Lỗi',
          message: err.message || 'Không thể kết nối tới AI provider.'
        });
      });
    return true;
  }

  if (message.action === 'CALL_AI_QUIZ') {
    resolveProviderAndKey(message.provider, message.apiKey)
      .then(async ({ provider, apiKey }) => {
        if (!apiKey) {
          sendResponse({ success: false, error: 'Chưa nhập API Key. Vui lòng nhập API Key trong tab Quiz AI!' });
          return;
        }
        const result = await dispatchAiCall({
          provider,
          apiKey,
          prompt: message.prompt,
          maxTokens: 8192,
          jsonMode: true
        });
        const parsed = extractJsonFromText(result.text);
        if (!parsed) {
          sendResponse({ success: false, error: 'AI không trả về định dạng JSON hợp lệ.' });
          return;
        }
        sendResponse({ success: true, model: result.model, data: parsed });
      })
      .catch((err) => {
        sendResponse({ success: false, error: err.message || 'Lỗi khi gọi AI.' });
      });
    return true;
  }

  return false;
});
