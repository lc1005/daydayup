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
    if (body.action === 'add-chinese-characters') return await addChineseCharacters(body.characters, apiKey, request.headers.get('authorization'));
    if (body.action === 'validate-conjugation') return await validateConjugationTerm(term, apiKey, request.headers.get('authorization'));
    if (body.action === 'conjugate') return await createCompleteConjugation(term, apiKey, request.headers.get('authorization'));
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

async function createCompleteConjugation(term: string, geminiApiKey: string, authorization: string | null) {
  const verb = term.toLocaleLowerCase('fr').replace(/\s+/g, ' ');
  if (!verb || verb.length > 80 || !/^[a-zàâäéèêëîïôöùûüÿœæ]+(?:[ '\u2019-][a-zàâäéèêëîïôöùûüÿœæ]+)*$/i.test(verb)) {
    return json({ error: 'Saisissez un infinitif français valide.' }, 400);
  }

  const databaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!databaseUrl || !serviceRoleKey || !anonKey) return json({ error: 'Supabase credentials are not configured' }, 500);
  const authError = await requireAuthenticatedUser(databaseUrl, anonKey, authorization);
  if (authError) return authError;

  const restHeaders = { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}` };
  const existingUrl = new URL('/rest/v1/conjugations', databaseUrl);
  existingUrl.search = new URLSearchParams({ verb: `eq.${verb}`, select: 'id', limit: '1' }).toString();
  const existingResponse = await fetch(existingUrl, { headers: restHeaders });
  if (!existingResponse.ok) return json({ error: 'Impossible de vérifier le catalogue Supabase.' }, 502);
  if ((await existingResponse.json()).length) return json({ error: `« ${verb} » existe déjà dans le catalogue.` }, 409);

  const expected = new Set<string>();
  const persons = ['1s', '2s', '3s', '1p', '2p', '3p'];
  const addRows = (mood: string, tenses: string[], rowPersons: (string | null)[]) => {
    tenses.forEach(tense => rowPersons.forEach(person => expected.add(`${mood}|${tense}|${person ?? ''}`)));
  };
  addRows('infinitif', ['présent', 'passé'], [null]);
  addRows('participe', ['présent', 'passé', 'passé composé'], [null]);
  addRows('indicatif', ['présent', 'imparfait', 'passé simple', 'futur simple', 'passé composé', 'plus-que-parfait', 'futur antérieur', 'passé antérieur'], persons);
  addRows('conditionnel', ['présent', 'passé'], persons);
  addRows('subjonctif', ['présent', 'passé', 'imparfait', 'plus-que-parfait'], persons);
  addRows('impératif', ['présent', 'passé'], ['2s', '1p', '2p']);

  const prompt = `You are an expert French conjugation dictionary. Decide whether this exact input is a real French infinitive: ${JSON.stringify(verb)}.
Return only JSON shaped as {"isVerb": boolean, "verb": "exact infinitive", "suggestion": "optional correction", "rows": [{"mood":"...","tense":"...","person":"1s or null","conjugation":"...","notes":"... or null"}]}.
If it is not an exact, valid infinitive, set isVerb to false and do not provide rows. Never silently correct the requested verb.
If valid, return exactly one row for every required key below, no more and no less. Use French spelling and accents. Use null for person in infinitif and participe. For subjonctif notes, include the matching que phrase. Put optional grammar remarks in notes; otherwise use null.
Required keys (mood|tense|person, empty person means null): ${JSON.stringify([...expected])}
For each of the six persons use 1s, 2s, 3s, 1p, 2p, 3p. Impératif uses only 2s, 1p, 2p. Conjugate all compound tenses correctly with the appropriate auxiliary and agreement where relevant.`;

  const requestGeneration = async (generationPrompt: string): Promise<{ generated: any } | { error: Response }> => {
    const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: generationPrompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.1 }
      })
    });
    const responseText = await response.text();
    let geminiData: any;
    try {
      geminiData = responseText ? JSON.parse(responseText) : null;
    } catch {
      return { error: json({ error: `Gemini returned invalid JSON (${response.status})` }, 502) };
    }
    if (!response.ok) return { error: json({ error: geminiData?.error?.message || `Gemini request failed (${response.status})` }, response.status) };
    const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!generatedText) return { error: json({ error: 'Gemini returned no conjugation data.' }, 502) };

    try {
      return { generated: JSON.parse(generatedText.replace(/^```json\s*|\s*```$/g, '').trim()) };
    } catch {
      return { error: json({ error: 'Gemini returned incomplete conjugation data. Please retry.' }, 502) };
    }
  };

  const generationResult = await requestGeneration(prompt);
  if ('error' in generationResult) return generationResult.error;
  const generated = generationResult.generated;
  if (generated?.isVerb !== true) {
    const suggestion = typeof generated?.suggestion === 'string' ? generated.suggestion : '';
    return json({ error: suggestion ? `« ${verb} » n’a pas été reconnu comme infinitif. Vouliez-vous dire « ${suggestion} » ?` : `« ${verb} » n’a pas été reconnu comme infinitif français.` }, 422);
  }
  if (String(generated.verb || '').toLocaleLowerCase('fr').trim() !== verb || !Array.isArray(generated.rows)) {
    return json({ error: 'La conjugaison générée ne correspond pas au format attendu. Veuillez réessayer.' }, 502);
  }

  const found = new Set<string>();
  const rows: { verb: string; mood: string; tense: string; person: string | null; conjugation: string; notes: string | null }[] = [];
  const collectRows = (generatedRows: any[], requiredKeys: Set<string>) => {
    for (const row of generatedRows) {
      const key = `${row?.mood}|${row?.tense}|${row?.person ?? ''}`;
      if (!row || !requiredKeys.has(key) || found.has(key) || typeof row.conjugation !== 'string' || !row.conjugation.trim() || (row.notes != null && typeof row.notes !== 'string')) continue;
      found.add(key);
      rows.push({ verb, mood: row.mood, tense: row.tense, person: row.person ?? null, conjugation: row.conjugation.trim(), notes: row.notes || null });
    }
  };
  collectRows(generated.rows, expected);

  for (let attempt = 0; attempt < 2; attempt++) {
    const missingKeys = [...expected].filter(key => !found.has(key));
    if (!missingKeys.length) break;
    const repairPrompt = `You are an expert French conjugation dictionary. Complete the missing conjugation rows for the exact French infinitive ${JSON.stringify(verb)}.
Return only JSON shaped as {"rows": [{"mood":"...","tense":"...","person":"1s or null","conjugation":"...","notes":"... or null"}]}.
Return exactly one row for each required key and no other rows. Use null for person in infinitif and participe. For subjonctif notes, include the matching que phrase. Use French spelling and accents. Conjugate compound tenses correctly with the appropriate auxiliary and agreement where relevant.
Required keys (mood|tense|person, empty person means null): ${JSON.stringify(missingKeys)}`;
    const repairResult = await requestGeneration(repairPrompt);
    if ('error' in repairResult) return repairResult.error;
    if (Array.isArray(repairResult.generated?.rows)) collectRows(repairResult.generated.rows, new Set(missingKeys));
  }
  if (found.size !== expected.size) return json({ error: 'La conjugaison générée est incomplète. Veuillez réessayer.' }, 502);

  const insertResponse = await fetch(new URL('/rest/v1/conjugations', databaseUrl), {
    method: 'POST',
    headers: { ...restHeaders, 'content-type': 'application/json', prefer: 'return=minimal' },
    body: JSON.stringify(rows)
  });
  if (!insertResponse.ok) {
    const detail = await insertResponse.text();
    return json({ error: `Échec de l’insertion Supabase : ${detail.slice(0, 240)}` }, 502);
  }
  return json({ verb, insertedCount: rows.length });
}

async function validateConjugationTerm(term: string, geminiApiKey: string, authorization: string | null) {
  const verb = term.toLocaleLowerCase('fr').replace(/\s+/g, ' ');
  if (!verb || verb.length > 80 || !/^[a-zàâäéèêëîïôöùûüÿœæ]+(?:[ '\u2019-][a-zàâäéèëîïôöùûüÿœæ]+)*$/i.test(verb)) {
    return json({ isVerb: false });
  }

  const databaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!databaseUrl || !anonKey) return json({ error: 'Supabase credentials are not configured' }, 500);
  const authError = await requireAuthenticatedUser(databaseUrl, anonKey, authorization);
  if (authError) return authError;

  const prompt = `Is ${JSON.stringify(verb)} exactly a real French infinitive? Do not correct it. Return only JSON: {"isVerb": boolean, "verb": "exact infinitive or empty string"}.`;
  const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: 'application/json', temperature: 0 }
    })
  });
  const responseText = await response.text();
  let geminiData: any;
  try {
    geminiData = responseText ? JSON.parse(responseText) : null;
  } catch {
    return json({ error: `Gemini returned invalid JSON (${response.status})` }, 502);
  }
  if (!response.ok) return json({ error: geminiData?.error?.message || `Gemini request failed (${response.status})` }, response.status);

  const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!generatedText) return json({ error: 'Gemini returned no validation result.' }, 502);
  let generated: any;
  try {
    generated = JSON.parse(generatedText.replace(/^```json\s*|\s*```$/g, '').trim());
  } catch {
    return json({ error: 'Gemini returned an invalid validation result.' }, 502);
  }

  const isVerb = generated?.isVerb === true && String(generated.verb || '').toLocaleLowerCase('fr').trim() === verb;
  return json({ isVerb, verb: isVerb ? verb : null });
}

async function addChineseCharacters(input: unknown, geminiApiKey: string, authorization: string | null) {
  if (!Array.isArray(input) || input.length === 0 || input.length > 100 || input.some(character => typeof character !== 'string' || !/^\p{Script=Han}$/u.test(character))) {
    return json({ error: 'Provide between 1 and 100 individual Chinese characters.' }, 400);
  }

  const databaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  if (!databaseUrl || !serviceRoleKey || !anonKey) return json({ error: 'Supabase credentials are not configured' }, 500);
  const authError = await requireAuthenticatedUser(databaseUrl, anonKey, authorization);
  if (authError) return authError;

  const headers = { apikey: serviceRoleKey, authorization: `Bearer ${serviceRoleKey}` };
  const results = [];
  for (const character of [...new Set(input as string[])]) {
    try {
      const lookupUrl = new URL('/rest/v1/vocab_cn', databaseUrl);
      lookupUrl.search = new URLSearchParams({ term: `eq.${character}`, select: 'id,img', limit: '100' }).toString();
      const lookupResponse = await fetch(lookupUrl, { headers });
      if (!lookupResponse.ok) throw new Error(`Could not check existing entry (${lookupResponse.status}).`);
      const existing: { id: string; img: string | null }[] = await lookupResponse.json();
      const imageUrl = `https://www.hanzipi.com/pic/png/${encodeURIComponent(character)}.png`;

      if (existing.length) {
        const withoutImage = existing.filter(row => !row.img?.trim());
        for (const row of withoutImage) {
          const updateUrl = new URL('/rest/v1/vocab_cn', databaseUrl);
          updateUrl.search = new URLSearchParams({
            id: `eq.${row.id}`,
            img: row.img == null ? 'is.null' : `eq.${row.img}`
          }).toString();
          const updateResponse = await fetch(updateUrl, {
            method: 'PATCH',
            headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
            body: JSON.stringify({ img: imageUrl })
          });
          if (!updateResponse.ok) throw new Error(`Could not update image (${updateResponse.status}).`);
        }
        results.push({ term: character, status: withoutImage.length ? 'image-updated' : 'already-exists' });
        continue;
      }

      const prompt = `Create a simple Chinese-learning card for the single simplified Chinese character ${JSON.stringify(character)}.
Return only JSON with this shape: {"definition":"...","word":"...","sentence":"..."}.
Write the definition in very simple Chinese and include the character's pinyin and basic meaning. Give one common, simple Chinese word containing this character and one short, natural, beginner-friendly Chinese sentence containing the character.`;
      const geminiResponse = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${encodeURIComponent(geminiApiKey)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: 'application/json', temperature: 0.2 }
        })
      });
      const geminiText = await geminiResponse.text();
      let geminiData: any;
      try {
        geminiData = geminiText ? JSON.parse(geminiText) : null;
      } catch {
        throw new Error(`Gemini returned invalid JSON (${geminiResponse.status}).`);
      }
      if (!geminiResponse.ok) throw new Error(geminiData?.error?.message || `Gemini request failed (${geminiResponse.status}).`);
      const generatedText = geminiData?.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!generatedText) throw new Error('Gemini returned no character data.');

      let generated: any;
      try {
        generated = JSON.parse(generatedText.replace(/^```json\s*|\s*```$/g, '').trim());
      } catch {
        throw new Error('Gemini returned an invalid character card.');
      }
      if (typeof generated.definition !== 'string' || !generated.definition.trim() ||
          typeof generated.word !== 'string' || !generated.word.trim() ||
          typeof generated.sentence !== 'string' || !generated.sentence.trim()) {
        throw new Error('Gemini returned a character card with missing fields.');
      }

      const insertResponse = await fetch(new URL('/rest/v1/vocab_cn', databaseUrl), {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json', prefer: 'return=minimal' },
        body: JSON.stringify({
          term: character,
          definition: generated.definition.trim(),
          example: `组词：${generated.word.trim()}。例句：${generated.sentence.trim()}`,
          img: imageUrl,
          category: 'vocab'
        })
      });
      if (!insertResponse.ok) throw new Error(`Could not insert entry (${insertResponse.status}): ${(await insertResponse.text()).slice(0, 200)}`);
      results.push({ term: character, status: 'inserted' });
    } catch (error) {
      results.push({ term: character, status: 'failed', error: error instanceof Error ? error.message : 'Unexpected error.' });
    }
  }
  return json({ results });
}

async function requireAuthenticatedUser(databaseUrl: string, anonKey: string, authorization: string | null): Promise<Response | null> {
  const accessToken = authorization?.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!accessToken) return json({ error: 'Connectez-vous pour ajouter une conjugaison.' }, 401);
  const userResponse = await fetch(new URL('/auth/v1/user', databaseUrl), {
    headers: { apikey: anonKey, authorization: `Bearer ${accessToken}` }
  });
  if (!userResponse.ok) return json({ error: 'Votre session a expiré. Reconnectez-vous pour continuer.' }, 401);
  return null;
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { ...corsHeaders, 'content-type': 'application/json' } });
}
