/* The hero's live widget: a contract is scanned, one clause is brushed with the
   reviewer's marker, the finding appears with its law article, and the inspector stamps it. */
import clsx from "clsx";
import { Scale } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";

const CLAUSES = [
  { n: "3.1.", text: "Sotuvçi tovar haqida töğri va töliq maʼlumot berişi şart." },
  {
    n: "3.2.",
    text: "Sotuvçi Platformadagi tovarlarni boşqa elektron savdo maydonçalarida sotmaslik majburiyatini oladi.",
    flag: true,
  },
  { n: "3.3.", text: "Platforma xaridorlar murojaatlarini qabul qiladi va Sotuvçiga yuboradi." },
  { n: "4.1.", text: "Tovar kartoçkasi moderatsiyadan ötgaç, 2 iş kuni içida vitrinada joylaştiriladi." },
];

// idle, scanning, brushed, finding, stamped
const DURATIONS = [900, 1700, 1100, 1900, 2600];

export function HeroDemo() {
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? 4 : 0);

  useEffect(() => {
    if (reduce) return;
    const t = setTimeout(() => setStep((s) => (s + 1) % DURATIONS.length), DURATIONS[step]);
    return () => clearTimeout(t);
  }, [step, reduce]);

  return (
    <div className="relative" aria-label="Ziyrak AI iş jarayoni namunasi">
      <div className="glass relative overflow-hidden rounded-[18px] p-5 shadow-[0_40px_120px_-40px_rgb(0_0_0/0.7)] sm:p-6">
        <div className="mb-4 flex items-center justify-between text-[12.5px] text-white/60">
          <span className="flex items-center gap-2">
            <span className="flex gap-1" aria-hidden>
              <span className="size-2.5 rounded-full bg-white/20" />
              <span className="size-2.5 rounded-full bg-white/20" />
              <span className="size-2.5 rounded-full bg-white/20" />
            </span>
            Sotuvçilar uçun oferta
          </span>
          <span className="rounded-full bg-white/10 px-2 py-0.5">
            {step >= 1 && step < 2 ? "Tekşirilmoqda" : step >= 2 ? "1 ta adolatsiz band" : "Yangi tahrir"}
          </span>
        </div>

        <div className="relative space-y-2.5 font-serif text-[14.5px] leading-[1.6] text-white/85">
          {step === 1 && <div className="scan-beam" />}
          {CLAUSES.map((c) => {
            const marked = c.flag && step >= 2;
            return (
              <p key={c.n} className={clsx("relative pl-4 transition-colors duration-500", marked && "text-white")}>
                <span
                  className={clsx(
                    "absolute bottom-1 left-0 top-1 w-[3px] rounded-full transition-all duration-500",
                    marked ? "bg-[#ff6b5e]" : "bg-white/10",
                  )}
                  aria-hidden
                />
                <span className="mr-1 text-white/45">{c.n}</span>
                {marked ? <mark className="marker marker-draw rounded-[2px] text-[#0a1430]">{c.text}</mark> : c.text}
              </p>
            );
          })}
        </div>

        <AnimatePresence>
          {step >= 3 && (
            <motion.div
              key="finding"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 24, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10 }}
              transition={{ type: "spring", stiffness: 300, damping: 26 }}
              className="relative mt-5 rounded-[12px] bg-white p-4 text-ink shadow-[0_20px_50px_-20px_rgb(0_0_0/0.6)]"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex h-6 items-center gap-1.5 rounded-full bg-carmine-50 px-2.5 text-[12.5px] font-semibold text-carmine">
                  <span className="size-1.5 rounded-full bg-carmine" aria-hidden />
                  Yuqori
                </span>
                <span className="text-[14px] font-semibold">Eksklyuzivlik talabi</span>
              </div>
              <p className="mt-2 text-[13px] leading-snug text-ink-soft">
                Sotuvçini boşqa maydonçalardan çeklaydi. Ustun mavqedagi platforma uçun bu taqiqlangan şart.
              </p>
              <p className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-cobalt">
                <Scale className="size-3.5" aria-hidden />
                «Raqobat töğrisida»gi Qonun, 18-modda
              </p>
              <AnimatePresence>
                {step >= 4 && (
                  <motion.div
                    key="stamp"
                    initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 2, rotate: -16 }}
                    animate={{ opacity: 1, scale: 1, rotate: -8 }}
                    transition={reduce ? { duration: 0.2 } : { type: "spring", stiffness: 520, damping: 20 }}
                    className="absolute -right-2 -top-4 rounded-[8px] border-[2.5px] border-turquoise bg-white/80 px-3 py-1 text-[14px] font-bold text-turquoise"
                  >
                    Tasdiqlandi
                  </motion.div>
                )}
              </AnimatePresence>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* step indicator */}
      <div className="mt-4 flex items-center justify-center gap-1.5" aria-hidden>
        {DURATIONS.map((_, i) => (
          <span
            key={i}
            className={clsx("h-1 rounded-full transition-all duration-500", i === step ? "w-6 bg-saffron" : "w-1.5 bg-white/25")}
          />
        ))}
      </div>
    </div>
  );
}
