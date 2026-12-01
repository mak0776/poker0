import { io, Socket } from 'socket.io-client';

// По умолчанию — тот же origin (сервер отдаёт web сам).
// Для локальной разработки можно задать VITE_SERVER_URL.
const SERVER_URL = import.meta.env.VITE_SERVER_URL || undefined;

export const socket: Socket = io(SERVER_URL, { transports: ['websocket', 'polling'] });

export function emitWithAck<T = any>(event: string, payload: any): Promise<T> {
  return new Promise((resolve) => {
    socket.timeout(8000).emit(event, payload, (err: any, res: T) => {
      resolve(err ? ({ error: 'Нет связи с сервером' } as T) : res);
    });
  });
}
