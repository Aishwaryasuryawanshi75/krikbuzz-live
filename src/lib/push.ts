import { api } from './api';

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const buffer = new ArrayBuffer(rawData.length);
  const outputArray = new Uint8Array(buffer);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToWicketAlerts(matchId: string): Promise<{ enabled: boolean; message: string }> {
  if (!('Notification' in window)) {
    return { enabled: false, message: 'Notifications are not supported in this browser.' };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { enabled: false, message: 'Notification permission was denied.' };
  }

  try {
    if ('serviceWorker' in navigator && 'PushManager' in window) {
      const reg = await navigator.serviceWorker.ready;
      const { configured, publicKey } = await api.getVapidPublicKey();
      if (configured && publicKey) {
        const sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(publicKey),
        });
        await api.savePushSubscription(sub.toJSON(), matchId);
        return { enabled: true, message: 'Push alerts enabled for every wicket!' };
      }
    }
  } catch {
    // Fall back to foreground browser notifications when push service is blocked
  }

  return { enabled: true, message: 'Wicket alerts enabled (in-browser notifications).' };
}

export function showLocalWicketNotification(title: string, body: string): void {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  try {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.ready
        .then((reg) =>
          reg.showNotification(title, {
            body,
            icon: '/icon.svg',
            badge: '/icon.svg',
            tag: `wicket-${Date.now()}`,
          })
        )
        .catch(() => new Notification(title, { body, icon: '/icon.svg' }));
    } else {
      new Notification(title, { body, icon: '/icon.svg' });
    }
  } catch {
    // ignore
  }
}
