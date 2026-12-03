import { getLocation } from "./catalog.js";
import { t, type Key, type Lang } from "./i18n.js";
import { formatInChisinau } from "./time.js";

const ERROR_KEYS: Record<string, Key> = {
  unauthorized: "err.unauthorized",
  forbidden: "err.forbidden",
  profile: "err.profile",
  validation: "err.validation",
  not_found: "err.not_found",
  status: "err.status",
  own_task: "err.own_task",
  file_type: "err.file_type",
  file_size: "err.file_size",
  too_many: "err.too_many",
  generic: "err.generic",
  choose_master: "err.choose_master",
  already_reviewed: "err.already_reviewed",
  chat: "err.chat",
  pending_claim: "err.pending_claim",
  deposit: "err.deposit",
  deposit_details_missing: "deposit.detailsMissing",
  deposit_task_open: "deposit.taskOpen",
  promo_not_found: "promo.not_found",
  promo_disabled: "promo.disabled",
  promo_not_yet: "promo.not_yet",
  promo_expired: "promo.expired",
  promo_total_limit: "promo.total_limit",
  promo_user_limit: "promo.user_limit",
  promo_has_discount: "promo.has_discount",
  promo_invalid: "promo.invalid",
  promo_used_once: "promo.usedOnce",
  broadcast_busy: "broadcast.busy",
  broadcast_none: "broadcast.none",
};

export function errorText(lang: Lang, code: string): string {
  const key = ERROR_KEYS[code];
  return key ? t(lang, key) : t(lang, "err.generic");
}

export function categoryLabel(lang: Lang, id: string): string {
  const key = `cat.${id}` as Key;
  return key in { "cat.repair": 1, "cat.cleaning": 1, "cat.assembly": 1, "cat.it": 1, "cat.beauty": 1, "cat.other": 1 }
    ? t(lang, key)
    : id;
}

export function placeLabel(lang: Lang, id: string): string {
  const loc = getLocation(id);
  return loc ? loc[lang] : id;
}

export function describeWhen(lang: Lang, type: string, start: number | null, end: number | null): string {
  if (type === "datetime" && start) return t(lang, "schedule.at", { time: formatInChisinau(start, lang) });
  if (type === "window" && start && end) {
    return t(lang, "schedule.window", { start: formatInChisinau(start, lang), end: formatInChisinau(end, lang) });
  }
  return t(lang, "schedule.asap");
}

export function money(lang: Lang, amount: number): string {
  const locale = lang === "ru" ? "ru-RU" : lang === "ro" ? "ro-RO" : lang === "it" ? "it-IT" : "en-GB";
  return `${new Intl.NumberFormat(locale).format(amount)} MDL`;
}

export function roleLabel(lang: Lang, role: string | null): string {
  if (role === "customer") return t(lang, "role.customer");
  if (role === "master") return t(lang, "role.master");
  if (role === "both") return t(lang, "role.both");
  return t(lang, "role.none");
}

export function depositStatusLabel(lang: Lang, status: string): string {
  if (status === "secured") return t(lang, "deposit.secured");
  if (status === "pending_review") return t(lang, "deposit.review");
  if (status === "released") return t(lang, "deposit.released");
  if (status === "returned") return t(lang, "deposit.returned");
  if (status === "rejected") return t(lang, "deposit.rejected");
  return t(lang, "deposit.pending");
}
