/**
 * Ennvo Admin Panel Types & Interfaces
 */

import type { EnnvoAdminRole } from '../../src/utils/adminRbac';

export type AdminRole = EnnvoAdminRole;

export interface AdminSession {
  uid?: string;
  email: string;
  role: AdminRole;
  mode: 'passcode' | 'firebase';
}

export interface AdminStaffMember {
  id: string;
  email: string;
  name: string;
  role: AdminRole;
  status: 'active' | 'suspended';
  twoFactorEnforced?: boolean;
  addedAt?: any;
}

export interface LiveStats {
  totalUsers: number;
  newToday: number;
  activeNow: number;
  dau: number;
  wau: number;
  mau: number;
  postsToday: number;
  reelsToday: number;
  storiesCount: number;
  commentsToday: number;
  messagesToday: number;
  callsToday: number;
  openReports: number;
  bannedUsers: number;
  storageUsedBytes: number;
  trendSeries?: { label: string; value: number }[];
  topCreators?: {
    uid: string;
    name: string;
    username: string;
    avatar?: string;
    followersCount: number;
    postsCount: number;
    isVerified?: boolean;
  }[];
}

export interface AdminLogItem {
  id: string;
  adminUid: string;
  adminEmail: string;
  adminRole?: string;
  action: string;
  targetType: string;
  targetId: string;
  beforeValue?: any;
  afterValue?: any;
  reason: string;
  ipAddress?: string;
  userAgent?: string;
  timestamp: any;
}

export interface ReportItem {
  id: string;
  reporterId: string;
  reporterName?: string;
  targetType: 'user' | 'post' | 'reel' | 'comment' | 'message';
  targetId: string;
  reason: string;
  details?: string;
  status: 'open' | 'investigating' | 'resolved' | 'dismissed';
  assignedTo?: string;
  resolution?: string;
  createdAt: any;
  resolvedAt?: any;
}

export interface ModerationSettings {
  bannedWords: string[];
  reservedUsernames: string[];
  maxReportsBeforeAutoFlag: number;
  bannedIps: string[];
  bannedDevices: string[];
}

export interface RankingConfig {
  recencyWeight: number;
  likesWeight: number;
  commentsWeight: number;
  sharesWeight: number;
  boostList: string[];
}

export interface FeatureFlags {
  callsEnabled: boolean;
  reelsUploadEnabled: boolean;
  storiesEnabled: boolean;
  photoLabEnabled: boolean;
  songLabEnabled: boolean;
  aiChatEnabled: boolean;
  signupsEnabled: boolean;
  commentsEnabled: boolean;
  adsEnabled: boolean;
}

export interface SubscriptionPlan {
  id: string;
  name: string;
  price: number;
  currency: string;
  durationDays: number;
  benefits: string[];
  isActive: boolean;
  isFeatured?: boolean;
  updatedAt?: number;
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  userEmail?: string;
  userName?: string;
  planId: string;
  planName: string;
  status: 'active' | 'expired' | 'revoked';
  startedAt: number;
  expiresAt: number;
  updatedBy?: string;
}

export interface PaymentReviewItem {
  id: string;
  userId: string;
  userName?: string;
  userEmail?: string;
  planId: string;
  planName: string;
  amount: number;
  currency: string;
  provider?: string;
  referenceId?: string;
  status: 'pending' | 'approved' | 'rejected' | 'refunded';
  reason?: string;
  createdAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
}

export interface CmsPageRevision {
  savedAt: number;
  savedBy: string;
  title: string;
  heroTitle: string;
  heroSubtitle: string;
}

export interface CmsPageItem {
  id: string;
  slug: string;
  label: string;
  title: string;
  metaDescription: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaLabel: string;
  ctaUrl: string;
  bannerText: string;
  status: 'draft' | 'published';
  updatedAt?: number;
  updatedBy?: string;
  revisions?: CmsPageRevision[];
}

export interface BlogPostItem {
  id: string;
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  category: string;
  tags: string[];
  coverUrl: string;
  author: string;
  seoTitle: string;
  metaDescription: string;
  readingTimeMin: number;
  status: 'draft' | 'published' | 'archived';
  createdAt: number;
  updatedAt: number;
}

export interface ConfigSnapshotItem {
  id: string;
  label: string;
  createdAt: number;
  createdBy: string;
  sections: Record<string, any>;
}

