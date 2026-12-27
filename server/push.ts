import * as webpush from 'web-push';
import type { Keys } from './db.js';

export interface Target { endpoint: string; p256dh: string; auth: string }
export interface Message { title: string; body: string; tag: string }
export type Send = (to: Target, message: Message) => Promise<'ok' | 'gone' | 'error'>;

/** Envía un aviso cifrado. "gone": el dispositivo ya no lo recibe y hay que borrarlo. */
export const sender = ({ publicKey, privateKey }: Keys): Send => async ({ endpoint, p256dh, auth }, message) => {
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), {
      vapidDetails: { subject: 'https://github.com/AgustinLuconi/Cielum', publicKey, privateKey }, TTL: 6 * 3600, urgency: 'high', timeout: 10_000,
    });
    return 'ok';
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) return 'gone';
    console.error('No se pudo enviar un aviso', code ?? e);
    return 'error';
  }
};
