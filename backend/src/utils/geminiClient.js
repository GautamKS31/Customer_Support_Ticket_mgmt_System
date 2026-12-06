/**
 * Shared Pretrained Gemini API Client
 * Reads GEMINI_API_KEY exclusively from environment variables (backend/.env).
 * Never hardcodes any API key in source code.
 */

const getGeminiApiKey = () => {
  const key = (process.env.GEMINI_API_KEY || process.env.AI_API_KEY || '').trim();
  if (!key || key === 'your_ai_api_key_here' || key === 'your_gemini_api_key_here') {
    return null;
  }
  return key;
};

const isGeminiConfigured = () => Boolean(getGeminiApiKey());

const getModelCandidates = () => {
  const preferred = (process.env.GEMINI_MODEL || 'gemini-2.5-flash').trim();
  return [...new Set([preferred, 'gemini-2.5-flash', 'gemini-2.0-flash'])];
};

const callGeminiText = async ({
  systemPrompt,
  userPrompt,
  temperature = 0.1,
  maxOutputTokens = 600,
  expectJson = false,
}) => {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return null;

  const models = getModelCandidates();

  for (const model of models) {
    try {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
        model
      )}:generateContent?key=${encodeURIComponent(apiKey)}`;

      const generationConfig = {
        temperature,
        maxOutputTokens,
      };
      if (expectJson) {
        generationConfig.responseMimeType = 'application/json';
      }

      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig,
        }),
      });

      if (response.status === 404) {
        continue; // Try next fallback model name
      }

      if (!response.ok) {
        const errText = await response.text().catch(() => '');
        console.warn(`Gemini API (${model}) returned ${response.status}: ${errText.slice(0, 200)}`);
        return null;
      }

      const data = await response.json();
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (!rawText) return null;

      return { text: rawText, model };
    } catch (error) {
      console.warn(`Gemini API (${model}) error:`, error.message);
      return null;
    }
  }

  return null;
};

const callGeminiJson = async ({
  systemPrompt,
  userPrompt,
  temperature = 0.1,
  maxOutputTokens = 600,
}) => {
  const result = await callGeminiText({
    systemPrompt,
    userPrompt,
    temperature,
    maxOutputTokens,
    expectJson: true,
  });

  if (!result?.text) return null;

  try {
    const cleaned = result.text
      .replace(/^```json\s*/i, '')
      .replace(/^```\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return {
      data: JSON.parse(cleaned),
      model: result.model,
    };
  } catch {
    return null;
  }
};

module.exports = {
  getGeminiApiKey,
  isGeminiConfigured,
  callGeminiText,
  callGeminiJson,
};
