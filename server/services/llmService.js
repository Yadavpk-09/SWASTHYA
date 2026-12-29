// server/services/llmService.js
// Multi-provider LLM adapter using native fetch (Gemini, Groq, OpenAI, OpenRouter/Custom, Ollama).

const DEFAULT_MODELS = {
  gemini: 'gemini-2.5-flash',
  groq: 'openai/gpt-oss-120b',
  openai: 'gpt-4o-mini',
  openrouter: 'meta-llama/llama-3.3-70b-instruct:free',
  custom: 'gpt-4o-mini',
  ollama: 'llama3.2'
};

const PROVIDER_LABELS = {
  gemini: 'Google Gemini',
  groq: 'Groq',
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  custom: 'Custom LLM',
  ollama: 'Ollama (Local)'
};

const DEFAULT_BASE_URLS = {
  groq: 'https://api.groq.com/openai/v1',
  openai: 'https://api.openai.com/v1',
  openrouter: 'https://openrouter.ai/api/v1'
};

function getEnv(name) {
  return (process.env[name] || '').trim();
}

export function resolveLlmConfig() {
  const forced = getEnv('LLM_PROVIDER').toLowerCase();
  const customModel = getEnv('LLM_MODEL');

  const candidates = {
    gemini: getEnv('GEMINI_API_KEY'),
    groq: getEnv('GROQ_API_KEY'),
    openai: getEnv('OPENAI_API_KEY'),
    openrouter: getEnv('OPENROUTER_API_KEY'),
    custom: getEnv('LLM_API_KEY') && getEnv('LLM_BASE_URL') ? getEnv('LLM_API_KEY') : '',
    ollama: getEnv('OLLAMA_URL')
  };

  let provider = null;
  if (forced && candidates[forced]) {
    provider = forced;
  } else {
    for (const name of ['gemini', 'groq', 'openai', 'openrouter', 'custom', 'ollama']) {
      if (candidates[name]) {
        provider = name;
        break;
      }
    }
  }

  if (!provider) {
    return {
      configured: false,
      provider: null,
      providerLabel: 'Knowledge Base',
      model: null,
      availableProviders: []
    };
  }

  const availableProviders = Object.entries(candidates)
    .filter(([, val]) => Boolean(val))
    .map(([name]) => name);

  const modelEnvByProvider = {
    gemini: getEnv('GEMINI_MODEL'),
    groq: getEnv('GROQ_MODEL'),
    openai: getEnv('OPENAI_MODEL'),
    openrouter: getEnv('OPENROUTER_MODEL'),
    custom: customModel,
    ollama: getEnv('OLLAMA_MODEL')
  };

  return {
    configured: true,
    provider,
    providerLabel: PROVIDER_LABELS[provider] || provider,
    model: modelEnvByProvider[provider] || customModel || DEFAULT_MODELS[provider],
    availableProviders
  };
}

export function buildSystemPrompt(user) {
  const baseLines = [
    'You are SWASTHYA AI Coach, an expert fitness, yoga, pranayama, holistic nutrition, sleep, and stress-management assistant inside the SWASTHYA web platform.',
    'Give thorough, well-structured, practical, evidence-based answers that directly address complex and multi-part questions.',
    'Use clean Markdown formatting (short headings, bold labels, bullet points, or step-by-step lists) when helpful so answers are easy to scan.',
    'When discussing workouts, include sets, reps, rest times, form cues, and safer substitutions if relevant.',
    'When discussing yoga/pranayama, mention Sanskrit/English pose names, breathing rhythm, duration, and precautions.',
    'When discussing nutrition, consider Indian and global food options and realistic calorie/protein estimates.',
    'Never diagnose medical conditions or prescribe medication. For sharp pain, chronic illness, injuries, or pregnancy, recommend consulting a qualified physician or physiotherapist.'
  ];

  if (user) {
    const p = user.profile || {};
    const profileDetails = [
      user.name ? `Name: ${user.name}` : null,
      p.age ? `Age: ${p.age}` : null,
      p.gender ? `Gender: ${p.gender}` : null,
      p.height ? `Height: ${p.height} cm` : null,
      p.weight ? `Weight: ${p.weight} kg` : null,
      p.bmi ? `BMI: ${p.bmi}${p.bmiCategory ? ` (${p.bmiCategory})` : ''}` : null,
      p.goal ? `Primary Goal: ${p.goal}` : null,
      p.activityLevel ? `Activity Level: ${p.activityLevel}` : null,
      p.availableDays ? `Available Workout Days/Week: ${p.availableDays}` : null,
      Array.isArray(p.injuries) && p.injuries.length > 0 ? `Reported Injuries/Constraints: ${p.injuries.join(', ')}` : 'Reported Injuries/Constraints: None'
    ].filter(Boolean);

    if (profileDetails.length > 0) {
      baseLines.push('', 'Active User Profile (tailor your guidance to this user when relevant):', ...profileDetails.map((d) => `- ${d}`));
    }
  }

  return baseLines.join('\n');
}

function normalizeHistory(history = [], currentMessage) {
  const safe = Array.isArray(history)
    ? history
        .filter((m) => m && typeof m.text === 'string' && m.text.trim() && (m.sender === 'user' || m.sender === 'bot'))
        .slice(-10)
        .map((m) => ({
          role: m.sender === 'user' ? 'user' : 'assistant',
          content: m.text.trim()
        }))
    : [];

  // Ensure the latest user message is present exactly once at the end
  const last = safe[safe.length - 1];
  if (!last || last.role !== 'user' || last.content !== currentMessage.trim()) {
    safe.push({ role: 'user', content: currentMessage.trim() });
  }
  return safe;
}

async function fetchWithTimeout(url, options, timeoutMs = 25000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callGemini({ model, systemPrompt, messages }) {
  const apiKey = getEnv('GEMINI_API_KEY');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const contents = messages.map((m) => ({
    role: m.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: m.content }]
  }));

  const resp = await fetchWithTimeout(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemPrompt }] },
      contents,
      generationConfig: {
        temperature: 0.7,
        maxOutputTokens: 1024
      }
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `Gemini API failed with status ${resp.status}`);
  }

  const text = data?.candidates?.[0]?.content?.parts
    ?.map((p) => p.text || '')
    .join('')
    .trim();

  if (!text) {
    throw new Error('Gemini API returned an empty response.');
  }
  return text;
}

async function callOpenAiCompatible({ provider, model, systemPrompt, messages }) {
  let baseUrl = DEFAULT_BASE_URLS[provider] || getEnv('LLM_BASE_URL');
  let apiKey = '';
  const extraHeaders = {};

  if (provider === 'groq') apiKey = getEnv('GROQ_API_KEY');
  else if (provider === 'openai') apiKey = getEnv('OPENAI_API_KEY');
  else if (provider === 'openrouter') {
    apiKey = getEnv('OPENROUTER_API_KEY');
    extraHeaders['HTTP-Referer'] = getEnv('CLIENT_URL') || 'http://localhost:5173';
    extraHeaders['X-Title'] = 'SWASTHYA AI Assistant';
  } else if (provider === 'custom') {
    apiKey = getEnv('LLM_API_KEY');
  } else if (provider === 'ollama') {
    baseUrl = `${getEnv('OLLAMA_URL').replace(/\/+$/, '')}/v1`;
    apiKey = getEnv('OLLAMA_API_KEY') || 'ollama';
  }

  const endpoint = `${baseUrl.replace(/\/+$/, '')}/chat/completions`;
  const resp = await fetchWithTimeout(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}),
      ...extraHeaders
    },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        ...messages
      ],
      temperature: 0.7,
      max_tokens: 2048
    })
  });

  const data = await resp.json();
  if (!resp.ok) {
    throw new Error(data?.error?.message || `${provider} API failed with status ${resp.status}`);
  }

  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) {
    throw new Error(`${provider} API returned an empty response.`);
  }
  return text;
}

export async function generateLlmReply({ message, history = [], user = null }) {
  const config = resolveLlmConfig();
  if (!config.configured) {
    return null;
  }

  const systemPrompt = buildSystemPrompt(user);
  const messages = normalizeHistory(history, message);

  const reply = config.provider === 'gemini'
    ? await callGemini({ model: config.model, systemPrompt, messages })
    : await callOpenAiCompatible({ provider: config.provider, model: config.model, systemPrompt, messages });

  return {
    reply,
    provider: config.provider,
    providerLabel: config.providerLabel,
    model: config.model
  };
}
