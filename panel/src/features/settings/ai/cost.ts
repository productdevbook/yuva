import type { Ai, AiInbox, AiModelChoice, AiModelPrices } from "@/lib/api"

const ANSWERS = 3
const THOUSAND = 1_000

const WHOLE = { economy: 30_000, stronger: 3_000 }
const LANGUAGE: Record<string, number> = { en: 1, de: 1.15 }
const OTHER_LANGUAGE = 1.3
const REGIONAL = 1.1

const ABOUT = 1_200
const CONVERSATION = 600
const PASSAGES = 2_400
const ANSWER = 300
const THINKING = 300
const TITLE = 18
const TITLES_MAX = 10_000
const UNDERSTAND = { rules: 500, output: 250 }
const CHECK = { input: 2_200, output: 100 }

export function fitsWhole(model: AiModelChoice, tokens: number) {
  return tokens <= WHOLE[model]
}

function call(p: AiModelPrices, cached: number, input: number, output: number) {
  const rest = input * p.input + output * p.output
  return { cold: cached * p.cache_write + rest, warm: cached * p.cache_read + rest }
}

export function measuredCost({ measured }: Pick<AiInbox, "measured">, model: AiModelChoice) {
  const found = measured?.find((m) => m.model === model)
  return found && { cost: found.average_cost_usd * ANSWERS * THOUSAND, answers: found.answers }
}

export function conversationsCost(ai: Ai, agent: AiInbox, model: AiModelChoice, locale: string) {
  const { connection } = ai
  const { customer_passages, customer_tokens, articles, documents } = agent.knowledge
  const models = ai.providers.find((p) => p.provider === connection?.provider)?.models
  const economy = models?.find((m) => m.choice === "economy")?.prices
  const prices = models?.find((m) => m.choice === model)?.prices
  if (!connection || !economy || !prices || customer_passages === 0) return undefined
  const words = LANGUAGE[locale.toLowerCase().split("-")[0]] ?? OTHER_LANGUAGE
  const output = ANSWER + (connection.provider === "anthropic" && model === "stronger" ? THINKING : 0)
  const calls = [call(economy, 0, CHECK.input * words, CHECK.output * words)]
  if (fitsWhole(model, customer_tokens))
    calls.push(call(prices, ABOUT * words + customer_tokens, CONVERSATION * words, output * words))
  else {
    const titles = UNDERSTAND.rules + Math.min(TITLES_MAX, TITLE * (articles + documents))
    calls.push(
      call(economy, titles * words, CONVERSATION * words, UNDERSTAND.output * words),
      call(prices, ABOUT * words, (CONVERSATION + PASSAGES) * words, output * words)
    )
  }
  const cold = calls.reduce((n, c) => n + c.cold, 0)
  const warm = calls.reduce((n, c) => n + c.warm, 0)
  const perThousand = (connection.region && connection.region !== "global" ? REGIONAL : 1) / THOUSAND
  return { low: (cold + (ANSWERS - 1) * warm) * perThousand, high: ANSWERS * cold * perThousand }
}
