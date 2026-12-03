import { useEffect, useState } from "react";
import { CATEGORIES, LOCATIONS } from "../shared/catalog";
import { t, type Lang } from "../shared/i18n";
import { categoryLabel, describeWhen, money, placeLabel } from "../shared/labels";
import { taskListState } from "../shared/text";
import { formatInChisinau } from "../shared/time";
import type { createClient } from "./api";
import type { Me, PublicConfig, TaskCard } from "./types";

type MasterCard = {
  telegramId: number;
  displayName: string;
  cityId: string | null;
  bio: string | null;
  categories: string[];
  verified: boolean;
  vip: boolean;
  ratingAvg: number | null;
  ratingCount: number;
};
import { Banner, Btn, control, LangSwitch, say } from "./ui";

export function Home({
  lang,
  setLang,
  me,
  config,
  onCreate,
  onOpen,
  onPerson,
  onProfile,
  onVip,
  onAdmin,
  request,
  onRedeemed,
}: {
  lang: Lang;
  setLang: (lang: Lang) => void;
  me: Me | null;
  config: PublicConfig | null;
  onCreate: () => void;
  onOpen: (id: number) => void;
  onPerson: (id: number) => void;
  onProfile: () => void;
  onVip: () => void;
  onAdmin: () => void;
  request: ReturnType<typeof createClient>["request"];
  onRedeemed: () => void;
}) {
  const [code, setCode] = useState("");
  const [note, setNote] = useState("");
  const [category, setCategory] = useState("all");
  const [q, setQ] = useState("");
  const [city, setCity] = useState("all");
  const [region, setRegion] = useState("all");
  const [mode, setMode] = useState<"tasks" | "masters">("tasks");
  const [tasks, setTasks] = useState<TaskCard[] | null>(null);
  const [masters, setMasters] = useState<MasterCard[] | null>(null);
  const [listError, setListError] = useState(false);
  const [reload, setReload] = useState(0);
  const location = city !== "all" ? city : region;
  const state = taskListState(listError, mode === "tasks" ? tasks : masters);
  const cities = LOCATIONS.filter((item) => item.group === "chisinau");
  const regions = LOCATIONS.filter((item) => item.group === "moldova");

  useEffect(() => {
    const handle = setTimeout(() => {
      const params = new URLSearchParams();
      if (q.trim()) params.set("q", q.trim());
      if (category !== "all") params.set("category", category);
      if (location !== "all") params.set("location", location);
      const query = params.toString();
      setListError(false);
      const path = mode === "tasks" ? "/api/tasks" : "/api/masters";
      request<TaskCard[] | MasterCard[]>(`${path}${query ? `?${query}` : ""}`)
        .then((rows) => {
          if (mode === "tasks") setTasks(rows as TaskCard[]);
          else setMasters(rows as MasterCard[]);
        })
        .catch(() => {
          if (mode === "tasks") setTasks(null);
          else setMasters(null);
          setListError(true);
        });
    }, 200);
    return () => clearTimeout(handle);
  }, [q, category, location, mode, request, reload]);

  async function applyPromo() {
    setNote("");
    try {
      const result = await request<{ effect: string; days?: number; value?: number; vipUntil?: number }>("/api/promo/redeem", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      if (result.effect === "vip") setNote(t(lang, "promo.okVip", { days: result.days ?? 7 }));
      else if (result.effect === "percent") setNote(t(lang, "promo.okPercent", { value: result.value ?? 0 }));
      else setNote(t(lang, "promo.okFixed", { value: result.value ?? 0 }));
      setCode("");
      onRedeemed();
    } catch (error) {
      setNote(say(lang, error));
    }
  }

  return (
    <div className="mx-auto flex min-h-screen max-w-lg flex-col gap-3 px-3 py-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="grid h-11 w-11 place-items-center rounded-2xl bg-[#14924a] text-2xl text-white">ᚠ</div>
          <div>
            <h1 className="text-xl font-bold tracking-wide">
              {t(lang, "brand")} <span className="text-[#14924a]">ᛝ</span>
            </h1>
            <p className="text-xs uppercase tracking-wider text-[#5c6b76]">{t(lang, "subtitle")}</p>
          </div>
        </div>
        <div className="flex flex-col items-end gap-2">
          <LangSwitch lang={lang} onChange={setLang} />
          <Btn onClick={onCreate}>+ {t(lang, "create")}</Btn>
        </div>
      </header>

      <Banner title={t(lang, "promo.title")}>
        <p className="text-xs font-semibold uppercase tracking-wide text-[#b7791f]">{t(lang, "promo.kicker")}</p>
        <p className="mt-1">{t(lang, "promo.subtitle")}</p>
        <div className="mt-3 flex gap-2">
          <input className={control} value={code} placeholder={t(lang, "promo.placeholder")} onChange={(event) => setCode(event.target.value)} />
          <Btn onClick={applyPromo} disabled={!code.trim()}>{t(lang, "promo.apply")}</Btn>
        </div>
        <p className="mt-2">{t(lang, "promo.chatHint")}</p>
        {me?.discount?.type === "percent" && <p className="mt-2 font-medium text-[#9a6700]">{t(lang, "promo.currentPercent", { value: me.discount.value ?? 0 })}</p>}
        {me?.discount?.type === "fixed" && <p className="mt-2 font-medium text-[#9a6700]">{t(lang, "promo.currentFixed", { value: me.discount.value ?? 0 })}</p>}
        {me && !me.discount && <p className="mt-2">{t(lang, "promo.none")}</p>}
        {me?.vipUntil && me.vipUntil > Date.now() && <p className="mt-1 font-medium text-[#14924a]">{t(lang, "promo.vipUntil", { date: formatInChisinau(me.vipUntil, lang) })}</p>}
        {note && <p className="mt-2 font-medium">{note}</p>}
      </Banner>

      <section className="rounded-2xl border border-[#f3ddc0] bg-white p-4 shadow-sm">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold"><span className="text-[#c47b2b]">ᛟ</span> {t(lang, "guarantee.title")}</h2>
            <p className="mt-1 text-sm text-[#5c6b76]">{t(lang, "deposit.postponed")}</p>
          </div>
          <Btn tone="amber" onClick={onVip}>{t(lang, "vip.open", { price: config?.vip.priceMdl ?? 199 })}</Btn>
        </div>
      </section>

      {me && !me.profileComplete && (
        <button className="rounded-2xl bg-[#e7f6ee] px-4 py-3 text-left text-sm" onClick={onProfile}>{t(lang, "profile.banner")}</button>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1">
        <Chip active={category === "all"} onClick={() => setCategory("all")}>{t(lang, "cat.all")}</Chip>
        {CATEGORIES.map((item) => (
          <Chip key={item} active={category === item} onClick={() => setCategory(item)}>{categoryLabel(lang, item)}</Chip>
        ))}
      </div>
      <div className="flex gap-2">
        <Chip active={mode === "tasks"} onClick={() => setMode("tasks")}>{t(lang, "list.tasks")}</Chip>
        <Chip active={mode === "masters"} onClick={() => setMode("masters")}>{t(lang, "list.masters")}</Chip>
      </div>
      <input className={control} value={q} placeholder={t(lang, mode === "tasks" ? "search" : "masters.search")} onChange={(event) => setQ(event.target.value)} />
      <div className="grid grid-cols-1 gap-2">
        <select className={control} value={city} onChange={(event) => { setCity(event.target.value); setRegion("all"); }}>
          <option value="all">{t(lang, "filter.anyCity")}</option>
          {cities.map((item) => <option key={item.id} value={item.id}>{item[lang]}</option>)}
        </select>
        <select className={control} value={region} onChange={(event) => { setRegion(event.target.value); setCity("all"); }}>
          <option value="all">{t(lang, "filter.anyRegion")}</option>
          {regions.map((item) => <option key={item.id} value={item.id}>{item[lang]}</option>)}
        </select>
      </div>

      {state === "loading" && <p className="py-8 text-center text-[#5c6b76]">{t(lang, "loading")}</p>}
      {state === "error" && (
        <div className="rounded-2xl bg-white p-6 text-center shadow-sm">
          <p>{t(lang, "loadError")}</p>
          <Btn className="mt-3" onClick={() => setReload((value) => value + 1)}>{t(lang, "retry")}</Btn>
        </div>
      )}
      {state === "empty" && <p className="rounded-2xl bg-white py-10 text-center text-[#5c6b76] shadow-sm">{t(lang, mode === "tasks" ? "empty" : "masters.empty")}</p>}
      {state === "ready" && mode === "masters" && masters && (
        <div className="flex flex-col gap-3">
          {masters.map((master) => (
            <article key={master.telegramId} className="cursor-pointer rounded-2xl bg-white p-4 shadow-sm" onClick={() => onPerson(master.telegramId)}>
              <div className="flex items-center gap-2">
                <h3 className="font-semibold">{master.displayName}</h3>
                {master.vip && <span className="rounded-full bg-[#fff3d6] px-2 py-0.5 text-xs font-bold text-[#9a6700]">{t(lang, "vip.badge")}</span>}
                {master.verified && <span className="rounded-full bg-[#e7f6ee] px-2 py-0.5 text-xs">{t(lang, "task.verified")}</span>}
              </div>
              <p className="mt-1 text-sm text-[#5c6b76]">{master.cityId ? placeLabel(lang, master.cityId) : ""} · {master.ratingAvg ?? "—"} ({master.ratingCount})</p>
              <p className="mt-1 line-clamp-2 text-sm">{master.bio}</p>
              <p className="mt-1 text-xs text-[#5c6b76]">{master.categories.map((item) => categoryLabel(lang, item)).join(", ")}</p>
            </article>
          ))}
        </div>
      )}
      {state === "ready" && mode === "tasks" && tasks && (
        <div className="flex flex-col gap-3">
          {tasks.map((task) => (
              <article key={task.id} className="cursor-pointer rounded-2xl bg-white p-4 shadow-sm" onClick={() => onOpen(task.id)}>
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-semibold">{task.title}</h3>
                  {task.authorVip && <span className="rounded-full bg-[#fff3d6] px-2 py-0.5 text-xs font-bold text-[#9a6700]">{t(lang, "vip.badge")}</span>}
                </div>
                <p className="mt-1 line-clamp-2 text-sm text-[#5c6b76]">{task.description}</p>
                <p className="mt-2 text-sm">{money(lang, task.budgetMdl)} · {placeLabel(lang, task.locationId)}</p>
                <p className="text-sm text-[#5c6b76]">{describeWhen(lang, task.scheduleType, task.scheduleStart, task.scheduleEnd)} · {t(lang, "schedule.zone")}</p>
                {task.photoIds.length > 0 && (
                  <div className="mt-2 flex gap-2">
                    {task.photoIds.slice(0, 3).map((id) => (
                      <img key={id} src={`/api/media/${id}`} alt={task.title} className="h-16 w-16 rounded-lg object-cover" />
                    ))}
                  </div>
                )}
              </article>
            ))}
        </div>
      )}

      <footer className="mt-2 flex gap-2">
        <Btn tone="ghost" onClick={onProfile}>{t(lang, "profile")}</Btn>
        {me?.isAdmin && <Btn tone="ghost" onClick={onAdmin}>{t(lang, "admin")}</Btn>}
      </footer>
    </div>
  );
}

function Chip({ active, children, onClick }: { active: boolean; children: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={`shrink-0 rounded-full px-3 py-1 text-sm ${active ? "bg-[#14924a] text-white" : "bg-white text-[#1c2834]"}`}>
      {children}
    </button>
  );
}
