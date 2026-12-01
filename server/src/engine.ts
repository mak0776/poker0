import type { Card, Suit, Rank, TrumpChoice, GameConfig } from './types.js';

export const SUITS: Suit[] = ['S', 'H', 'D', 'C'];
export const RANKS: Rank[] = [6, 7, 8, 9, 10, 11, 12, 13, 14];

export function newDeck(): Card[] {
  const d: Card[] = [];
  for (const s of SUITS) for (const r of RANKS) d.push({ suit: s, rank: r });
  return d;
}

export function shuffle<T>(a: T[]): T[] {
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function cardBeats(a: Card, b: Card, leadSuit: Suit, trump: Suit | null): boolean {
  const aT = trump !== null && a.suit === trump;
  const bT = trump !== null && b.suit === trump;
  if (aT && !bT) return true;
  if (!aT && bT) return false;
  if (a.suit === b.suit) return a.rank > b.rank;
  return a.suit === leadSuit; // b не козырь и не масть хода — побеждает масть хода
}

export function validPlays(hand: Card[], lead: Card | null, trump: Suit | null): Card[] {
  if (!lead) return hand;
  const follow = hand.filter(c => c.suit === lead.suit);
  if (follow.length > 0) return follow;
  if (trump) {
    const trumps = hand.filter(c => c.suit === trump);
    if (trumps.length > 0) return trumps;
  }
  return hand;
}

export function resolveTrick(cards: { card: Card }[], trump: Suit | null): number {
  // вернуть индекс победителя
  const leadSuit = cards[0].card.suit;
  let best = 0;
  for (let i = 1; i < cards.length; i++) {
    if (cardBeats(cards[i].card, cards[best].card, leadSuit, trump)) best = i;
  }
  return best;
}

export function scoreRound(declared: number, taken: number): number {
  return taken === declared ? (declared === 0 ? 10 : 10 + declared * declared) : -Math.abs(taken - declared);
}

export const DEFAULT_CONFIG: GameConfig = { targetScore: 100, handSize: 5 };
