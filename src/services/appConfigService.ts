/**
 * Ennvo Web App Configuration & Maintenance Service
 * Syncs maintenance mode and WebRTC ICE server config from Firestore.
 */
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';

export interface WebAppConfig {
  apiBaseUrl?: string;
  maintenance: {
    enabled: boolean;
    message: string;
  };
  rtc?: {
    iceServers: RTCIceServer[];
  };
}

const DEFAULT_CONFIG: WebAppConfig = {
  apiBaseUrl: '',
  maintenance: {
    enabled: false,
    message: 'Ennvo is undergoing scheduled maintenance for speed improvements. We will be back shortly!'
  },
  rtc: {
    iceServers: [
      { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302', 'stun:stun2.l.google.com:19302'] },
      { urls: ['stun:global.stun.twilio.com:3478'] }
    ]
  }
};

let currentConfig: WebAppConfig = DEFAULT_CONFIG;

type ConfigSubscriber = (config: WebAppConfig) => void;
const subscribers = new Set<ConfigSubscriber>();

export const getCachedAppConfig = (): WebAppConfig => currentConfig;

export const subscribeAppConfig = (cb: ConfigSubscriber) => {
  subscribers.add(cb);
  cb(currentConfig);

  const unsub = onSnapshot(doc(db, 'appConfig', 'android'), (snapshot) => {
    if (snapshot.exists()) {
      const data = snapshot.data() as Partial<WebAppConfig>;
      const remoteApi = typeof data.apiBaseUrl === 'string' ? data.apiBaseUrl.trim().replace(/\/$/, '') : '';
      if (typeof window !== 'undefined') {
        try {
          if (remoteApi && remoteApi.startsWith('http')) {
            localStorage.setItem('ennvo_backend_url', remoteApi);
          } else {
            localStorage.removeItem('ennvo_backend_url');
          }
        } catch {}
      }
      currentConfig = {
        ...DEFAULT_CONFIG,
        apiBaseUrl: remoteApi,
        maintenance: { ...DEFAULT_CONFIG.maintenance, ...(data.maintenance || {}) },
        rtc: data.rtc?.iceServers ? data.rtc : DEFAULT_CONFIG.rtc
      };
      subscribers.forEach(sub => sub(currentConfig));
    }
  }, (err) => console.warn('[AppConfig] snapshot notice:', err));

  return () => {
    subscribers.delete(cb);
    unsub();
  };
};
