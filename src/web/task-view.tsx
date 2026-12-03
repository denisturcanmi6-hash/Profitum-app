import { useEffect, useState } from "react";
import { t, type Lang } from "../shared/i18n";
import { categoryLabel, describeWhen, money, placeLabel } from "../shared/labels";
import type { createClient } from "./api";
import type { Me } from "./types";
import { Btn, control, Field, say, ShellTitle, Stars } from "./ui";

type Detail = {
  task: {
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
    authorName: string;
    authorId: number;
    photoIds: number[];
    authorVip: boolean;
  };
  author: { displayName: string; contacts: { phone: string | null; telegram: string | null } | null };
  chosen: { telegramId: number; displayName: string; verified: boolean; ratingAvg: number | null; ratingCount: number; contacts: { phone: string | null; telegram: string | null } | null } | null;
  responses: { id: number; masterId: number; priceMdl: number; message: string; status: string; master: { displayName: string; verified: boolean; vip: boolean; ratingAvg: number | null; ratingCount: number } }[];
  threads: { masterId: number; masterName: string; canPost: boolean; messages: { id: number; senderId: number; body: string }[] }[];
  review: { stars: number; text: string } | null;
  canRespond: boolean;
  canChoose: boolean;
  canComplete: boolean;
  canCancel: boolean;
  canReview: boolean;
};

export function TaskView({
  lang,
  id,
  me,
  request,
  onBack,
  onPerson,
}: {
  lang: Lang;
  id: number;
  me: Me | null;
  request: ReturnType<typeof createClient>["request"];
  onBack: () => void;
  onPerson: (id: number) => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState("");
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState("");
  const [chat, setChat] = useState("");
  const [thread, setThread] = useState<number | null>(null);
  const [stars, setStars] = useState(5);
  const [review, setReview] = useState("");
  const [confirmCancel, setConfirmCancel] = useState(false);
  const [photo, setPhoto] = useState<number | null>(null);

  async function load() {
    setError("");
    try {
      const data = await request<Detail>(`/api/tasks/${id}`);
      setDetail(data);
      if (data.threads[0] && thread == null) setThread(data.threads[0].masterId);
    } catch (err) {
      setError(say(lang, err));
    }
  }

  useEffect(() => {
    void load();
  }, [id]);

  async function act(path: string, body?: unknown) {
    setError("");
    try {
      await request(path, { method: "POST", body: body ? JSON.stringify(body) : undefined });
      await load();
    } catch (err) {
      setError(say(lang, err));
    }
  }

  if (!detail && !error) return <p className="p-6 text-center">{t(lang, "loading")}</p>;
  if (!detail) {
    return (
      <div className="p-6 text-center">
        <p>{error || t(lang, "loadError")}</p>
        <Btn className="mt-3" onClick={() => void load()}>{t(lang, "retry")}</Btn>
      </div>
    );
  }
  const activeThread = detail.threads.find((item) => item.masterId === thread) ?? detail.threads[0];
  const statusKey = detail.task.status === "in_progress" ? "status.in_progress" : (`status.${detail.task.status}` as "status.open");

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={detail.task.title} onBack={onBack} />
      <div className="rounded-2xl bg-white p-4 shadow-sm">
        <p className="text-sm text-[#5c6b76]">{categoryLabel(lang, detail.task.category)} · {t(lang, statusKey)} {detail.task.authorVip && "· VIP"}</p>
        <p className="mt-2">{detail.task.description}</p>
        <p className="mt-2 text-sm">{t(lang, "task.budget")}: {money(lang, detail.task.budgetMdl)}</p>
        <p className="text-sm">{placeLabel(lang, detail.task.locationId)}</p>
        <p className="text-sm">{describeWhen(lang, detail.task.scheduleType, detail.task.scheduleStart, detail.task.scheduleEnd)} · {t(lang, "schedule.zone")}</p>
        <button className="mt-2 text-sm font-medium text-[#14924a]" onClick={() => onPerson(detail.task.authorId)}>{t(lang, "task.by")}: {detail.task.authorName}</button>
        {detail.chosen && (
          <p className="mt-2 text-sm">
            {t(lang, "task.chosen")}: <button className="font-medium" onClick={() => onPerson(detail.chosen!.telegramId)}>{detail.chosen.displayName}</button>
            {detail.chosen.verified && <span className="ml-2 rounded-full bg-[#e7f6ee] px-2 py-0.5 text-xs">{t(lang, "task.verified")}</span>}
          </p>
        )}
        <div className="mt-3 grid grid-cols-3 gap-2">
          {detail.task.photoIds.map((photoId) => (
            <button key={photoId} onClick={() => setPhoto(photoId)}>
              <img src={`/api/media/${photoId}`} alt={detail.task.title} className="h-24 w-full rounded-lg object-cover" />
            </button>
          ))}
        </div>
      </div>

      {detail.canRespond && (
        <form className="rounded-2xl bg-white p-4" onSubmit={(event) => { event.preventDefault(); void act(`/api/tasks/${id}/responses`, { priceMdl: Number(price), message }); }}>
          <h2 className="font-semibold">{t(lang, "task.respond")}</h2>
          <Field label={t(lang, "task.price")}><input className={control} value={price} onChange={(event) => setPrice(event.target.value)} /></Field>
          <Field label={t(lang, "task.message")}><textarea className={control} value={message} onChange={(event) => setMessage(event.target.value)} /></Field>
          <Btn className="mt-2" type="submit">{t(lang, "task.sendOffer")}</Btn>
        </form>
      )}

      <section className="rounded-2xl bg-white p-4">
        <h2 className="font-semibold">{t(lang, "task.responses")}</h2>
        {detail.responses.length === 0 && <p className="mt-2 text-sm text-[#5c6b76]">{t(lang, "task.noResponses")}</p>}
        {detail.responses.map((item) => (
          <div key={item.id} className="mt-3 border-t border-[#eef3f0] pt-3">
            <button className="font-medium" onClick={() => onPerson(item.masterId)}>{item.master.displayName}</button>
            {item.master.vip && <span className="ml-2 rounded-full bg-[#fff3d6] px-2 py-0.5 text-xs font-bold text-[#9a6700]">{t(lang, "vip.badge")}</span>}
            {item.master.verified && <span className="ml-2 text-xs">{t(lang, "task.verified")}</span>}
            <p className="text-sm">{money(lang, item.priceMdl)} · {item.master.ratingAvg ?? "—"} ({item.master.ratingCount})</p>
            <p className="text-sm">{item.message}</p>
            {detail.canChoose && item.status === "pending" && <Btn className="mt-2" onClick={() => void act(`/api/tasks/${id}/choose`, { responseId: item.id })}>{t(lang, "task.choose")}</Btn>}
          </div>
        ))}
      </section>

      <section className="rounded-2xl bg-white p-4">
        <h2 className="font-semibold">{t(lang, "task.chat")}</h2>
        <p className="mt-1 text-sm text-[#5c6b76]">{detail.chosen ? t(lang, "task.revealedContacts") : t(lang, "task.hiddenContacts")}</p>
        {detail.chosen?.contacts && <p className="text-sm">{detail.chosen.contacts.phone} {detail.chosen.contacts.telegram}</p>}
        {detail.author.contacts && me && me.telegramId !== detail.task.authorId && <p className="text-sm">{detail.author.contacts.phone} {detail.author.contacts.telegram}</p>}
        {detail.threads.length > 1 && (
          <select className={`${control} mt-2`} value={activeThread?.masterId ?? ""} onChange={(event) => setThread(Number(event.target.value))}>
            {detail.threads.map((item) => <option key={item.masterId} value={item.masterId}>{item.masterName}</option>)}
          </select>
        )}
        <div className="mt-2 flex flex-col gap-2">
          {activeThread?.messages.map((item) => (
            <p key={item.id} className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${me && item.senderId === me.telegramId ? "self-end bg-[#e7f6ee]" : "bg-[#f4f7f5]"}`}>{item.body}</p>
          ))}
        </div>
        {activeThread?.canPost && (
          <form className="mt-2 flex gap-2" onSubmit={(event) => { event.preventDefault(); void act(`/api/tasks/${id}/messages`, { masterId: activeThread.masterId, text: chat }).then(() => setChat("")); }}>
            <input className={control} value={chat} placeholder={t(lang, "task.chatPlaceholder")} onChange={(event) => setChat(event.target.value)} />
            <Btn type="submit">{t(lang, "task.send")}</Btn>
          </form>
        )}
      </section>

      {detail.canReview && (
        <form className="rounded-2xl bg-white p-4" onSubmit={(event) => { event.preventDefault(); void act(`/api/tasks/${id}/review`, { stars, text: review }); }}>
          <h2 className="font-semibold">{t(lang, "task.review")}</h2>
          <Stars value={stars} onChange={setStars} />
          <textarea className={`${control} mt-2`} placeholder={t(lang, "task.reviewPlaceholder")} value={review} onChange={(event) => setReview(event.target.value)} />
          <Btn className="mt-2" type="submit">{t(lang, "task.submitReview")}</Btn>
        </form>
      )}
      {detail.review && <p className="rounded-2xl bg-white p-4 text-sm">{t(lang, "task.reviewed")} · {"★".repeat(detail.review.stars)} {detail.review.text}</p>}

      <div className="flex gap-2">
        {detail.canComplete && <Btn onClick={() => void act(`/api/tasks/${id}/status`, { status: "completed" })}>{t(lang, "task.complete")}</Btn>}
        {detail.canCancel && <Btn tone="danger" onClick={() => confirmCancel ? void act(`/api/tasks/${id}/status`, { status: "cancelled" }) : setConfirmCancel(true)}>{confirmCancel ? t(lang, "task.confirmCancel") : t(lang, "task.cancelTask")}</Btn>}
      </div>
      {error && <p className="text-sm text-[#a33b3b]">{error}</p>}
      {photo && (
        <button className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={() => setPhoto(null)}>
          <img src={`/api/media/${photo}`} alt="" className="h-auto max-h-[85vh] w-auto min-w-[min(92vw,480px)] max-w-[92vw] rounded-xl object-contain" />
        </button>
      )}
    </div>
  );
}
