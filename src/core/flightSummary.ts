// Build 56: resumo de fim de voo. Funções puras que montam o resumo
// mostrado no menu quando o jogador sai do voo e gravam o recorde.
export interface FlightSummaryInput {
  birdName: string;
  cityName: string;
  score: number;
  meals: number;
  poopHits: number;
  previousBest: number;
}

export interface FlightSummary {
  birdName: string;
  cityName: string;
  score: number;
  meals: number;
  poopHits: number;
  bestScore: number;
  newRecord: boolean;
}

function nonNegative(v: number): number {
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

// Sanitiza os números, sobe o recorde só quando o placar é maior e
// marca "novo recorde" quando o placar supera o recorde anterior.
export function buildFlightSummary(input: FlightSummaryInput): FlightSummary {
  const score = nonNegative(input.score);
  const previousBest = nonNegative(input.previousBest);
  const bestScore = Math.max(previousBest, score);
  return {
    birdName: input.birdName || 'Pássaro',
    cityName: input.cityName || 'Cidade',
    score,
    meals: nonNegative(input.meals),
    poopHits: nonNegative(input.poopHits),
    bestScore,
    newRecord: score > 0 && score > previousBest,
  };
}

// Linhas do resumo para a tela (uma por linha, sem HTML).
export function formatFlightSummaryLines(s: FlightSummary): string[] {
  const lines = [
    `${s.birdName} · ${s.cityName}`,
    `Placar: ${s.score} pts`,
    `${s.meals} ${s.meals === 1 ? 'refeição' : 'refeições'} · ${s.poopHits} ${s.poopHits === 1 ? 'acerto' : 'acertos'}`,
    `Recorde da cidade: ${s.bestScore} pts`,
  ];
  if (s.newRecord) lines.push('Novo recorde!');
  return lines;
}
