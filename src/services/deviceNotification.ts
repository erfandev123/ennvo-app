/**
 * Web Browser & Service Worker Notification Service
 */
import { playNotificationSound, playIncomingRingtone } from './soundService';
import { formatMediaUrl } from '../utils';
import { useAppStore } from '../store';

export interface DeviceNotificationOptions {
  title: string;
  body: string;
  icon?: string;
  badge?: string;
  tag?: string;
  data?: any;
  type?: 'message' | 'like' | 'comment' | 'follow' | 'activity';
}

class DeviceNotificationService {
  private hasPrompted = false;

  constructor() {
    if (typeof window !== 'undefined') {
      const handleFirstInteraction = () => {
        if ('Notification' in window && (Notification.permission as string) === 'default') {
          this.requestPermission().catch(() => {});
        }
        window.removeEventListener('click', handleFirstInteraction);
        window.removeEventListener('touchstart', handleFirstInteraction);
        window.removeEventListener('keydown', handleFirstInteraction);
      };
      window.addEventListener('click', handleFirstInteraction, { once: true, passive: true });
      window.addEventListener('touchstart', handleFirstInteraction, { once: true, passive: true });
      window.addEventListener('keydown', handleFirstInteraction, { once: true, passive: true });
    }
  }

  public async requestPermission(): Promise<boolean> {
    if (typeof window === 'undefined' || !('Notification' in window)) return false;

    if ((Notification.permission as string) === 'granted') return true;

    if ((Notification.permission as string) !== 'denied' && !this.hasPrompted) {
      this.hasPrompted = true;
      try {
        const result = await Notification.requestPermission();
        return result === 'granted';
      } catch (err) {
        console.warn('Failed to request notification permission:', err);
      }
    }

    return (Notification.permission as string) === 'granted';
  }

  public show(options: DeviceNotificationOptions): void {
    if (typeof window === 'undefined') return;

    const title = options.title || 'Ennvo';
    const body = options.body || '';
    const hasAvatar = !!options.icon && options.icon !== '/icon-192.png?v=8';
    const icon = hasAvatar ? formatMediaUrl(options.icon) : (options.icon || '/icon-192.png?v=8');
    const tag = options.tag || `ennvo-${Date.now()}`;
    const type = options.type || 'activity';
    const isCall = tag.startsWith('call-') || type === ('call' as any);

    try {
      if (isCall) {
        playIncomingRingtone();
      } else {
        playNotificationSound();
      }
    } catch {
      // ignore audio autoplay restrictions
    }

    try {
      if ('vibrate' in navigator && (type === 'activity' || type === 'message')) {
        navigator.vibrate([120, 80, 120]);
      }
    } catch {
      // ignore
    }

    if ('Notification' in window && (Notification.permission as string) === 'granted') {
      try {
        const notifOptions: any = {
          body,
          icon,
          badge: '/icon-192.png?v=8',
          tag,
          renotify: true,
          silent: false,
          requireInteraction: isCall,
          vibrate: isCall ? [300, 150, 300, 150, 450] : [100, 50, 100],
          data: options.data,
        };
        const notif = new Notification(title, notifOptions);

        notif.onclick = () => {
          try {
            window.focus();
            notif.close();
            const store = useAppStore.getState();
            if (options.data?.convId) {
              store.pushPage('messages');
              store.setActiveChat(options.data.convId);
              return;
            }
            if (options.data?.url) {
              const open = (window as any).__ennvoOpenLink;
              if (typeof open === 'function') open(options.data.url);
              else window.location.href = options.data.url;
            }
          } catch {
            // ignore
          }
        };
      } catch {
        if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
          navigator.serviceWorker.ready.then((reg) => {
            const swOptions: any = {
              body,
              icon,
              badge: '/icon-192.png?v=8',
              tag,
              requireInteraction: isCall,
              vibrate: isCall ? [300, 150, 300, 150, 450] : [100, 50, 100],
              data: options.data,
            };
            reg.showNotification(title, swOptions);
          });
        }
      }
    } else if ('Notification' in window && (Notification.permission as string) === 'default') {
      this.requestPermission();
    }
  }
}

export const deviceNotification = new DeviceNotificationService();
