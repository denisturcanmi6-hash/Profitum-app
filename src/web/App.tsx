import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isLang, normalizeLang, t, type Lang } from "../shared/i18n";
import { createClient } from "./api";
import { AdminView } from "./admin-view";
import { CreateTask } from "./create-task";
import { Home } from "./home";
import { PersonView, ProfileView } from "./profile-view";
import { TaskView } from "./task-view";
import type { Health, Me, PublicConfig } from "./types";
import { Btn, say } from "./ui";
import { VipView } from "./vip-view";

type View =
  | { name: "home" }
  | { name: "create" }
  | { name: "task"; id: number }
  | { name: "profile"; onboard?: boolean }
  | { name: "person"; id: number }
  | { name: "vip" }
  | { name: "admin" };

function initialLang(): Lang {
  const saved = localStorage.getItem("profitum-lang");
  if (isLang(saved)) return saved;
  return normalizeLang(window.Telegram?.WebApp?.initDataUnsafe?.user?.language_code);
}

export function App() {
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [devId, setDevId] = useState(() => localStorage.getItem("profitum-dev") || "1001");
  const [health, setHealth] = useState<Health | null>(null);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [view, setView] = useState<View>({ name: "home" });
  const [bootError, setBootError] = useState("");
  const langChosen = useRef(Boolean(localStorage.getItem("profitum-lang")));

  const headers = useCallback((): Record<string, string> => {
    const initData = window.Telegram?.WebApp?.initData;
    if (initData) return { "X-Telegram-Init-Data": initData };
    if (health?.devMode && devId) return { "X-Dev-User-Id": devId };
    return {};
  }, [devId, health?.devMode]);

  const client = useMemo(() => createClient(headers), [headers]);

  const setLang = (next: Lang) => {
    langChosen.current = true;
    setLangState(next);
    localStorage.setItem("profitum-lang", next);
    const authed = Boolean(window.Telegram?.WebApp?.initData) || (health?.devMode && devId);
    if (!authed) return;
    void client.request("/api/me/language", { method: "POST", body: JSON.stringify({ language: next }) }).catch(() => undefined);
  };

  useEffect(() => {
    void (async () => {
      try {
        const [nextHealth, nextConfig] = await Promise.all([
          client.request<Health>("/api/health"),
          client.request<PublicConfig>("/api/public-config"),
        ]);
        setHealth(nextHealth);
        setConfig(nextConfig);
      } catch (error) {
        setBootError(say(lang, error));
      }
    })();
  }, [client]);

  useEffect(() => {
    if (!health) return;
    const authed = Boolean(window.Telegram?.WebApp?.initData) || (health.devMode && devId);
    if (!authed) {
      setMe(null);
      return;
    }
    void client.request<Me>("/api/me").then((next) => {
      setMe(next);
      if (!langChosen.current && isLang(next.language)) setLangState(next.language);
      if (!next.profileComplete && !sessionStorage.getItem("profitum-skip-profile")) setView({ name: "profile", onboard: true });
    }).catch((error) => setBootError(say(lang, error)));
  }, [health, devId, client]);

  const quoteDue = me?.discount?.type === "percent"
    ? Math.max(0, Math.round((config?.vip.priceMdl ?? 199) * (100 - (me.discount.value ?? 0)) / 100))
    : me?.discount?.type === "fixed"
      ? Math.max(0, (config?.vip.priceMdl ?? 199) - (me.discount.value ?? 0))
      : config?.vip.priceMdl ?? 199;

  return (
    <div className="min-h-screen pb-16">
      {view.name === "home" && (
        <Home
          lang={lang}
          setLang={setLang}
          me={me}
          config={config}
          onCreate={() => setView(me && !me.profileComplete ? { name: "profile", onboard: true } : { name: "create" })}
          onOpen={(id) => setView({ name: "task", id })}
          onPerson={(id) => setView({ name: "person", id })}
          onProfile={() => setView({ name: "profile" })}
          onVip={() => setView({ name: "vip" })}
          onAdmin={() => setView({ name: "admin" })}
          request={client.request}
          onRedeemed={() => { void client.request<Me>("/api/me").then(setMe); }}
        />
      )}
      {view.name === "create" && <CreateTask lang={lang} request={client.request} onBack={() => setView({ name: "home" })} onCreated={(id) => setView({ name: "task", id })} />}
      {view.name === "task" && <TaskView lang={lang} id={view.id} me={me} request={client.request} onBack={() => setView({ name: "home" })} onPerson={(id) => setView({ name: "person", id })} />}
      {view.name === "profile" && (
        <ProfileView
          lang={lang}
          me={me}
          onboard={view.onboard}
          request={client.request}
          onBack={() => { sessionStorage.setItem("profitum-skip-profile", "1"); setView({ name: "home" }); }}
          onSaved={(next) => { setMe(next); if (next.profileComplete) setView({ name: "home" }); }}
        />
      )}
      {view.name === "person" && <PersonView lang={lang} id={view.id} request={client.request} onBack={() => setView({ name: "home" })} />}
      {view.name === "vip" && config && <VipView lang={lang} config={config} due={quoteDue} request={client.request} onBack={() => setView({ name: "home" })} />}
      {view.name === "admin" && <AdminView lang={lang} health={health} client={client} onBack={() => setView({ name: "home" })} />}
      {bootError && view.name === "home" && <p className="px-4 text-sm text-[#a33b3b]">{bootError}</p>}
      {health?.devMode && !window.Telegram?.WebApp?.initData && (
        <div className="fixed inset-x-0 bottom-0 z-30 flex items-center justify-between gap-2 border-t bg-white/95 px-3 py-2 text-sm">
          <span>{t(lang, "dev.banner")}</span>
          <select value={devId} onChange={(event) => { setDevId(event.target.value); localStorage.setItem("profitum-dev", event.target.value); }}>
            <option value="1001">1001</option>
            <option value="1002">1002</option>
            <option value="1003">1003</option>
          </select>
          <Btn tone="ghost" onClick={() => setView({ name: "home" })}>OK</Btn>
        </div>
      )}
    </div>
  );
}
