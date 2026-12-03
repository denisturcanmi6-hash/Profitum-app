import { useEffect, useState } from "react";
import { CATEGORIES, LOCATIONS } from "../shared/catalog";
import { t, type Lang } from "../shared/i18n";
import { categoryLabel } from "../shared/labels";
import type { createClient } from "./api";
import type { Me } from "./types";
import { Btn, control, Field, say, ShellTitle } from "./ui";

export function ProfileView({
  lang,
  me,
  onboard,
  request,
  onBack,
  onSaved,
}: {
  lang: Lang;
  me: Me | null;
  onboard?: boolean;
  request: ReturnType<typeof createClient>["request"];
  onBack: () => void;
  onSaved: (me: Me) => void;
}) {
  const [role, setRole] = useState(me?.role || "customer");
  const [displayName, setDisplayName] = useState(me?.displayName || "");
  const [phone, setPhone] = useState(me?.phone || "");
  const [contactTelegram, setContactTelegram] = useState(me?.contactTelegram || me?.username || "");
  const [showContacts, setShowContacts] = useState(me?.showContacts || false);
  const [cityId, setCityId] = useState(me?.cityId || "c-centru");
  const [categories, setCategories] = useState<string[]>(me?.categories || []);
  const [experienceYears, setExperienceYears] = useState(String(me?.experienceYears ?? 1));
  const [bio, setBio] = useState(me?.bio || "");
  const [notificationsEnabled, setNotificationsEnabled] = useState(me?.notificationsEnabled !== false);
  const [newsOptIn, setNewsOptIn] = useState(me?.newsOptIn !== false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState("");

  async function save() {
    setError("");
    setSaved("");
    try {
      const next = await request<Me>("/api/me", {
        method: "PUT",
        body: JSON.stringify({
          role, displayName, phone, contactTelegram, showContacts, cityId, categories,
          experienceYears: Number(experienceYears), bio, notificationsEnabled, newsOptIn, language: lang,
        }),
      });
      setSaved(t(lang, "profile.saved"));
      onSaved(next);
    } catch (err) {
      setError(say(lang, err));
    }
  }

  async function addPhoto(file: File) {
    const body = new FormData();
    body.set("photo", file);
    try {
      await request("/api/me/portfolio", { method: "POST", body });
      const next = await request<Me>("/api/me");
      onSaved(next);
    } catch (err) {
      setError(say(lang, err));
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={onboard ? t(lang, "profile.onboardTitle") : t(lang, "profile")} onBack={onBack} />
      {onboard && <p className="text-sm text-[#5c6b76]">{t(lang, "profile.onboardText")}</p>}
      <Field label={t(lang, "profile.role")}>
        <select className={control} value={role} onChange={(event) => setRole(event.target.value)}>
          <option value="customer">{t(lang, "profile.customer")}</option>
          <option value="master">{t(lang, "profile.master")}</option>
          <option value="both">{t(lang, "profile.both")}</option>
        </select>
      </Field>
      <Field label={t(lang, "profile.name")}><input className={control} value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></Field>
      <Field label={t(lang, "profile.phone")}><input className={control} value={phone} onChange={(event) => setPhone(event.target.value)} /></Field>
      <Field label={t(lang, "profile.telegram")}><input className={control} value={contactTelegram} onChange={(event) => setContactTelegram(event.target.value)} /></Field>
      <label className="text-sm"><input type="checkbox" checked={showContacts} onChange={(event) => setShowContacts(event.target.checked)} /> {t(lang, "profile.showContacts")}</label>
      <p className="text-xs text-[#5c6b76]">{t(lang, "profile.showContactsHint")}</p>
      <Field label={t(lang, "profile.city")}>
        <select className={control} value={cityId} onChange={(event) => setCityId(event.target.value)}>
          {LOCATIONS.map((item) => <option key={item.id} value={item.id}>{item[lang]}</option>)}
        </select>
      </Field>
      {(role === "master" || role === "both") && (
        <>
          <fieldset>
            <legend className="text-sm font-medium">{t(lang, "profile.categories")}</legend>
            <div className="mt-2 flex flex-wrap gap-2">
              {CATEGORIES.map((item) => (
                <label key={item} className="text-sm">
                  <input
                    type="checkbox"
                    checked={categories.includes(item)}
                    onChange={(event) => setCategories(event.target.checked ? [...categories, item] : categories.filter((value) => value !== item))}
                  /> {categoryLabel(lang, item)}
                </label>
              ))}
            </div>
          </fieldset>
          <Field label={t(lang, "profile.experience")}><input className={control} value={experienceYears} onChange={(event) => setExperienceYears(event.target.value)} /></Field>
          <Field label={t(lang, "profile.bio")}><textarea className={control} value={bio} placeholder={t(lang, "profile.bioPh")} onChange={(event) => setBio(event.target.value)} /></Field>
          <section>
            <h2 className="font-semibold">{t(lang, "profile.portfolio")}</h2>
            <p className="text-sm text-[#5c6b76]">{t(lang, "profile.portfolioHint")}</p>
            <div className="mt-2 flex gap-2">
              {me?.portfolio.map((id) => <img key={id} src={`/api/media/${id}`} alt="" className="h-16 w-16 rounded-lg object-cover" />)}
            </div>
            <input className={`${control} mt-2`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => { const file = event.target.files?.[0]; if (file) void addPhoto(file); }} />
          </section>
        </>
      )}
      <section className="rounded-2xl bg-white p-3">
        <h2 className="font-semibold">{t(lang, "settings")}</h2>
        <label className="mt-2 block text-sm"><input type="checkbox" checked={notificationsEnabled} onChange={(event) => setNotificationsEnabled(event.target.checked)} /> {t(lang, "profile.notifications")}</label>
        <p className="text-xs text-[#5c6b76]">{t(lang, "profile.notificationsHint")}</p>
        <label className="mt-2 block text-sm"><input type="checkbox" checked={newsOptIn} onChange={(event) => setNewsOptIn(event.target.checked)} /> {t(lang, "news.label")}</label>
        <p className="text-xs text-[#5c6b76]">{t(lang, "news.hint")}</p>
      </section>
      {me && <p className="text-xs text-[#5c6b76]">{t(lang, "yourId", { id: me.telegramId })}</p>}
      {error && <p className="text-sm text-[#a33b3b]">{error}</p>}
      {saved && <p className="text-sm text-[#14924a]">{saved}</p>}
      <Btn onClick={() => void save()}>{t(lang, "save")}</Btn>
    </div>
  );
}

export function PersonView({ lang, id, request, onBack }: { lang: Lang; id: number; request: ReturnType<typeof createClient>["request"]; onBack: () => void }) {
  const [person, setPerson] = useState<{
    displayName: string;
    bio: string | null;
    verified: boolean;
    vip: boolean;
    ratingAvg: number | null;
    ratingCount: number;
    categories: string[];
    portfolio: number[];
    contacts: { phone: string | null; telegram: string | null } | null;
    reviews: { stars: number; text: string; taskTitle: string }[];
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    request<NonNullable<typeof person>>(`/api/users/${id}`).then(setPerson).catch((err) => setError(say(lang, err)));
  }, [id, lang, request]);
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={person?.displayName || t(lang, "profile")} onBack={onBack} />
      {error && <p>{error}</p>}
      {person && (
        <div className="rounded-2xl bg-white p-4">
          <div className="flex gap-2">
            {person.vip && <span className="rounded-full bg-[#fff3d6] px-2 py-0.5 text-xs font-bold text-[#9a6700]">{t(lang, "vip.badge")}</span>}
            {person.verified && <span className="text-sm text-[#14924a]">{t(lang, "task.verified")}</span>}
          </div>
          <p>{person.ratingAvg ?? "—"} · {person.ratingCount}</p>
          <p className="mt-2 text-sm">{person.bio}</p>
          <p className="mt-2 text-sm">{person.categories.map((item) => categoryLabel(lang, item)).join(", ")}</p>
          <div className="mt-2 flex gap-2">{person.portfolio.map((photo) => <img key={photo} src={`/api/media/${photo}`} alt="" className="h-20 w-20 rounded-lg object-cover" />)}</div>
          {person.contacts && <p className="mt-2 text-sm">{person.contacts.phone} {person.contacts.telegram && `@${person.contacts.telegram}`}</p>}
          <h2 className="mt-4 font-semibold">{t(lang, "task.reviews")}</h2>
          {person.reviews.map((item, index) => <p key={index} className="mt-2 text-sm">{"★".repeat(item.stars)} {item.text}</p>)}
        </div>
      )}
    </div>
  );
}
