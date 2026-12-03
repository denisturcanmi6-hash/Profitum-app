import { useEffect, useState } from "react";
import { t, type Lang } from "../shared/i18n";
import { roleLabel } from "../shared/labels";
import { formatInChisinau } from "../shared/time";
import { copyText } from "./api";
import type { createClient } from "./api";
import type { Health } from "./types";
import { Btn, control, Field, say, ShellTitle } from "./ui";

type Promo = {
  id: number;
  code: string;
  type: string;
  value: number;
  active: boolean;
  batchId: string | null;
  maxUses: number | null;
  useCount: number;
  usedByName: string | null;
  usedAt: number | null;
  validUntil: number | null;
};

type Tab = "promos" | "people" | "vip" | "broadcast" | "stats";

export function AdminView({
  lang,
  health,
  client,
  onBack,
}: {
  lang: Lang;
  health: Health | null;
  client: ReturnType<typeof createClient>;
  onBack: () => void;
}) {
  const [tab, setTab] = useState<Tab>("promos");
  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={t(lang, "admin")} onBack={onBack} />
      <div className="flex gap-2 overflow-x-auto">
        {(["promos", "people", "vip", "broadcast", "stats"] as Tab[]).map((item) => (
          <Btn key={item} tone={tab === item ? "green" : "ghost"} onClick={() => setTab(item)}>
            {t(lang, item === "promos" ? "admin.promos" : item === "people" ? "admin.users" : item === "vip" ? "admin.payments" : item === "broadcast" ? "admin.broadcast" : "admin.stats")}
          </Btn>
        ))}
      </div>
      {tab === "promos" && <Promos lang={lang} client={client} />}
      {tab === "people" && <People lang={lang} client={client} />}
      {tab === "vip" && <Claims lang={lang} client={client} />}
      {tab === "broadcast" && <Broadcast lang={lang} health={health} client={client} />}
      {tab === "stats" && <Stats lang={lang} client={client} />}
    </div>
  );
}

function Promos({ lang, client }: { lang: Lang; client: ReturnType<typeof createClient> }) {
  const [quantity, setQuantity] = useState(50);
  const [expiresOn, setExpiresOn] = useState("");
  const [fresh, setFresh] = useState<string[]>([]);
  const [batchId, setBatchId] = useState("");
  const [rows, setRows] = useState<Promo[]>([]);
  const [note, setNote] = useState("");
  const [custom, setCustom] = useState("GIFTWEEK");
  const [customOpen, setCustomOpen] = useState(false);

  async function load(batch?: string) {
    setRows(await client.request<Promo[]>(`/api/admin/promos${batch ? `?batch=${batch}` : ""}`));
  }
  useEffect(() => { void load().catch((error) => setNote(say(lang, error))); }, [lang, client]);

  async function generate() {
    setNote("");
    try {
      const result = await client.request<{ batchId: string; codes: string[] }>("/api/admin/promos/batch", {
        method: "POST",
        body: JSON.stringify({ quantity, expiresOn: expiresOn || undefined }),
      });
      setFresh(result.codes);
      setBatchId(result.batchId);
      setNote(t(lang, "promo.generated", { count: result.codes.length }));
      await load(result.batchId);
    } catch (error) {
      setNote(say(lang, error));
    }
  }

  async function download(kind: "txt" | "csv") {
    const query = batchId ? `?batch=${encodeURIComponent(batchId)}` : "";
    const body = await client.text(`/api/admin/promos.${kind}${query}`);
    const blob = new Blob([body], { type: kind === "csv" ? "text/csv" : "text/plain" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = kind === "csv" ? "profitum-promos.csv" : "profitum-promos.txt";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="rounded-2xl border-2 border-[#14924a] bg-white p-4">
      <h2 className="text-lg font-semibold">{t(lang, "promo.batchTitle")}</h2>
      <p className="mt-1 text-sm text-[#5c6b76]">{t(lang, "promo.batchHint")}</p>
      <div className="mt-3 flex gap-2">
        {[10, 50, 100].map((count) => (
          <Btn key={count} tone={quantity === count ? "green" : "ghost"} onClick={() => setQuantity(count)}>{count}</Btn>
        ))}
      </div>
      <Field label={t(lang, "promo.quantity")}>
        <input className={control} type="number" min={1} max={500} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} />
      </Field>
      <Field label={t(lang, "promo.expiry")}>
        <input className={control} type="date" value={expiresOn} onChange={(event) => setExpiresOn(event.target.value)} />
      </Field>
      <p className="text-sm">{t(lang, "promo.week")}</p>
      <Btn className="mt-3" onClick={() => void generate()}>{t(lang, "promo.generate")}</Btn>
      {note && <p className="mt-2 text-sm">{note}</p>}
      {fresh.length > 0 && (
        <div className="mt-3">
          <textarea className={control} rows={6} readOnly value={fresh.join("\n")} />
          <div className="mt-2 flex flex-wrap gap-2">
            <Btn tone="ghost" onClick={() => void copyText(fresh.join("\n"))}>{t(lang, "promo.copyAll")}</Btn>
            <Btn tone="ghost" onClick={() => void download("txt")}>{t(lang, "promo.exportText")}</Btn>
            <Btn tone="ghost" onClick={() => void download("csv")}>{t(lang, "promo.exportCsv")}</Btn>
          </div>
        </div>
      )}
      <div className="mt-4 flex flex-col gap-2">
        {rows.length === 0 && <p className="text-sm text-[#5c6b76]">{t(lang, "promo.noCodes")}</p>}
        {rows.map((row) => {
          const usedUp = row.maxUses != null && row.useCount >= row.maxUses;
          return (
            <div key={row.id} className="rounded-xl border border-[#e4ece7] p-2 text-sm">
              <div className="flex items-center justify-between gap-2">
                <code>{row.code}</code>
                <button className="text-xs" onClick={() => void copyText(row.code)}>{t(lang, "promo.copy")}</button>
              </div>
              <p className={usedUp || !row.active ? "text-[#a33b3b]" : "text-[#14924a]"}>
                {!row.active ? t(lang, "admin.disable") : usedUp || row.useCount > 0 ? t(lang, "promo.used") : t(lang, "promo.unused")}
                {row.usedByName ? ` · ${row.usedByName}` : ""} {row.usedAt ? ` · ${formatInChisinau(row.usedAt, lang)}` : ""}
              </p>
              {row.active && <button className="text-xs text-[#a33b3b]" onClick={() => void client.request(`/api/admin/promos/${row.id}/disable`, { method: "POST" }).then(() => load(batchId || undefined))}>{t(lang, "admin.disable")}</button>}
            </div>
          );
        })}
      </div>
      <button className="mt-4 text-sm font-medium text-[#5c6b76]" onClick={() => setCustomOpen((value) => !value)}>{t(lang, "promo.customTitle")}</button>
      {customOpen && (
        <form className="mt-2 rounded-xl bg-[#f7faf8] p-3" onSubmit={(event) => {
          event.preventDefault();
          void client.request("/api/admin/promos", { method: "POST", body: JSON.stringify({ code: custom, type: "vip_days", value: 7, maxUses: 1, maxUsesPerUser: 1 }) })
            .then(() => load())
            .catch((error) => setNote(say(lang, error)));
        }}>
          <p className="text-sm text-[#5c6b76]">{t(lang, "promo.customHint")}</p>
          <input className={`${control} mt-2`} value={custom} onChange={(event) => setCustom(event.target.value)} />
          <Btn className="mt-2" type="submit">{t(lang, "admin.createPromo")}</Btn>
        </form>
      )}
    </section>
  );
}

function People({ lang, client }: { lang: Lang; client: ReturnType<typeof createClient> }) {
  const [rows, setRows] = useState<{ telegramId: number; displayName: string | null; username: string | null; role: string | null; verified: boolean; vipUntil: number | null }[]>([]);
  useEffect(() => { void client.request<typeof rows>("/api/admin/users").then(setRows); }, [client]);
  return (
    <section className="rounded-2xl bg-white p-3">
      <Btn tone="ghost" onClick={() => void client.text("/api/admin/users.csv").then((body) => {
        const url = URL.createObjectURL(new Blob([body], { type: "text/csv" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = "profitum-users.csv";
        link.click();
        URL.revokeObjectURL(url);
      })}>{t(lang, "admin.export")}</Btn>
      {rows.map((row) => (
        <div key={row.telegramId} className="mt-3 border-t border-[#eef3f0] pt-2 text-sm">
          <p className="font-medium">{row.displayName || row.username || row.telegramId}</p>
          <p>{roleLabel(lang, row.role)} · {row.telegramId} {row.verified ? `· ${t(lang, "task.verified")}` : ""}</p>
          <div className="mt-1 flex gap-2">
            <Btn tone="ghost" onClick={() => void client.request(`/api/admin/users/${row.telegramId}/vip`, { method: "POST", body: JSON.stringify({ days: 30 }) }).then(() => client.request<typeof rows>("/api/admin/users").then(setRows))}>{t(lang, "admin.grant")}</Btn>
            <Btn tone="ghost" onClick={() => void client.request(`/api/admin/users/${row.telegramId}/verified`, { method: "POST", body: JSON.stringify({ verified: !row.verified }) }).then(() => client.request<typeof rows>("/api/admin/users").then(setRows))}>{row.verified ? t(lang, "admin.unverify") : t(lang, "admin.verify")}</Btn>
          </div>
        </div>
      ))}
    </section>
  );
}

function Claims({ lang, client }: { lang: Lang; client: ReturnType<typeof createClient> }) {
  const [rows, setRows] = useState<{ id: number; name: string | null; username: string | null; amountMdl: number; days: number; status: string }[]>([]);
  const load = () => client.request<typeof rows>("/api/admin/claims").then(setRows);
  useEffect(() => { void load(); }, [client]);
  return (
    <section className="rounded-2xl bg-white p-3">
      {rows.length === 0 && <p className="text-sm">{t(lang, "admin.noClaims")}</p>}
      {rows.map((row) => (
        <div key={row.id} className="mt-3 border-t pt-2 text-sm">
          <p>{row.name || row.username} · {row.amountMdl} MDL · {row.days} · {row.status}</p>
          {row.status === "pending" && (
            <div className="mt-1 flex gap-2">
              <Btn onClick={() => void client.request(`/api/admin/claims/${row.id}/grant`, { method: "POST" }).then(load)}>{t(lang, "bot.vipGrant")}</Btn>
              <Btn tone="danger" onClick={() => void client.request(`/api/admin/claims/${row.id}/reject`, { method: "POST" }).then(load)}>{t(lang, "bot.vipReject")}</Btn>
            </div>
          )}
        </div>
      ))}
    </section>
  );
}

function Broadcast({ lang, health, client }: { lang: Lang; health: Health | null; client: ReturnType<typeof createClient> }) {
  const [audience, setAudience] = useState("all");
  const [text, setText] = useState("");
  const [count, setCount] = useState(0);
  const [confirm, setConfirm] = useState(false);
  const [note, setNote] = useState("");
  const [rows, setRows] = useState<{ id: number; status: string; sent: number; failed: number; blocked: number; audience: string }[]>([]);
  useEffect(() => {
    void client.request<{ count: number }>(`/api/admin/broadcast/preview?audience=${audience}`).then((data) => setCount(data.count)).catch(() => setCount(0));
  }, [audience, client]);
  useEffect(() => { void client.request<typeof rows>("/api/admin/broadcasts").then(setRows); }, [client]);

  async function sendTest() {
    const body = new FormData();
    body.set("text", text);
    try {
      await client.request("/api/admin/broadcast/test", { method: "POST", body });
      setNote(t(lang, "broadcast.testOk"));
    } catch {
      setNote(health?.botConfigured ? t(lang, "broadcast.testFail") : t(lang, "broadcast.noToken"));
    }
  }
  async function send() {
    const body = new FormData();
    body.set("text", text);
    body.set("audience", audience);
    const created = await client.request<{ id: number }>("/api/admin/broadcast", { method: "POST", body });
    setConfirm(false);
    for (let i = 0; i < 30; i += 1) {
      const row = await client.request<{ status: string; sent: number; failed: number; blocked: number }>(`/api/admin/broadcasts/${created.id}`);
      if (row.status === "done" || row.status === "failed") {
        setNote(t(lang, "broadcast.sentStats", row));
        setRows(await client.request("/api/admin/broadcasts"));
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 300));
    }
  }
  return (
    <section className="rounded-2xl bg-white p-4">
      <h2 className="font-semibold">{t(lang, "broadcast.title")}</h2>
      <p className="mt-1 text-sm text-[#5c6b76]">{t(lang, "broadcast.hint")}</p>
      <p className="mt-1 text-sm">{t(lang, "broadcast.onlyOwn")}</p>
      {!health?.botConfigured && <p className="mt-2 text-sm text-[#9a6700]">{t(lang, "broadcast.noToken")}</p>}
      <textarea className={`${control} mt-3`} rows={4} placeholder={t(lang, "broadcast.textPh")} value={text} onChange={(event) => setText(event.target.value)} />
      <div className="mt-2 flex flex-col gap-1 text-sm">
        {(["all", "masters", "customers", "vip"] as const).map((item) => (
          <label key={item}><input type="radio" name="aud" checked={audience === item} onChange={() => setAudience(item)} /> {t(lang, item === "all" ? "broadcast.all" : item === "masters" ? "broadcast.masters" : item === "customers" ? "broadcast.customers" : "broadcast.vip")}</label>
        ))}
      </div>
      <p className="mt-2 text-sm font-medium">{t(lang, "broadcast.count", { count })}</p>
      <div className="mt-2 flex gap-2">
        <Btn tone="ghost" onClick={() => void sendTest()} disabled={!text.trim()}>{t(lang, "broadcast.test")}</Btn>
        <Btn onClick={() => confirm ? void send() : setConfirm(true)} disabled={!text.trim() || count === 0}>{confirm ? t(lang, "broadcast.confirmSend", { count }) : t(lang, "broadcast.send")}</Btn>
      </div>
      {note && <p className="mt-2 text-sm">{note}</p>}
      <h3 className="mt-4 font-medium">{t(lang, "broadcast.history")}</h3>
      {rows.map((row) => <p key={row.id} className="text-sm">{row.audience}: {t(lang, "broadcast.sentStats", row)} ({row.status})</p>)}
    </section>
  );
}

function Stats({ lang, client }: { lang: Lang; client: ReturnType<typeof createClient> }) {
  const [stats, setStats] = useState<Record<string, number> | null>(null);
  useEffect(() => { void client.request<Record<string, number>>("/api/admin/stats").then(setStats); }, [client]);
  if (!stats) return <p>{t(lang, "loading")}</p>;
  const lines: [string, number][] = [
    ["admin.totalUsers", stats.users],
    ["admin.customers", stats.customers],
    ["admin.masters", stats.masters],
    ["admin.newUsers", stats.newUsers7d],
    ["admin.vipActive", stats.vipActive],
    ["admin.verified", stats.verified],
    ["admin.openTasks", stats.openTasks],
  ];
  return (
    <section className="grid grid-cols-2 gap-2">
      {lines.map(([key, value]) => (
        <div key={key} className="rounded-2xl bg-white p-3">
          <p className="text-xs text-[#5c6b76]">{t(lang, key as "admin.stats")}</p>
          <p className="text-2xl font-semibold">{value}</p>
        </div>
      ))}
    </section>
  );
}
