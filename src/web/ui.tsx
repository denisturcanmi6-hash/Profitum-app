import type { ButtonHTMLAttributes, ReactNode } from "react";
import { LANGS, t, type Lang } from "../shared/i18n";
import { errorText } from "../shared/labels";

export function Btn({
  children,
  tone = "green",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "green" | "amber" | "ghost" | "danger" }) {
  const tones = {
    green: "bg-[#14924a] text-white hover:bg-[#0e7a3c]",
    amber: "bg-[#f0a202] text-[#3b2a00] hover:bg-[#d89000]",
    ghost: "bg-white text-[#1c2834] border border-[#d7e2db]",
    danger: "bg-white text-[#a33b3b] border border-[#f0c9c9]",
  };
  return (
    <button {...props} className={`rounded-full px-4 py-2 text-sm font-semibold disabled:opacity-50 ${tones[tone]} ${props.className ?? ""}`}>
      {children}
    </button>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-[#3d4d5c]">{label}</span>
      {children}
    </label>
  );
}

export const control = "w-full rounded-xl border border-[#d7e2db] bg-white px-3 py-2 outline-none focus:border-[#14924a]";

export function LangSwitch({ lang, onChange }: { lang: Lang; onChange: (lang: Lang) => void }) {
  return (
    <div className="flex rounded-full bg-white/80 p-0.5 text-xs font-bold">
      {LANGS.map((item) => (
        <button
          key={item}
          type="button"
          className={`rounded-full px-2 py-1 uppercase ${item === lang ? "bg-[#14924a] text-white" : "text-[#3d4d5c]"}`}
          onClick={() => onChange(item)}
        >
          {item}
        </button>
      ))}
    </div>
  );
}

export function Stars({ value, onChange }: { value: number; onChange?: (value: number) => void }) {
  return (
    <div className="flex gap-1 text-xl">
      {[1, 2, 3, 4, 5].map((star) => (
        <button key={star} type="button" className={star <= value ? "text-[#f0a202]" : "text-[#d5ddd8]"} onClick={() => onChange?.(star)}>
          ★
        </button>
      ))}
    </div>
  );
}

export function Banner({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#f3ddc0] bg-[#fff8ef] p-4 shadow-sm">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="mt-1 text-sm text-[#5c6b76]">{children}</div>
    </section>
  );
}

export function errorCode(error: unknown): string {
  return typeof error === "object" && error && "code" in error ? String((error as { code: string }).code) : "generic";
}

export function say(lang: Lang, error: unknown): string {
  return errorText(lang, errorCode(error));
}

export function ShellTitle({ lang, title, onBack }: { lang: Lang; title: string; onBack: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-3">
      <Btn tone="ghost" onClick={onBack}>{t(lang, "back")}</Btn>
      <h1 className="text-xl font-semibold">{title}</h1>
    </div>
  );
}
