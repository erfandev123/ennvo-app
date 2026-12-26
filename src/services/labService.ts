import {
  addDoc,
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { db } from '../firebase';
import { uploadMedia } from './githubStorage';
import { extractAudioFromVideoFile, isVideoFile, cleanMediaTitle } from '../utils/audioExtractor';
import { analyzeContentForSearchIndex } from './searchIndexService';
import type { SongLabCategory, SongLabTrack } from '../utils/songLab';
import type { PhotoCategory, PhotoLabItem } from '../utils/photoLab';

export const USER_UPLOADED_SONGS_KEY = 'ennvo_user_uploaded_songs_v1';
export const USER_UPLOADED_PHOTOS_KEY = 'ennvo_user_uploaded_photos_v1';
export const COMMUNITY_SONGS_KEY = 'ennvo_community_songs_v1';
export const COMMUNITY_PHOTOS_KEY = 'ennvo_community_photos_v1';

const isDemoUid = (uid?: string | null): boolean =>
  !uid || uid.startsWith('demo-') || uid.startsWith('demo_');

function readList<T>(key: string): T[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeList<T>(key: string, items: T[], maxItems = 120): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(key, JSON.stringify(items.slice(0, maxItems)));
  } catch {}
}

function mergeById<T extends { id: string }>(...lists: T[][]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const list of lists) {
    for (const item of list) {
      if (item?.id && !seen.has(item.id)) {
        seen.add(item.id);
        out.push(item);
      }
    }
  }
  return out;
}

async function readImageDimensions(file: File | Blob): Promise<{ width: number; height: number }> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        const width = img.naturalWidth || 1080;
        const height = img.naturalHeight || 1350;
        URL.revokeObjectURL(url);
        resolve({ width, height });
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        resolve({ width: 1080, height: 1350 });
      };
      img.src = url;
    } catch {
      resolve({ width: 1080, height: 1350 });
    }
  });
}

async function extractVideoMetadata(
  file: File
): Promise<{ width: number; height: number; durationMs: number; posterBlob: Blob | null }> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const video = document.createElement('video');
      video.preload = 'metadata';
      video.muted = true;
      video.playsInline = true;
      let settled = false;

      const finish = (posterBlob: Blob | null) => {
        if (settled) return;
        settled = true;
        URL.revokeObjectURL(url);
        resolve({
          width: video.videoWidth || 720,
          height: video.videoHeight || 1280,
          durationMs: Math.max(1000, Math.round((video.duration || 10) * 1000)),
          posterBlob,
        });
      };

      const timeout = window.setTimeout(() => finish(null), 6000);

      video.onloadeddata = () => {
        try {
          video.currentTime = Math.min(1, Math.max(0.1, (video.duration || 1) * 0.15));
        } catch {
          window.clearTimeout(timeout);
          finish(null);
        }
      };

      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          const w = Math.min(720, video.videoWidth || 720);
          const h = Math.round(((video.videoHeight || 1280) / Math.max(1, video.videoWidth || 720)) * w);
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            window.clearTimeout(timeout);
            finish(null);
            return;
          }
          ctx.drawImage(video, 0, 0, w, h);
          canvas.toBlob(
            (blob) => {
              window.clearTimeout(timeout);
              finish(blob);
            },
            'image/jpeg',
            0.84
          );
        } catch {
          window.clearTimeout(timeout);
          finish(null);
        }
      };

      video.onerror = () => {
        window.clearTimeout(timeout);
        finish(null);
      };

      video.src = url;
    } catch {
      resolve({ width: 720, height: 1280, durationMs: 10000, posterBlob: null });
    }
  });
}

async function measureAudioDuration(file: File | Blob): Promise<number> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(file);
      const audio = document.createElement('audio');
      audio.preload = 'metadata';
      const done = (sec: number) => {
        URL.revokeObjectURL(url);
        resolve(sec);
      };
      const timer = window.setTimeout(() => done(180), 4000);
      audio.onloadedmetadata = () => {
        window.clearTimeout(timer);
        done(Math.max(1, Math.round(Number(audio.duration) || 180)));
      };
      audio.onerror = () => {
        window.clearTimeout(timer);
        done(180);
      };
      audio.src = url;
    } catch {
      resolve(180);
    }
  });
}

export async function publishSongLabTrack(params: {
  file: File;
  coverFile?: File | null;
  title?: string;
  artist?: string;
  album?: string;
  category?: Exclude<SongLabCategory, 'all' | 'saved' | 'studio'>;
  currentUser: { uid?: string; name?: string } | null;
  onProgress?: (percent: number, stage?: string) => void;
}): Promise<SongLabTrack> {
  const { file, coverFile, title, artist, album, category = 'bangla', currentUser, onProgress } = params;
  const uid = currentUser?.uid || 'guest';
  const uploaderName = currentUser?.name || 'Ennvo Creator';
  const fromVideo = isVideoFile(file);

  let audioToUpload: File | Blob = file;
  let extractedDuration = 0;
  let coverBlobToUpload: Blob | File | null = coverFile || null;

  if (fromVideo) {
    onProgress?.(10, 'Extracting clean audio from video...');
    const extracted = await extractAudioFromVideoFile(file, (pct) => {
      onProgress?.(Math.min(48, Math.max(12, Math.round(pct * 0.45))), 'Extracting audio from video...');
    });
    audioToUpload = extracted.audioFile;
    extractedDuration = extracted.duration;
    if (!coverBlobToUpload && extracted.coverFile) {
      coverBlobToUpload = extracted.coverFile;
    }
  } else {
    onProgress?.(15, 'Preparing audio track...');
    extractedDuration = await measureAudioDuration(file);
  }

  onProgress?.(52, 'Uploading audio...');
  const audioUrl = await uploadMedia(audioToUpload, 'song-lab/audio', (p) => {
    onProgress?.(52 + Math.round(p * 0.34), 'Uploading audio...');
  });
  if (!audioUrl) {
    throw new Error('Could not upload audio file');
  }

  let coverUrl = '/images/photo-lab/studio-audio.jpg';
  if (coverBlobToUpload) {
    onProgress?.(88, 'Uploading cover artwork...');
    const uploadedCover = await uploadMedia(coverBlobToUpload, 'song-lab/covers').catch(() => '');
    if (uploadedCover) coverUrl = uploadedCover;
  }

  const cleanTitle = (title || cleanMediaTitle(file.name) || 'Original Sound').trim();
  const cleanArtist = (artist || uploaderName || 'Ennvo Artist').trim();
  const now = Date.now();
  let docId = `user-song-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const analysis = await analyzeContentForSearchIndex({
    title: cleanTitle,
    text: `${cleanArtist} ${album || ''} ${category}`,
    fileName: file.name,
    imageUrl: coverUrl.startsWith('http') ? coverUrl : undefined,
    category,
    mediaType: 'audio',
  });

  const payload = {
    title: cleanTitle,
    artist: cleanArtist,
    album: (album || 'Ennvo Upload').trim(),
    duration: Math.max(1, extractedDuration || 180),
    category,
    coverUrl,
    audioUrl,
    accentColor: '#0a84ff',
    genre: fromVideo ? 'Video Extract' : 'Original',
    isFullLength: true,
    source: 'uploaded' as const,
    extractedFromVideo: fromVideo,
    uploadedByUid: uid,
    uploadedByName: uploaderName,
    uploadedAt: now,
    searchKeywords: analysis.searchKeywords,
    autoTags: analysis.autoTags,
    ocrText: analysis.ocrText,
    detectedCategory: analysis.detectedCategory,
    createdAt: serverTimestamp(),
  };

  if (!isDemoUid(currentUser?.uid)) {
    onProgress?.(94, 'Publishing to Song Lab...');
    try {
      const ref = await addDoc(collection(db, 'song_lab_tracks'), payload);
      docId = ref.id;
    } catch (err) {
      console.warn('Firestore song_lab_tracks fallback notice:', err);
    }
  }

  const track: SongLabTrack = {
    id: docId,
    title: payload.title,
    artist: payload.artist,
    album: payload.album,
    duration: payload.duration,
    category: payload.category,
    coverUrl: payload.coverUrl,
    audioUrl: payload.audioUrl,
    accentColor: payload.accentColor,
    genre: payload.genre,
    isFullLength: true,
    source: 'uploaded',
    extractedFromVideo: fromVideo,
    uploadedByUid: uid,
    uploadedByName: uploaderName,
    uploadedAt: now,
  };

  const existingUserSongs = readList<SongLabTrack>(USER_UPLOADED_SONGS_KEY);
  writeList(USER_UPLOADED_SONGS_KEY, [track, ...existingUserSongs.filter((t) => t.id !== track.id)], 80);

  const existingCommunity = readList<SongLabTrack>(COMMUNITY_SONGS_KEY);
  writeList(COMMUNITY_SONGS_KEY, [track, ...existingCommunity.filter((t) => t.id !== track.id)], 100);

  onProgress?.(100, 'Published to Song Lab');
  return track;
}

export async function publishPhotoLabItem(params: {
  file: File;
  title?: string;
  description?: string;
  category?: Exclude<PhotoCategory, 'all' | 'saved'>;
  currentUser: { uid?: string; name?: string } | null;
  onProgress?: (percent: number, stage?: string) => void;
}): Promise<PhotoLabItem> {
  const { file, title, description, category = 'bangladesh', currentUser, onProgress } = params;
  const uid = currentUser?.uid || 'guest';
  const uploaderName = currentUser?.name || 'Ennvo Creator';
  const isVideo = isVideoFile(file);

  let width = 1080;
  let height = 1350;
  let durationMs: number | undefined;
  let posterBlob: Blob | null = null;

  onProgress?.(12, isVideo ? 'Inspecting video...' : 'Preparing photo...');
  if (isVideo) {
    const meta = await extractVideoMetadata(file);
    width = meta.width;
    height = meta.height;
    durationMs = meta.durationMs;
    posterBlob = meta.posterBlob;
  } else {
    const dims = await readImageDimensions(file);
    width = dims.width;
    height = dims.height;
  }

  onProgress?.(25, isVideo ? 'Uploading video...' : 'Uploading photo...');
  const mediaUrl = await uploadMedia(file, isVideo ? 'photo-lab/videos' : 'photo-lab/photos', (p) => {
    onProgress?.(25 + Math.round(p * 0.6), isVideo ? 'Uploading video...' : 'Uploading photo...');
  });
  if (!mediaUrl) {
    throw new Error('Could not upload media file');
  }

  let thumbUrl = mediaUrl;
  if (isVideo && posterBlob) {
    onProgress?.(88, 'Creating video cover...');
    const uploadedPoster = await uploadMedia(posterBlob, 'photo-lab/thumbs').catch(() => '');
    thumbUrl = uploadedPoster || '/images/photo-lab/studio-audio.jpg';
  } else if (isVideo) {
    thumbUrl = '/images/photo-lab/studio-audio.jpg';
  }

  const ratio = Math.max(0.56, Math.min(1.85, width / Math.max(1, height)));
  const cleanTitle = (title || cleanMediaTitle(file.name) || (isVideo ? 'Ennvo Video' : 'Ennvo Photo')).trim();
  const cleanDesc = (description || '').trim();
  const tags = `${cleanTitle} ${cleanDesc} ${category}`
    .toLowerCase()
    .replace(/[#.,!?;:()[\]{}]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 2)
    .slice(0, 10);

  const analysis = await analyzeContentForSearchIndex({
    title: cleanTitle,
    text: cleanDesc,
    fileName: file.name,
    imageUrl: !isVideo && mediaUrl.startsWith('http') ? mediaUrl : thumbUrl.startsWith('http') ? thumbUrl : undefined,
    category: isVideo ? 'videos' : category,
    mediaType: isVideo ? 'video' : 'image',
  });
  const mergedTags = Array.from(new Set([...tags, ...analysis.autoTags])).slice(0, 16);

  const now = Date.now();
  let docId = `user-pin-${now}-${Math.random().toString(36).slice(2, 7)}`;

  const payload = {
    title: cleanTitle,
    description: cleanDesc || undefined,
    photographer: uploaderName,
    category: isVideo ? ('videos' as const) : category,
    url: isVideo ? thumbUrl : mediaUrl,
    thumbUrl,
    width,
    height,
    tags: mergedTags,
    ocrText: analysis.ocrText || undefined,
    autoTags: analysis.autoTags,
    detectedCategory: analysis.detectedCategory,
    searchKeywords: analysis.searchKeywords,
    color: '#0a84ff',
    aspect: `${Math.round(ratio * 100)} / 100`,
    isVideo,
    videoUrl: isVideo ? mediaUrl : undefined,
    durationMs,
    source: 'uploaded' as const,
    uploadedByUid: uid,
    uploadedByName: uploaderName,
    uploadedAt: now,
    createdAt: serverTimestamp(),
  };

  if (!isDemoUid(currentUser?.uid)) {
    onProgress?.(94, 'Publishing to Photo Lab...');
    try {
      const firestorePayload = Object.fromEntries(
        Object.entries(payload).filter(([, v]) => v !== undefined)
      );
      const ref = await addDoc(collection(db, 'photo_lab_items'), firestorePayload);
      docId = ref.id;
    } catch (err) {
      console.warn('Firestore photo_lab_items fallback notice:', err);
    }
  }

  const item: PhotoLabItem = {
    id: docId,
    title: payload.title,
    description: payload.description,
    photographer: payload.photographer,
    category: payload.category,
    url: payload.url,
    thumbUrl: payload.thumbUrl,
    width: payload.width,
    height: payload.height,
    tags: payload.tags,
    color: payload.color,
    aspect: payload.aspect,
    isVideo: payload.isVideo,
    videoUrl: payload.videoUrl,
    durationMs: payload.durationMs,
    source: 'uploaded',
    uploadedByUid: uid,
    uploadedByName: uploaderName,
    uploadedAt: now,
  };

  const existingUserPhotos = readList<PhotoLabItem>(USER_UPLOADED_PHOTOS_KEY);
  writeList(USER_UPLOADED_PHOTOS_KEY, [item, ...existingUserPhotos.filter((p) => p.id !== item.id)], 100);

  const existingCommunity = readList<PhotoLabItem>(COMMUNITY_PHOTOS_KEY);
  writeList(COMMUNITY_PHOTOS_KEY, [item, ...existingCommunity.filter((p) => p.id !== item.id)], 120);

  onProgress?.(100, 'Published to Photo Lab');
  return item;
}

export async function fetchCommunitySongLabTracks(): Promise<SongLabTrack[]> {
  const local = readList<SongLabTrack>(COMMUNITY_SONGS_KEY);
  try {
    const snap = await getDocs(
      query(collection(db, 'song_lab_tracks'), orderBy('uploadedAt', 'desc'), limit(60))
    );
    const remote = snap.docs.map((d) => ({ ...(d.data() as SongLabTrack), id: d.id }));
    return mergeById(remote, local);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'song_lab_tracks'), limit(60)));
      const remote = snap.docs
        .map((d) => ({ ...(d.data() as SongLabTrack), id: d.id }))
        .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
      return mergeById(remote, local);
    } catch {
      return local;
    }
  }
}

export async function fetchCommunityPhotoLabItems(): Promise<PhotoLabItem[]> {
  const local = readList<PhotoLabItem>(COMMUNITY_PHOTOS_KEY);
  try {
    const snap = await getDocs(
      query(collection(db, 'photo_lab_items'), orderBy('uploadedAt', 'desc'), limit(60))
    );
    const remote = snap.docs.map((d) => ({ ...(d.data() as PhotoLabItem), id: d.id }));
    return mergeById(remote, local);
  } catch {
    try {
      const snap = await getDocs(query(collection(db, 'photo_lab_items'), limit(60)));
      const remote = snap.docs
        .map((d) => ({ ...(d.data() as PhotoLabItem), id: d.id }))
        .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
      return mergeById(remote, local);
    } catch {
      return local;
    }
  }
}

export async function fetchUserSongLabUploads(uid?: string | null): Promise<SongLabTrack[]> {
  const local = readList<SongLabTrack>(USER_UPLOADED_SONGS_KEY).filter(
    (item) => !uid || !item.uploadedByUid || item.uploadedByUid === uid || isDemoUid(uid)
  );
  if (isDemoUid(uid)) return local;
  try {
    const snap = await getDocs(
      query(collection(db, 'song_lab_tracks'), where('uploadedByUid', '==', uid), limit(60))
    );
    const remote = snap.docs
      .map((d) => ({ ...(d.data() as SongLabTrack), id: d.id }))
      .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    return mergeById(remote, local);
  } catch {
    return local;
  }
}

export async function fetchUserPhotoLabUploads(uid?: string | null): Promise<PhotoLabItem[]> {
  const local = readList<PhotoLabItem>(USER_UPLOADED_PHOTOS_KEY).filter(
    (item) => !uid || !item.uploadedByUid || item.uploadedByUid === uid || isDemoUid(uid)
  );
  if (isDemoUid(uid)) return local;
  try {
    const snap = await getDocs(
      query(collection(db, 'photo_lab_items'), where('uploadedByUid', '==', uid), limit(60))
    );
    const remote = snap.docs
      .map((d) => ({ ...(d.data() as PhotoLabItem), id: d.id }))
      .sort((a, b) => (b.uploadedAt || 0) - (a.uploadedAt || 0));
    return mergeById(remote, local);
  } catch {
    return local;
  }
}
