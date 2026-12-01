export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export interface Card { suit: Suit; rank: Rank }
export type TrumpChoice = Suit | 'none' | 'dark';

export interface PublicPlayer {
  id: string; name: string; avatar: string;
  score: number; tricks: number; declared: number | null;
  connected: boolean; isDealer: boolean;
}

export interface GameStatePublic {
  code: string;
  phase: 'LOBBY' | 'TRUMP' | 'DECLARE' | 'PLAY' | 'ROUND_END' | 'GAME_END';
  players: PublicPlayer[];
  dealerIndex: number; turnIndex: number; round: number;
  trump: TrumpChoice | null; darkRevealed: boolean;
  currentTrick: { playerId: string; card: Card }[];
  hand: Card[];
  handSizes: Record<string, number>;
  lastTrickWinner: string | null;
  message: string;
  targetScore: number;
  winnerId: string | null;
  log: string[];
}

export const SUIT_SYMBOL: Record<Suit, string> = { S: '♠', H: '♥', D: '♦', C: '♣' };
export const SUIT_COLOR: Record<Suit, string> = { S: '#1a1a1a', H: '#c0392b', D: '#c0392b', C: '#1a1a1a' };
export const RANK_LABEL: Record<number, string> = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' };

// правила взятки — дублируются на клиенте ТОЛЬКО для подсветки доступных карт;
// авторитетное решение принимает сервер
export function validPlaysClient(hand: Card[], lead: Card | null, trump: Suit | null): Card[] {
  if (!lead) return hand;
  const follow = hand.filter(c => c.suit === lead.suit);
  if (follow.length) return follow;
  if (trump) {
    const tr = hand.filter(c => c.suit === trump);
    if (tr.length) return tr;
  }
  return hand;
}
