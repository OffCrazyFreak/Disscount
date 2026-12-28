const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

// A full request has taken 150 to 270 seconds.
const TIMEOUT_MS = 420_000;

/** The key is refused or the project is billed: nothing more may be sent with it. */
export class KeyRefused extends Error {}

function textOf(events: string) {
  let text = "";

  for (const line of events.split("\n")) {
    if (!line.startsWith("data: ")) continue;

    const event = JSON.parse(line.slice(6)) as {
      candidates?: {
        content?: { parts?: { text?: string; thought?: boolean }[] };
      }[];
    };

    for (const part of event.candidates?.[0]?.content?.parts ?? []) {
      if (!part.thought) text += part.text ?? "";
    }
  }

  return text;
}

/** One request; streamed, so a long answer does not hit fetch's five-minute wait for headers. */
export async function askGemini(key: string, model: string, prompt: string) {
  const response = await fetch(
    `${BASE}/${model}:streamGenerateContent?alt=sse`,
    {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          maxOutputTokens: 65_536,
          temperature: 0,
          thinkingConfig: { thinkingLevel: "low" },
        },
      }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );
  const body = await response.text();

  if (!response.ok) {
    const failure = `${model} answered HTTP ${response.status}: ${body.slice(0, 300)}`;

    if ([401, 402, 403].includes(response.status))
      throw new KeyRefused(failure);

    throw new Error(failure);
  }

  return textOf(body);
}
