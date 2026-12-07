(() => {
  function extractJsonFromText(rawText) {
    if (!rawText || typeof rawText !== 'string') return null;
    let text = rawText.trim();

    const codeBlockMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
    if (codeBlockMatch && codeBlockMatch[1]) {
      text = codeBlockMatch[1].trim();
    }

    const firstBrace = text.indexOf('{');
    const lastBrace = text.lastIndexOf('}');
    const firstBracket = text.indexOf('[');
    const lastBracket = text.lastIndexOf(']');

    let jsonCandidate = text;
    if (firstBrace !== -1 && lastBrace !== -1 && (firstBracket === -1 || firstBrace < firstBracket)) {
      jsonCandidate = text.substring(firstBrace, lastBrace + 1);
    } else if (firstBracket !== -1 && lastBracket !== -1) {
      jsonCandidate = text.substring(firstBracket, lastBracket + 1);
    }

    jsonCandidate = jsonCandidate.replace(/\/\/.*$/gm, '');
    jsonCandidate = jsonCandidate.replace(/\/\*[\s\S]*?\*\//g, '');
    jsonCandidate = jsonCandidate.replace(/,\s*([\}\]])/g, '$1');

    try {
      return JSON.parse(jsonCandidate);
    } catch {
      try {
        const sanitized = jsonCandidate
          .replace(/[\u201C\u201D]/g, '"')
          .replace(/[\u2018\u2019]/g, "'")
          .replace(/,\s*([\}\]])/g, '$1');
        return JSON.parse(sanitized);
      } catch {
        return null;
      }
    }
  }

  function resolveOptionIndices(rawAnswer, options) {
    if (rawAnswer === undefined || rawAnswer === null || !options || options.length === 0) return [];
    const items = Array.isArray(rawAnswer) ? rawAnswer : [rawAnswer];
    const resolved = new Set();

    for (let item of items) {
      if (item === undefined || item === null) continue;

      if (typeof item === 'object') {
        if (item.index !== undefined) item = item.index;
        else if (item.answer !== undefined) item = item.answer;
        else if (item.value !== undefined) item = item.value;
      }

      const num = Number(item);
      if (!isNaN(num) && Number.isInteger(num)) {
        if (options.some((o) => o.index === num)) {
          resolved.add(num);
          continue;
        }
      }

      if (typeof item === 'string') {
        const trimmed = item.trim();
        const singleLetterMatch = trimmed.match(/^(?:option|choice)?\s*\(?([a-hA-H])\)?[\.\:\-\s]*$/i);
        if (singleLetterMatch) {
          const letterIndex = singleLetterMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (options.some((o) => o.index === letterIndex)) {
            resolved.add(letterIndex);
            continue;
          }
        }

        const letterWithTextMatch = trimmed.match(/^(?:option|choice)?\s*\(?([a-hA-H])\)?[\.\:\-\s]+\s*(.+)$/i);
        if (letterWithTextMatch) {
          const letterIndex = letterWithTextMatch[1].toUpperCase().charCodeAt(0) - 65;
          if (options.some((o) => o.index === letterIndex)) {
            resolved.add(letterIndex);
            continue;
          }
        }
      }

      if (typeof item === 'string' && item.trim().length > 0) {
        const itemLower = item.trim().toLowerCase();
        const matched = options.find((o) => {
          const optLower = (o.text || '').toLowerCase().trim();
          return (
            optLower === itemLower ||
            (itemLower.length > 3 && optLower.includes(itemLower)) ||
            (optLower.length > 3 && itemLower.includes(optLower))
          );
        });
        if (matched) {
          resolved.add(matched.index);
        }
      }
    }

    return Array.from(resolved);
  }

  const api = { extractJsonFromText, resolveOptionIndices };
  globalThis.__courseraQuizUtils = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})();
