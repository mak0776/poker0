import { newDeck, shuffle, validPlays, resolveTrick, scoreRound, DEFAULT_CONFIG } from './engine.js';
import type { Card, Suit, TrumpChoice, Phase, PublicPlayer, GameStatePublic, GameConfig } from './types.js';

interface Player {
  id: string; name: string; avatar: string; socketId: string;
  hand: Card[]; score: number; tricks: number; declared: number | null;
  connected: boolean;
}

const AVATARS = ['🦊','🐺','🦅','🐻','🦉','🐯'];

export class Game {
  code: string;
  phase: Phase = 'LOBBY';
  players: Player[] = [];
  config: GameConfig = { ...DEFAULT_CONFIG };
  round = 0;
  dealerIndex = 0;
  turnIndex = 0;
  trump: TrumpChoice | null = null;
  darkRevealed = false;
  deck: Card[] = [];
  currentTrick: { playerId: string; card: Card }[] = [];
  trickLeaderIndex = 0;
  lastTrickWinner: string | null = null;
  winnerId: string | null = null;
  log: string[] = [];
  declareSum = 0;
  lastActionAt = Date.now();

  constructor(code: string, config?: Partial<GameConfig>) {
    this.code = code;
    Object.assign(this.config, config ?? {});
  }

  addPlayer(id: string, name: string, socketId: string): string | null {
    if (this.phase !== 'LOBBY') return 'Игра уже началась';
    if (this.players.length >= 6) return 'Комната заполнена (максимум 6)';
    const p: Player = {
      id, name: name.slice(0, 16) || 'Игрок', avatar: AVATARS[this.players.length % AVATARS.length],
      socketId, hand: [], score: 0, tricks: 0, declared: null, connected: true,
    };
    this.players.push(p);
    this.say(`${p.avatar} ${p.name} вошёл в комнату`);
    return null;
  }

  say(msg: string) {
    this.log.push(msg);
    if (this.log.length > 60) this.log.shift();
  }

  get current() { return this.players[this.turnIndex]; }
  get dealer() { return this.players[this.dealerIndex]; }

  start(playerId: string): string | null {
    if (this.players[0]?.id !== playerId) return 'Начать игру может только хозяин комнаты';
    if (this.players.length < 2) return 'Нужно минимум 2 игрока';
    this.players.forEach(p => { p.score = 0; });
    this.round = 0;
    this.startRound();
    return null;
  }

  startRound() {
    this.round++;
    this.deck = shuffle(newDeck());
    const n = this.config.handSize;
    this.players.forEach(p => {
      p.hand = this.deck.splice(0, n);
      p.hand.sort((a, b) => a.suit.localeCompare(b.suit) || a.rank - b.rank);
      p.tricks = 0; p.declared = null;
    });
    this.trump = null; this.darkRevealed = false;
    this.currentTrick = []; this.declareSum = 0;
    this.phase = 'TRUMP';
    this.turnIndex = this.dealerIndex;
    this.trickLeaderIndex = (this.dealerIndex + 1) % this.players.length;
    this.lastTrickWinner = null;
    this.say(`— Раунд ${this.round}. Сдаёт ${this.dealer.avatar} ${this.dealer.name} —`);
    this.touch();
  }

  touch() { this.lastActionAt = Date.now(); }

  chooseTrump(playerId: string, choice: TrumpChoice): string | null {
    if (this.phase !== 'TRUMP') return 'Сейчас нельзя выбирать козырь';
    if (this.current.id !== playerId) return 'Не ваш ход';
    this.trump = choice;
    if (choice === 'dark') {
      const suits: Suit[] = ['S', 'H', 'D', 'C'];
      this.trump = suits[Math.floor(Math.random() * 4)];
      this.darkRevealed = true;
    }
    const tName = this.trumpName(this.trump);
    this.say(`${this.current.avatar} ${this.current.name} объявил: ${tName}`);
    this.phase = 'DECLARE';
    this.turnIndex = this.trickLeaderIndex;
    this.touch();
    return null;
  }

  trumpName(t: TrumpChoice | Suit | null): string {
    if (t === 'none') return 'бескозырная игра';
    return `козырь: ${this.suitSymbol(t as Suit)}`;
  }

  suitSymbol(s: Suit): string {
    return { S: '♠', H: '♥', D: '♦', C: '♣' }[s];
  }

  declare(playerId: string, value: number): string | null {
    if (this.phase !== 'DECLARE') return 'Сейчас не этап расписывания';
    if (this.current.id !== playerId) return 'Не ваш ход';
    const p = this.current;
    const max = this.config.handSize;
    if (!Number.isInteger(value) || value < 0 || value > max) return `Допустимо 0..${max}`;
    const isLast = this.players.filter(q => q.declared === null).length === 1;
    if (isLast && this.declareSum + value === max) {
      return `Запрещено: сумма записок должна отличаться от ${max}`;
    }
    p.declared = value;
    this.declareSum += value;
    this.say(`${p.avatar} ${p.name} записал: ${value}`);
    const next = this.players.findIndex(q => q.declared === null);
    if (next === -1) {
      this.phase = 'PLAY';
      this.turnIndex = this.trickLeaderIndex;
      this.say('Разыгрываем взятки. Ходит ' + this.current.name);
    } else {
      this.turnIndex = next;
    }
    this.touch();
    return null;
  }

  playCard(playerId: string, card: Card): string | null {
    if (this.phase !== 'PLAY') return 'Сейчас нельзя ходить';
    if (this.current.id !== playerId) return 'Не ваш ход';
    const p = this.current;
    const idx = p.hand.findIndex(c => c.suit === card.suit && c.rank === card.rank);
    if (idx === -1) return 'У вас нет такой карты';
    const lead = this.currentTrick[0]?.card ?? null;
    const trumpSuit: Suit | null = this.trump === 'none' ? null : (this.trump as Suit);
    const allowed = validPlays(p.hand, lead, trumpSuit);
    if (!allowed.some(c => c.suit === card.suit && c.rank === card.rank)) {
      return 'Нужно сносить масть (или козырять, если масти нет)';
    }
    p.hand.splice(idx, 1);
    this.currentTrick.push({ playerId, card });
    this.touch();
    if (this.currentTrick.length === this.players.length) {
      const w = resolveTrick(this.currentTrick, trumpSuit);
      const winnerId = this.currentTrick[w].playerId;
      const wp = this.players.find(q => q.id === winnerId)!;
      wp.tricks++;
      this.lastTrickWinner = winnerId;
      this.say(`Взятку взял ${wp.avatar} ${wp.name} (${this.currentTrick.map(t => this.cardName(t.card)).join(', ')})`);
      this.currentTrick = [];
      if (wp.hand.length === 0) {
        this.endRound();
      } else {
        this.turnIndex = this.players.findIndex(q => q.id === winnerId);
        this.trickLeaderIndex = this.turnIndex;
      }
    } else {
      this.turnIndex = (this.turnIndex + 1) % this.players.length;
    }
    return null;
  }

  cardName(c: Card): string {
    const r = { 6: '6', 7: '7', 8: '8', 9: '9', 10: '10', 11: 'J', 12: 'Q', 13: 'K', 14: 'A' }[c.rank];
    return r + this.suitSymbol(c.suit);
  }

  endRound() {
    const lines: string[] = [];
    for (const p of this.players) {
      const delta = scoreRound(p.declared ?? 0, p.tricks);
      p.score += delta;
      lines.push(`${p.avatar} ${p.name}: записал ${p.declared}, взял ${p.tricks} → ${delta > 0 ? '+' : ''}${delta} (всего ${p.score})`);
    }
    this.say('Подсчёт: ' + lines.join(' | '));
    const winner = this.players.find(p => p.score >= this.config.targetScore);
    if (winner) {
      // побеждает лучший счёт среди достигших цели
      const best = Math.max(...this.players.filter(p => p.score >= this.config.targetScore).map(p => p.score));
      this.winnerId = this.players.filter(p => p.score === best).sort((a, b) => b.score - a.score)[0].id;
      this.phase = 'GAME_END';
      const wp = this.players.find(p => p.id === this.winnerId)!;
      this.say(`🏆 Победил ${wp.avatar} ${wp.name} со счётом ${wp.score}!`);
    } else {
      this.phase = 'ROUND_END';
    }
    this.touch();
  }

  nextRound(playerId: string): string | null {
    if (this.phase !== 'ROUND_END' && this.phase !== 'GAME_END') return 'Сейчас нельзя';
    if (this.players[0]?.id !== playerId) return 'Только хозяин комнаты';
    if (this.phase === 'GAME_END') {
      this.players.forEach(p => { p.score = 0; });
      this.round = 0;
      this.winnerId = null;
    }
    this.dealerIndex = (this.dealerIndex + 1) % this.players.length;
    this.startRound();
    return null;
  }

  reconnect(playerId: string, socketId: string) {
    const p = this.players.find(q => q.id === playerId);
    if (p) { p.socketId = socketId; p.connected = true; this.say(`${p.avatar} ${p.name} вернулся`); this.touch(); }
  }

  disconnect(socketId: string) {
    const p = this.players.find(q => q.socketId === socketId);
    if (p) { p.connected = false; this.say(`${p.avatar} ${p.name} отключился`); }
  }

  leave(playerId: string) {
    const i = this.players.findIndex(q => q.id === playerId);
    if (i >= 0) {
      if (this.phase === 'LOBBY') this.players.splice(i, 1);
      else this.players[i].connected = false;
      this.say('Игрок покинул комнату');
      // если игра ломается без игрока — возврат в лобби
      if (this.phase !== 'LOBBY' && this.players.filter(q => q.connected).length < 2) {
        this.phase = 'LOBBY';
        this.say('Не хватает игроков — возврат в лобби');
      }
    }
  }

  stateFor(playerId: string): GameStatePublic {
    const me = this.players.find(p => p.id === playerId);
    const pub: PublicPlayer[] = this.players.map((p, i) => ({
      id: p.id, name: p.name, avatar: p.avatar, score: p.score, tricks: p.tricks,
      declared: p.declared, connected: p.connected, isDealer: i === this.dealerIndex,
    }));
    const status = this.statusLine();
    return {
      code: this.code, phase: this.phase, players: pub,
      dealerIndex: this.dealerIndex, turnIndex: this.turnIndex, round: this.round,
      trump: this.darkRevealed || this.phase === 'ROUND_END' || this.phase === 'GAME_END' ? this.trump : this.trump,
      darkRevealed: this.darkRevealed,
      currentTrick: this.currentTrick,
      hand: me ? me.hand : [],
      handSizes: Object.fromEntries(this.players.map(p => [p.id, p.hand.length])),
      lastTrickWinner: this.lastTrickWinner,
      message: status,
      targetScore: this.config.targetScore,
      winnerId: this.winnerId,
      log: this.log.slice(-30),
    };
  }

  statusLine(): string {
    switch (this.phase) {
      case 'LOBBY': return 'Ожидание игроков в лобби';
      case 'TRUMP': return `${this.current.avatar} ${this.current.name} выбирает козырь`;
      case 'DECLARE': return `Расписывание: ход ${this.current.avatar} ${this.current.name}`;
      case 'PLAY': return `Ходит ${this.current.avatar} ${this.current.name}`;
      case 'ROUND_END': return 'Раунд завершён. Хозяин может начать следующий';
      case 'GAME_END': return 'Игра окончена!';
    }
  }
}
