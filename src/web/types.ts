import type { Lang } from "../shared/i18n";

export type Me = {
  telegramId: number;
  username: string | null;
  language: Lang;
  role: string | null;
  displayName: string | null;
  phone: string | null;
  contactTelegram: string | null;
  showContacts: boolean;
  cityId: string | null;
  bio: string | null;
  experienceYears: number | null;
  categories: string[];
  notificationsEnabled: boolean;
  newsOptIn: boolean;
  verified: boolean;
  vipUntil: number | null;
  discount: { type: string; value: number | null } | null;
  profileComplete: boolean;
  isAdmin: boolean;
  ratingAvg: number | null;
  ratingCount: number;
  portfolio: number[];
  startedBot: boolean;
};

export type TaskCard = {
  id: number;
  title: string;
  description: string;
  category: string;
  budgetMdl: number;
  locationId: string;
  scheduleType: string;
  scheduleStart: number | null;
  scheduleEnd: number | null;
  status: string;
  authorId: number;
  authorName: string;
  authorVip: boolean;
  createdAt: number;
  photoIds: number[];
  responseCount: number;
  chosenMasterId: number | null;
};

export type PublicConfig = {
  brand: string;
  vip: { priceMdl: number; days: number; cardNumber: string; cardHolder: string };
  deposit: { postponed: boolean; details: string };
};

export type Health = { ok: boolean; devMode: boolean; botConfigured: boolean };
