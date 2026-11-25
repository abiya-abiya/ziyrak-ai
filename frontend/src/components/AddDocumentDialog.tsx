import * as Dialog from "@radix-ui/react-dialog";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import clsx from "clsx";
import { FileUp, Link2, X } from "lucide-react";
import { useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { api } from "../lib/api";
import { useSelection } from "../lib/selection";
import { CollectionDialog } from "./LibraryDialogs";
import { Button, ErrorNote, Field, Input, Select } from "./ui";

const ACCEPT = ".pdf,.docx,.html,.htm,.txt,.md";

export function AddDocumentDialog({ trigger }: { trigger: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [source, setSource] = useState<"url" | "file">("url");
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [profile, setProfile] = useState("consumer_offer");
  const formRef = useRef<HTMLFormElement>(null);
  const profiles = useQuery({ queryKey: ["profiles"], queryFn: api.profiles, staleTime: Infinity });
  const collections = useQuery({ queryKey: ["collections"], queryFn: api.collections, enabled: open });
  const [collectionId, setCollectionId] = useState<number | null>(null);
  const [newCollection, setNewCollection] = useState(false);
  const chosen = collectionId ?? collections.data?.[0]?.id ?? null;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { select } = useSelection();

  const create = useMutation({
    mutationFn: (form: FormData) => api.createDocument(form),
    onSuccess: (res) => {
      qc.invalidateQueries({ queryKey: ["documents"] });
      toast.success(res.created ? "Hujjat qöşildi" : "Bu matn avval saqlangan, yangi versiya yaratilmadi");
      select(res.doc_id, res.version_id);
      setOpen(false);
      setFile(null);
      navigate(`/tahlil/${res.version_id}`);
    },
  });

  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("profile", profile);
    if (chosen) fd.set("collection", String(chosen));
    if (source === "url") fd.delete("file");
    else {
      fd.delete("url");
      if (file) fd.set("file", file);
    }
    if (!fd.get("effective_date")) fd.delete("effective_date");
    fd.set("synthetic", fd.get("synthetic") ? "true" : "false");
    create.mutate(fd);
  }

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        if (!v) create.reset();
      }}
    >
      <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-ink/35 backdrop-blur-[2px] data-[state=open]:animate-[fade_150ms_ease-out]" />
        <Dialog.Content className="fixed inset-x-0 top-[6vh] z-50 mx-auto max-h-[88vh] w-[min(620px,calc(100vw-32px))] overflow-y-auto rounded-[var(--radius-panel)] bg-sheet shadow-[var(--shadow-overlay)] data-[state=open]:animate-[pop_180ms_ease-out]">
          <form ref={formRef} onSubmit={submit} className="flex flex-col gap-5 p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <Dialog.Title className="text-[20px] font-semibold">Hujjat qöşiş</Dialog.Title>
                <Dialog.Description className="mt-1 text-[14px] text-ink-soft">
                  Oferta yoki şartnoma saytdan yuklab olinadi, yoki faylni özingiz tanlaysiz.
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="rounded-md p-1.5 text-ink-faint hover:bg-ink/5 hover:text-ink" aria-label="Yopiş">
                  <X className="size-5" />
                </button>
              </Dialog.Close>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kompaniya" htmlFor="company">
                <Input id="company" name="company" required placeholder="Masalan, Uzum Market" autoComplete="off" />
              </Field>
              <Field label="Hujjat nomi" htmlFor="title">
                <Input id="title" name="title" required placeholder="Ommaviy oferta" autoComplete="off" />
              </Field>
            </div>

            <fieldset className="flex flex-col gap-2">
              <legend className="pb-1.5 text-[13.5px] font-medium">Hujjat turi</legend>
              <div className="grid gap-2 sm:grid-cols-3">
                {(profiles.data ?? []).map((p) => (
                  <label
                    key={p.name}
                    className={clsx(
                      "flex cursor-pointer flex-col gap-0.5 rounded-[var(--radius-ctl)] border px-3 py-2.5 transition-colors",
                      profile === p.name ? "border-cobalt bg-cobalt-50" : "border-rule-strong hover:border-ink-faint",
                    )}
                  >
                    <input
                      type="radio"
                      name="profile_choice"
                      value={p.name}
                      checked={profile === p.name}
                      onChange={() => setProfile(p.name)}
                      className="sr-only"
                    />
                    <span className="text-[14px] font-medium">{p.title}</span>
                    <span className="text-[12.5px] text-ink-faint">{p.categories.length} toifa tekşiriladi</span>
                  </label>
                ))}
              </div>
            </fieldset>

            <Field label="Kolleksiya" htmlFor="collection" hint="Hujjat faqat şu kolleksiyadagi qonunlar bilan tekşiriladi.">
              <div className="flex gap-2">
                <Select
                  id="collection"
                  value={chosen ?? ""}
                  onChange={(e) => setCollectionId(Number(e.target.value))}
                  className="flex-1"
                >
                  {(collections.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}: {c.n_sources} manba, {c.n_articles} modda
                    </option>
                  ))}
                </Select>
                <Button type="button" variant="outline" onClick={() => setNewCollection(true)}>
                  Yangi kolleksiya
                </Button>
              </div>
            </Field>

            <div className="flex flex-col gap-2">
              <div role="tablist" aria-label="Manba" className="inline-flex w-fit rounded-[var(--radius-ctl)] bg-porcelain p-1">
                {(
                  [
                    ["url", "Havola", Link2],
                    ["file", "Fayl", FileUp],
                  ] as const
                ).map(([key, label, Icon]) => (
                  <button
                    key={key}
                    type="button"
                    role="tab"
                    aria-selected={source === key}
                    onClick={() => setSource(key)}
                    className={clsx(
                      "inline-flex h-8 items-center gap-1.5 rounded-[5px] px-3 text-[13.5px] font-medium transition-colors",
                      source === key ? "bg-sheet text-ink shadow-sm" : "text-ink-soft hover:text-ink",
                    )}
                  >
                    <Icon className="size-4" aria-hidden />
                    {label}
                  </button>
                ))}
              </div>
              {source === "url" ? (
                <Field label="Sahifa havolasi" htmlFor="url" hint="Oferta joylaşgan sahifa yoki PDF manzili.">
                  <Input id="url" name="url" type="url" required placeholder="https://…" />
                </Field>
              ) : (
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDrag(true);
                  }}
                  onDragLeave={() => setDrag(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDrag(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) setFile(f);
                  }}
                  className={clsx(
                    "flex cursor-pointer flex-col items-center gap-1.5 rounded-[var(--radius-panel)] border-2 border-dashed px-6 py-8 text-center transition-colors",
                    drag ? "border-cobalt bg-cobalt-50" : "border-rule-strong hover:border-ink-faint",
                  )}
                >
                  <FileUp className="size-6 text-cobalt" aria-hidden />
                  <span className="text-[14.5px] font-medium">{file ? file.name : "Faylni şu yerga tortib keling yoki tanlang"}</span>
                  <span className="text-[12.5px] text-ink-faint">PDF, DOCX, HTML yoki TXT</span>
                  <input
                    type="file"
                    accept={ACCEPT}
                    className="sr-only"
                    onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                    required={!file}
                  />
                </label>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Kuçga kiriş sanasi" htmlFor="effective_date" hint="Agar hujjatda körsatilgan bölsa. 15 kunlik qoida uçun kerak.">
                <Input id="effective_date" name="effective_date" type="date" />
              </Field>
              <label className="flex items-start gap-2.5 pt-7 text-[14px]">
                <input type="checkbox" name="synthetic" className="mt-1 size-4 accent-cobalt" />
                <span>
                  Sintetik namuna
                  <span className="block text-[12.5px] text-ink-faint">Yopiq hujjat örniga tuzilgan misol, real kompaniyaga tegişli emas.</span>
                </span>
              </label>
            </div>

            <ErrorNote error={create.error} />

            <div className="flex justify-end gap-2 border-t border-rule pt-5">
              <Dialog.Close asChild>
                <Button type="button" variant="ghost">
                  Bekor qiliş
                </Button>
              </Dialog.Close>
              <Button type="submit" variant="primary" loading={create.isPending}>
                {create.isPending && source === "url" ? "Sahifa yuklanmoqda" : "Qöşiş va oçiş"}
              </Button>
            </div>
          </form>
        </Dialog.Content>
      </Dialog.Portal>
      <CollectionDialog open={newCollection} onOpenChange={setNewCollection} onSaved={(c) => setCollectionId(c.id)} />
    </Dialog.Root>
  );
}
