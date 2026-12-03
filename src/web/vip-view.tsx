import { useState } from "react";
import { t, type Lang } from "../shared/i18n";
import { copyText } from "./api";
import type { createClient } from "./api";
import type { PublicConfig } from "./types";
import { Btn, control, say, ShellTitle } from "./ui";

export function VipView({
  lang,
  config,
  due,
  request,
  onBack,
}: {
  lang: Lang;
  config: PublicConfig;
  due: number;
  request: ReturnType<typeof createClient>["request"];
  onBack: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const [note, setNote] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const digits = config.vip.cardNumber.replace(/\s+/g, "");

  async function paid() {
    const body = new FormData();
    if (file) body.set("screenshot", file);
    try {
      const result = await request<{ notified: boolean; reason?: string }>("/api/vip/paid", { method: "POST", body });
      if (result.reason === "no_admins") setNote(t(lang, "vip.noAdmins"));
      else if (!result.notified) setNote(t(lang, "vip.notNotified"));
      else setNote(`${t(lang, "vip.sent")} ${t(lang, "vip.notified")}`);
    } catch (error) {
      setNote(say(lang, error));
    }
  }

  return (
    <div className="mx-auto flex max-w-lg flex-col gap-3 px-3 py-4">
      <ShellTitle lang={lang} title={t(lang, "vip.title", { days: config.vip.days })} onBack={onBack} />
      <section className="rounded-2xl bg-white p-4 shadow-sm">
        <p className="text-sm text-[#5c6b76]">{t(lang, "vip.lead")}</p>
        <p className="mt-3 text-lg font-semibold">{t(lang, "vip.priceNow", { amount: due })}</p>
        {config.vip.cardNumber ? (
          <>
            <p className="mt-3 text-sm text-[#5c6b76]">{t(lang, "vip.card")}</p>
            <p className="text-xl font-semibold tracking-wide">{config.vip.cardNumber}</p>
            <p className="text-sm">{t(lang, "vip.holder")}: {config.vip.cardHolder}</p>
            <Btn className="mt-3" tone="ghost" onClick={() => { void copyText(digits).then(setCopied); }}>{copied ? t(lang, "vip.copied") : t(lang, "vip.copy")}</Btn>
          </>
        ) : <p>{t(lang, "vip.missing")}</p>}
        <p className="mt-3 text-sm">{t(lang, "vip.manual")}</p>
        <p className="mt-1 text-sm text-[#5c6b76]">{t(lang, "vip.noAuto")}</p>
        <label className="mt-3 block text-sm">
          {t(lang, "vip.screenshot")}
          <input className={`${control} mt-1`} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
        </label>
        <Btn className="mt-3" onClick={() => void paid()} disabled={!config.vip.cardNumber}>{t(lang, "vip.iPaid")}</Btn>
        {note && <p className="mt-3 text-sm">{note}</p>}
      </section>
    </div>
  );
}
