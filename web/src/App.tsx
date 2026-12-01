import { useEffect, useMemo, useRef, useState } from 'react';
import { socket, emitWithAck } from './socket';
import type { GameStatePublic, Card, Suit, TrumpChoice, PublicPlayer } from './types';
import { SUIT_SYMBOL, SUIT_COLOR, RANK_LABEL, validPlaysClient } from './types';
import { saveSession, loadSession, clearSession } from './storage';

const EMOJIS = ['👍', '😂', '🤔', '😱', '🎉', '💀', '🔥', '🍀'];

export default function App() {
  const [state, setState] = useState<GameStatePublic | null>(null);
  const [playerId, setPlayerId] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [name, setName] = useState(() => loadSession()?.name || '');

  useEffect(() => {
    const onState = (s: GameStatePublic) => { setState(s); setError(''); };
    socket.on('state', onState);
    socket.on('connect', async () => {
      const s = loadSession();
      if (s) {
        const res = await emitWithAck('reconnect', s);
        if (res?.error) clearSession();
        else { setPlayerId(s.playerId); }
      }
    });
    return () => { socket.off('state', onState); };
  }, []);

  const act = async (event: string, payload: any) => {
    const res = await emitWithAck(event, { playerId, ...payload });
    if (res?.error) setError(res.error);
    return res;
  };

  if (!state || !playerId || !state.players.some(p => p.id === playerId)) {
    return <Home name={name} setName={setName} onEnter={(code, pid) => {
      setPlayerId(pid); saveSession(code, pid, name);
    }} error={error} />;
  }

  return <GameRoom state={state} playerId={playerId} act={act} error={error}
    onLeave={() => { clearSession(); setPlayerId(''); setState(null); act('leaveRoom', {}); }} />;
}

function Home({ name, setName, onEnter, error }: any) {
  const [mode, setMode] = useState<'menu' | 'join'>('menu');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const res = await emitWithAck('createRoom', { name: name.trim() });
    setBusy(false);
    if (res?.error) return;
    onEnter(res.code, res.playerId);
  };
  const join = async () => {
    if (!name.trim() || code.trim().length < 4) return;
    setBusy(true);
    const res = await emitWithAck('joinRoom', { name: name.trim(), code: code.trim().toUpperCase() });
    setBusy(false);
    if (res?.error) return;
    onEnter(res.code, res.playerId);
  };

  return (
    <div className="screen center">
      <div className="logo">🂡</div>
      <h1>Расписной покер</h1>
      <p className="muted">2–6 друзей · онлайн · взятки и козыри</p>
      <input className="input" placeholder="Твоё имя" value={name} maxLength={16}
        onChange={e => setName(e.target.value)} />
      {mode === 'menu' ? (
        <>
          <button className="btn primary" disabled={!name.trim() || busy} onClick={create}>Создать комнату</button>
          <button className="btn" onClick={() => setMode('join')}>Войти по коду</button>
        </>
      ) : (
        <>
          <input className="input code" placeholder="Код комнаты (5 букв)" value={code} maxLength={5}
            onChange={e => setCode(e.target.value.toUpperCase())} />
          <button className="btn primary" disabled={busy || code.trim().length < 4 || !name.trim()} onClick={join}>Войти</button>
          <button className="btn" onClick={() => setMode('menu')}>Назад</button>
        </>
      )}
      {error && <div className="error">{error}</div>}
    </div>
  );
}

function GameRoom({ state, playerId, act, error, onLeave }: any) {
  const me = state.players.find((p: PublicPlayer) => p.id === playerId);
  const isHost = state.players[0]?.id === playerId;
  const myTurn = state.players[state.turnIndex]?.id === playerId;

  const trumpSuit: Suit | null = state.trump && state.trump !== 'none' && state.trump !== 'dark' ? state.trump as Suit : null;
  const lead = state.currentTrick[0]?.card ?? null;
  const allowed = useMemo(
    () => state.phase === 'PLAY' && myTurn ? validPlaysClient(state.hand, lead, trumpSuit) : [],
    [state, myTurn, lead, trumpSuit]
  );
  const canPlay = (c: Card) => allowed.some(a => a.suit === c.suit && a.rank === c.rank);

  return (
    <div className="screen">
      <Header state={state} me={me} onLeave={onLeave} />
      <TurnTimer key={`${state.round}-${state.phase}-${state.turnIndex}-${state.currentTrick.length}`} active={state.phase === 'PLAY' || state.phase === 'DECLARE' || state.phase === 'TRUMP'} />

      <div className="status">{state.message}</div>

      {state.phase === 'LOBBY' && (
        <div className="panel center">
          <div className="code-big">{state.code}</div>
          <p className="muted">Скажи друзьям код — они введут его на главном экране</p>
          <button className="btn" onClick={() => navigator.clipboard?.writeText(state.code)}>Скопировать код</button>
          {isHost && <button className="btn primary big" onClick={() => act('startGame', {})}>Начать игру ({state.players.length})</button>}
        </div>
      )}

      {state.phase === 'TRUMP' && myTurn && (
        <div className="panel">
          <h3>Выбери козырь</h3>
          <div className="row wrap">
            {(['S', 'H', 'D', 'C'] as Suit[]).map(s => (
              <button key={s} className="btn trump" style={{ color: SUIT_COLOR[s] }}
                onClick={() => act('chooseTrump', { choice: s as TrumpChoice })}>{SUIT_SYMBOL[s]} Козырь</button>
            ))}
          </div>
          <div className="row wrap">
            <button className="btn" onClick={() => act('chooseTrump', { choice: 'none' })}>Без козыря</button>
            <button className="btn" onClick={() => act('chooseTrump', { choice: 'dark' })}>🎲 Вслепую</button>
          </div>
        </div>
      )}

      {state.phase === 'DECLARE' && myTurn && (
        <div className="panel center">
          <h3>Сколько взяток возьмёшь?</h3>
          <div className="row">
            {[0, 1, 2, 3, 4, 5].map(v => <button key={v} className="btn num" onClick={() => act('declare', { value: v })}>{v}</button>)}
          </div>
        </div>
      )}

      {(state.phase === 'ROUND_END' || state.phase === 'GAME_END') && (
        <div className="panel center">
          {state.phase === 'GAME_END' && (
            <h2>🏆 Победил {state.players.find((p: PublicPlayer) => p.id === state.winnerId)?.name}</h2>
          )}
          <table className="scores">
            <thead><tr><th></th><th>Игрок</th><th>Записал</th><th>Взял</th><th>Очки</th></tr></thead>
            <tbody>
              {state.players.map((p: PublicPlayer) => (
                <tr key={p.id} className={p.id === state.winnerId ? 'winner' : ''}>
                  <td>{p.avatar}</td><td>{p.name}{p.isDealer ? ' 🎩' : ''}</td>
                  <td>{p.declared ?? '—'}</td><td>{p.tricks}</td><td>{p.score}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {isHost && <button className="btn primary big" onClick={() => act('nextRound', {})}>
            {state.phase === 'GAME_END' ? 'Новая игра' : 'Следующий раунд'}</button>}
        </div>
      )}

      <TrickArea state={state} playerId={playerId} />

      {state.phase === 'PLAY' && (
        <div className="hand">
          {state.hand.map((c: Card, i: number) => (
            <CardView key={`${c.suit}${c.rank}`} card={c} small={false}
              playable={myTurn && canPlay(c)}
              onClick={() => { if (myTurn && canPlay(c)) act('playCard', { card: c }); }} />
          ))}
        </div>
      )}

      <EmojiBar onSend={(e) => act('sendEmoji', { emoji: e })} />
      <LogPanel log={state.log} />
      {error && <div className="error">{error}</div>}
    </div>
  );
}

function Header({ state, me, onLeave }: any) {
  return (
    <div className="header">
      <div className="chips">
        <span className="chip">Комната {state.code}</span>
        <span className="chip">Раунд {state.round}</span>
        {state.trump && <span className="chip gold">
          {state.trump === 'none' ? 'БК' : SUIT_SYMBOL[state.trump as Suit]}
          {state.darkRevealed ? ' (вслепую)' : ''}</span>}
        <span className="chip">Цель {state.targetScore}</span>
      </div>
      <div className="players">
        {state.players.map((p: PublicPlayer) => (
          <div key={p.id} className={`player ${p.connected ? '' : 'offline'}`}>
            <span className="avatar">{p.avatar}</span>
            <span className="pname">{p.name}{p.isDealer ? '🎩' : ''}</span>
            <span className="pstats">{p.score}оч · {p.declared === null ? '—' : p.declared}з/{p.tricks}в</span>
          </div>
        ))}
      </div>
      <button className="btn tiny" onClick={onLeave}>Выйти</button>
    </div>
  );
}

function TrickArea({ state, playerId }: any) {
  if (state.phase !== 'PLAY' && state.phase !== 'ROUND_END') return null;
  const n = state.currentTrick.length;
  return (
    <div className="trick">
      {n === 0
        ? <span className="muted">Раздача карт на руках · ходит {state.players[state.turnIndex]?.avatar} {state.players[state.turnIndex]?.name}</span>
        : state.currentTrick.map((t: any) => {
            const p = state.players.find((q: PublicPlayer) => q.id === t.playerId);
            const win = state.lastTrickWinner === t.playerId && n === state.players.length;
            return (
              <div key={t.playerId} className={`trickcard ${win ? 'won' : ''}`}>
                <CardView card={t.card} small />
                <div className="muted tiny">{p?.avatar} {p?.name}{t.playerId === playerId ? ' (ты)' : ''}</div>
              </div>
            );
          })}
    </div>
  );
}

function CardView({ card, small, playable, onClick }: any) {
  return (
    <div className={`card ${small ? 'small' : ''} ${playable ? 'playable' : ''}`} onClick={onClick}
      style={{ color: SUIT_COLOR[card.suit as Suit] }}>
      <div className="rank">{RANK_LABEL[card.rank]}</div>
      <div className="suit">{SUIT_SYMBOL[card.suit as Suit]}</div>
    </div>
  );
}

function EmojiBar({ onSend }: any) {
  return (
    <div className="emojibar">
      {EMOJIS.map(e => <button key={e} className="emoji" onClick={() => onSend(e)}>{e}</button>)}
    </div>
  );
}

function LogPanel({ log }: any) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollTo(0, ref.current.scrollHeight); }, [log]);
  return (
    <div className="log" ref={ref}>
      {log.map((l: string, i: number) => <div key={i}>{l}</div>)}
    </div>
  );
}

function TurnTimer({ active }: { active: boolean }) {
  const [left, setLeft] = useState(30);
  useEffect(() => {
    if (!active) return;
    setLeft(30);
    const t = setInterval(() => setLeft(v => (v > 0 ? v - 1 : 0)), 1000);
    return () => clearInterval(t);
  }, [active]);
  if (!active) return null;
  return <div className={`timer ${left <= 5 ? 'hot' : ''}`}>{left}</div>;
}
