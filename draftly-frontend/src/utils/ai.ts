import type { StyleProfile } from '../store'

export async function extractStyleProfile(
  sentEmailBodies: string[],
  apiKey: string,
  model: string
): Promise<StyleProfile> {
  const sample = sentEmailBodies.slice(0, 20).join('\n---\n')

  const prompt = `Analyze these emails written by a user and extract their writing style. Return ONLY a valid JSON object with these exact fields:
{
  "avgLength": "short" | "medium" | "long",
  "toneLeaning": "formal" | "neutral" | "casual",
  "commonGreetings": [array of 2-3 common greeting phrases they use],
  "commonSignoffs": [array of 2-3 common sign-off phrases they use],
  "samplePhrases": [array of 3-5 characteristic phrases or sentence patterns they use]
}

Emails to analyze:
${sample}

Return ONLY the JSON object, no explanation.`

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 500,
      temperature: 0.3,
    }),
  })

  if (!res.ok) throw new Error('OpenAI API error during style extraction')

  const data = await res.json()
  const text = data.choices[0]?.message?.content || '{}'
  const clean = text.replace(/```json|```/g, '').trim()

  try {
    const parsed = JSON.parse(clean)
    return {
      ...parsed,
      sentEmailCount: sentEmailBodies.length,
      lastExtracted: Date.now(),
    }
  } catch {
    return {
      avgLength: 'medium',
      toneLeaning: 'neutral',
      commonGreetings: ['Hi', 'Hello'],
      commonSignoffs: ['Thanks', 'Best'],
      samplePhrases: [],
      sentEmailCount: sentEmailBodies.length,
      lastExtracted: Date.now(),
    }
  }
}

export async function generateDrafts(params: {
  emailThread: string
  styleProfile: StyleProfile | null
  tone: string
  variants: number
  creativity: 'low' | 'medium' | 'high'
  length: 'brief' | 'medium' | 'detailed'
  apiKey: string
  model: string
  senderName: string
}): Promise<string[]> {
  const { emailThread, styleProfile, tone, variants, creativity, length, apiKey, model, senderName } = params

  const tempMap = { low: 0.3, medium: 0.7, high: 1.1 }
  const lengthMap = { brief: '1-3 sentences', medium: '3-6 sentences', detailed: '6-10 sentences' }

  const styleContext = styleProfile
    ? `
Writing style context for ${senderName}:
- Typical length: ${styleProfile.avgLength} emails
- Natural tone leaning: ${styleProfile.toneLeaning}
- Common greetings they use: ${styleProfile.commonGreetings.join(', ')}
- Common sign-offs they use: ${styleProfile.commonSignoffs.join(', ')}
- Characteristic phrases: ${styleProfile.samplePhrases.join('; ')}
`
    : `Write as ${senderName}.`

  const prompt = `You are an email assistant for ${senderName}. Generate ${variants} distinct email repl${variants > 1 ? 'ies' : 'y'} to the following email thread.

${styleContext}

Requirements:
- Tone: ${tone}
- Length: ${lengthMap[length]}
- Match the user's natural writing style from the context above
- Reply only to the last email in the thread
- Do not include a subject line
- Do not add any explanation or label

${variants > 1 ? `Separate each variant with exactly "---VARIANT---" on its own line.` : ''}

Email thread:
${emailThread}

${variants > 1 ? `Generate ${variants} variants now:` : 'Generate the reply now:'}`

  const res = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 800 * variants,
      temperature: tempMap[creativity],
    }),
  })

  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error?.message || 'OpenAI API error')
  }

  const data = await res.json()
  const text = data.choices[0]?.message?.content || ''

  if (variants === 1) return [text.trim()]

  const parts = text.split('---VARIANT---').map((v: string) => v.trim()).filter(Boolean)
  return parts.length >= variants ? parts.slice(0, variants) : [text.trim()]
}
