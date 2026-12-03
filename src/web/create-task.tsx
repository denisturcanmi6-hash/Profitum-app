import { useState } from "react";
import { CATEGORIES, LOCATIONS } from "../shared/catalog";
import { t, type Lang } from "../shared/i18n";
import { categoryLabel } from "../shared/labels";
import type { createClient } from "./api";
import { Btn, control, Field, say, ShellTitle } from "./ui";

export function CreateTask({
  lang,
  request,
  onBack,
  onCreated,
}: {
  lang: Lang;
  request: ReturnType<typeof createClient>["request"];
  onBack: () => void;
  onCreated: (id: number) => void;
}) {
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [budget, setBudget] = useState("500");
  const [category, setCategory] = useState("repair");
  const [locationId, setLocationId] = useState("c-centru");
  const [scheduleType, setScheduleType] = useState("asap");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function publish() {
    setError("");
    if (photos.length > 4) {
      setError(t(lang, "err.too_many"));
      return;
    }
    const body = new FormData();
    body.set("title", title);
    body.set("description", description);
    body.set("budgetMdl", budget);
    body.set("category", category);
    body.set("locationId", locationId);
    body.set("scheduleType", scheduleType);
    body.set("scheduleStart", start);
    body.set("scheduleEnd", end);
    for (const photo of photos) body.append("photos", photo);
    setBusy(true);
    try {
      const created = await request<{ id: number }>("/api/tasks", { method: "POST", body });
      onCreated(created.id);
    } catch (err) {
      setError(say(lang, err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={t(lang, "create.title")} onBack={onBack} />
      <section className="rounded-2xl border border-[#f3ddc0] bg-[#fff8ef] p-4">
        <h2 className="font-semibold"><span className="text-[#c47b2b]">ᛟ</span> {t(lang, "deposit.option")}</h2>
        <p className="mt-1 text-sm text-[#5c6b76]">{t(lang, "deposit.postponed")}</p>
        <p className="mt-2 text-sm text-[#5c6b76]">{t(lang, "deposit.detailsSoon")}</p>
      </section>
      <Field label={t(lang, "create.taskTitle")}><input className={control} value={title} placeholder={t(lang, "create.titlePh")} onChange={(event) => setTitle(event.target.value)} /></Field>
      <Field label={t(lang, "create.description")}><textarea className={control} rows={4} value={description} placeholder={t(lang, "create.descPh")} onChange={(event) => setDescription(event.target.value)} /></Field>
      <Field label={t(lang, "create.budget")}><input className={control} value={budget} inputMode="numeric" onChange={(event) => setBudget(event.target.value)} /></Field>
      <Field label={t(lang, "create.category")}>
        <select className={control} value={category} onChange={(event) => setCategory(event.target.value)}>
          {CATEGORIES.map((item) => <option key={item} value={item}>{categoryLabel(lang, item)}</option>)}
        </select>
      </Field>
      <Field label={t(lang, "create.location")}>
        <select className={control} value={locationId} onChange={(event) => setLocationId(event.target.value)}>
          <optgroup label={t(lang, "filter.chisinau")}>
            {LOCATIONS.filter((item) => item.group === "chisinau").map((item) => <option key={item.id} value={item.id}>{item[lang]}</option>)}
          </optgroup>
          <optgroup label={t(lang, "filter.moldova")}>
            {LOCATIONS.filter((item) => item.group === "moldova").map((item) => <option key={item.id} value={item.id}>{item[lang]}</option>)}
          </optgroup>
        </select>
      </Field>
      <div className="rounded-2xl bg-white p-3">
        <p className="text-sm font-medium">{t(lang, "create.schedule")}</p>
        <p className="mb-2 text-xs text-[#5c6b76]">{t(lang, "schedule.zone")}</p>
        {(["asap", "datetime", "window"] as const).map((item) => (
          <label key={item} className="mr-3 text-sm">
            <input type="radio" name="when" checked={scheduleType === item} onChange={() => setScheduleType(item)} /> {t(lang, item === "asap" ? "create.asap" : item === "datetime" ? "create.datetime" : "create.window")}
          </label>
        ))}
        {scheduleType !== "asap" && (
          <div className="mt-2 grid gap-2">
            <Field label={t(lang, "create.start")}><input className={control} type="datetime-local" value={start} onChange={(event) => setStart(event.target.value)} /></Field>
            {scheduleType === "window" && <Field label={t(lang, "create.end")}><input className={control} type="datetime-local" value={end} onChange={(event) => setEnd(event.target.value)} /></Field>}
          </div>
        )}
      </div>
      <Field label={t(lang, "task.photos")}>
        <input className={control} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => setPhotos([...(event.target.files ?? [])])} />
        <p className="mt-1 text-xs text-[#5c6b76]">{t(lang, "task.photoRules")}</p>
      </Field>
      {error && <p className="text-sm text-[#a33b3b]">{error}</p>}
      <Btn onClick={publish} disabled={busy}>{t(lang, "create.publish")}</Btn>
    </div>
  );
}
