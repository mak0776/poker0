export type Suit = 'S' | 'H' | 'D' | 'C';
export type Rank = 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card { suit: Suit; rank: Rank }

export type TrumpChoice = Suit | 'none' | 'dark';

export type Phase =
  | 'LOBBY'
  | 'TRUMP'        // сдающий выбирает козырь/бескозырку/вслепую
  | 'DECLARE'      // расписывание
  | 'PLAY'         // розыгрыш взяток
  | 'ROUND_END'
  | 'GAME_END';

export interface PublicPlayer {
  id: string; name: string; avatar: string;
  score: number; tricks: number; declared: number | null;
  connected: boolean; isDealer: boolean;
}

export interface GameStatePublic {
  code: string; phase: Phase; players: PublicPlayer[];
  dealerIndex: number; turnIndex: number; round: number;
  trump: TrumpChoice | null; darkRevealed: boolean;
  currentTrick: { playerId: string; card: Card }[];
  hand: Card[];               // только свои карты
  handSizes: Record<string, number>;
  lastTrickWinner: string | null;
  message: string;            // статус строкой
  targetScore: number;
  winnerId: string | null;
  log: string[];              // последние события (для чата-лога)
}

export interface GameConfig { targetScore: number; handSize: number }
