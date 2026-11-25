/* Side panels and dialogs used on the desk: article picker for a new string, source overlay. */
import * as Dialog from "@radix-ui/react-dialog";
import { useQuery } from "@tanstack/react-query";
import { ExternalLink, Scale, Search, X } from "lucide-react";
import { useState } from "react";
import { api } from "../../lib/api";
import { Input, Spinner } from "../ui";

export function ArticlePicker({
  sourceId,
  title,
  clauseLabel,
  onPick,
  onClose,
}: {
  sourceId: number | null;
  title: string;
  clauseLabel: string;
  onPick: (articleId: string) => void;
  onClose: () => void;
}) {
  const [q, setQ] = useState("");
  const source = useQuery({ queryKey: ["source", sourceId], queryFn: () => api.source(sourceId!), enabled: sourceId !== null });
  const list = (source.data?.articles ?? []).filter(
    (a) => !q.trim() || `${a.article} ${a.title} ${a.excerpt}`.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Dialog.Root open={sourceId !== null} onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[80] bg-night/55 backdrop-blur-[3px]" />
        <Dialog.Content className="fixed inset-x-0 top-[8vh] z-[90] mx-auto max-h-[80vh] w-[min(640px,calc(100vw-32px))] overflow-hidden rounded-[16px] bg-sheet shadow-[var(--shadow-overlay)] data-[state=open]:animate-[pop_180ms_ease-out]">
          <div className="tile-stripe h-1" aria-hidden />
          <div className="flex items-start justify-between gap-4 p-6 pb-3">
            <div>
              <Dialog.Title className="text-[18px] font-semibold">Qaysi moddaga zid?</Dialog.Title>
              <Dialog.Description className="mt-1 text-[13.5px] text-ink-soft">
                {clauseLabel} va «{title}» orasida yangi ip. Moddani tanlang, u topilmaga qöşiladi.
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button type="button" className="rounded-md p-1.5 text-ink-faint hover:bg-ink/5 hover:text-ink" aria-label="Yopiş">
                <X className="size-5" />
              </button>
            </Dialog.Close>
          </div>
          <div className="px-6 pb-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint" aria-hidden />
              <Input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Modda raqami yoki söz" className="pl-9" />
            </div>
          </div>
          <ul className="scroll-thin max-h-[52vh] overflow-y-auto border-t border-rule">
            {source.isLoading && (
              <li className="p-6">
                <Spinner />
              </li>
            )}
            {list.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={() => onPick(a.id)}
                  className="block w-full px-6 py-3 text-left transition-colors hover:bg-cobalt-50"
                >
                  <p className="text-[14px] font-semibold">
                    {a.article}-modda. <span className="font-normal">{a.title}</span>
                  </p>
                  <p className="mt-0.5 line-clamp-2 font-serif text-[12.5px] text-ink-soft">{a.excerpt}</p>
                </button>
              </li>
            ))}
          </ul>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function SourceOverlay({ sourceId, onClose }: { sourceId: number; onClose: () => void }) {
  const source = useQuery({ queryKey: ["source", sourceId], queryFn: () => api.source(sourceId) });
  return (
    <aside className="absolute bottom-16 right-3 top-20 z-10 flex w-[380px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-[14px] bg-sheet shadow-[var(--shadow-overlay)]">
      <div className="tile-stripe h-1" aria-hidden />
      <div className="flex items-start justify-between gap-3 p-5 pb-3">
        <div>
          <p className="flex items-center gap-1.5 text-[12px] text-ink-faint">
            <Scale className="size-3.5 text-cobalt" aria-hidden /> {source.data?.act || "Huquqiy manba"}
          </p>
          <h3 className="mt-1 text-[16px] font-semibold leading-snug">{source.data?.title}</h3>
          {source.data?.url && (
            <a href={source.data.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1 text-[12.5px] font-medium text-cobalt hover:underline">
              Töliq matn <ExternalLink className="size-3.5" aria-hidden />
            </a>
          )}
        </div>
        <button onClick={onClose} className="rounded-md p-1 text-ink-faint hover:bg-ink/5 hover:text-ink" aria-label="Yopiş">
          <X className="size-5" />
        </button>
      </div>
      <ol className="scroll-thin flex-1 space-y-3 overflow-y-auto border-t border-rule px-5 py-3">
        {source.isLoading && <Spinner />}
        {source.data?.articles?.map((a) => (
          <li key={a.id}>
            <p className="text-[13px] font-semibold">
              {a.article}-modda. <span className="font-normal">{a.title}</span>
            </p>
            <p className="mt-0.5 line-clamp-3 font-serif text-[12.5px] leading-snug text-ink-soft">{a.excerpt}</p>
          </li>
        ))}
      </ol>
    </aside>
  );
}
