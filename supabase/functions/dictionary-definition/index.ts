const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS'
};

Deno.serve(async request => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const apiKey = Deno.env.get('GEMINI_API_KEY');
  if (!apiKey) return json({ error: 'GEMINI_API_KEY is not configured' }, 500);

  try {
    const body = await request.json();
    const term = String(body.term || '').trim();
    const language = body.language === 'en' ? 'en' : 'fr';
    if (!term || term.length > 180) return json({ error: 'Invalid term' }, 400);

    const targetLanguage = language === 'fr' ? 'French' : 'English';
    const prompt = `You are a careful ${targetLanguage} dictionary for a 10-year-old learner. Analyze this input: ${JSON.stringify(term)}.
Return only valid JSON with this exact shape:
{
  "correctedTerm": "...",
  "kind": "word or sentence",
  "partOfSpeech": "...",
  "lemma": "...",
  "grammar": "...",
  "definitionOriginal": "...",
  "definitionSimple": "...",
  "definitionChinese": "...",
  "example": "...",
  "verbForms": {"base": "", "past": "", "participle": ""}
}
Rules:
- Correct obvious spelling mistakes in correctedTerm, but keep the user's meaning.
- If the input is a conjugated verb, set lemma to its infinitive (for example: finis -> finir, testes -> tester, was -> be). For a noun, adjective, or sentence, leave lemma empty.
- For a sentence, explain the sentence and leave partOfSpeech and verbForms empty.
- Write definitionOriginal in ${targetLanguage}.
- Write definitionSimple in short, easy ${targetLanguage} for a 10-year-old.
- Write definitionChinese in simple Chinese.
- Give one short natural example in ${targetLanguage}.
- For French words, grammar should include part of speech and gender/number when known.
- For English verbs, fill all three verbForms when known; otherwise leave unknown values empty.`;

    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
      })
    });
    const responseText = await response.text();
    let data: any;
    try {
      data = responseText ? JSON.parse(responseText) : null;
    } catch {
      return json({ error: `Gemini returned invalid JSON (${response.status})` }, 502);
    }
    if (!response.ok) return json({ error: data?.error?.message || `Gemini request failed (${response.status})` }, response.status);

    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) return json({ error: 'Gemini returned no content' }, 502);
    const cleanedText = text.replace(/^```json\s*|\s*```$/g, '').trim();
    if (!cleanedText) return json({ error: 'Gemini returned an empty result' }, 502);
    let result: unknown;
    try {
      result = JSON.parse(cleanedText);
    } catch {
      return json({ error: 'Gemini returned incomplete JSON. Please retry.' }, 502);
    }
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } });
}
