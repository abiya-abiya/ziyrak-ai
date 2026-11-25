import type {
  Clause,
  Collection,
  CompanyGraph,
  Decision,
  DiffResult,
  DocumentRow,
  Finding,
  Law,
  LegalSource,
  Meta,
  Profile,
  Stats,
  Version,
} from "./types";

export const urls = {
  meta: () => "/api/meta",
  profiles: () => "/api/profiles",
  documents: () => "/api/documents",
  document: (id: number) => `/api/documents/${id}`,
  versions: (docId: number) => `/api/documents/${docId}/versions`,
  refresh: (docId: number) => `/api/documents/${docId}/refresh`,
  diff: (docId: number, fromId: number, toId: number) =>
    `/api/documents/${docId}/diff?from_id=${fromId}&to_id=${toId}`,
  version: (id: number) => `/api/versions/${id}`,
  clauses: (id: number) => `/api/versions/${id}/clauses`,
  analyze: (id: number) => `/api/versions/${id}/analyze`,
  findings: (id: number) => `/api/versions/${id}/findings`,
  directive: (id: number) => `/api/versions/${id}/directive.docx`,
  review: (findingId: number) => `/api/findings/${findingId}/review`,
  law: (id: string) => `/api/laws/${encodeURIComponent(id)}`,
  stats: () => "/api/stats",
  sources: () => "/api/sources",
  source: (id: number) => `/api/sources/${id}`,
  collections: () => "/api/collections",
  collection: (id: number) => `/api/collections/${id}`,
};

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let message = `Server xatosi (${res.status})`;
    try {
      const body = await res.json();
      if (typeof body?.detail === "string") message = body.detail;
      else if (body && typeof body === "object") {
        const first = Object.entries(body)[0];
        if (first) message = `${first[0]}: ${Array.isArray(first[1]) ? first[1][0] : first[1]}`;
      }
    } catch {
      /* the body is not JSON */
    }
    throw new ApiError(message, res.status);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const postJson = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  meta: () => request<Meta>(urls.meta()),
  profiles: () => request<Profile[]>(urls.profiles()),
  documents: () => request<DocumentRow[]>(urls.documents()),
  document: (id: number) => request<DocumentRow>(urls.document(id)),
  deleteDocument: (id: number) => request<void>(urls.document(id), { method: "DELETE" }),
  createDocument: (form: FormData) =>
    request<{ doc_id: number; version_id: number; created: boolean }>(urls.documents(), {
      method: "POST",
      body: form,
    }),
  versions: (docId: number) => request<Version[]>(urls.versions(docId)),
  addVersion: (docId: number, text: string, effective_date: string | null) =>
    request<{ version_id: number; created: boolean }>(urls.versions(docId), postJson({ text, effective_date })),
  refresh: (docId: number) =>
    request<{ version_id: number; created: boolean }>(urls.refresh(docId), { method: "POST" }),
  diff: (docId: number, fromId: number, toId: number) => request<DiffResult>(urls.diff(docId, fromId, toId)),
  version: (id: number) => request<Version>(urls.version(id)),
  clauses: (id: number) => request<Clause[]>(urls.clauses(id)),
  analyze: (id: number) => request<{ status: string; started?: boolean }>(urls.analyze(id), { method: "POST" }),
  findings: (id: number) => request<Finding[]>(urls.findings(id)),
  review: (findingId: number, decision: Decision, note = "") =>
    request<Finding>(urls.review(findingId), postJson({ decision, note })),
  law: (id: string) => request<Law>(urls.law(id)),
  stats: () => request<Stats>(urls.stats()),
  sources: () => request<LegalSource[]>(urls.sources()),
  source: (id: number) => request<LegalSource>(urls.source(id)),
  createSource: (form: FormData) => request<LegalSource>(urls.sources(), { method: "POST", body: form }),
  deleteSource: (id: number) => request<void>(urls.source(id), { method: "DELETE" }),
  collections: () => request<Collection[]>(urls.collections()),
  collection: (id: number) => request<Collection>(urls.collection(id)),
  createCollection: (body: { name: string; description?: string; color?: string; source_ids: number[] }) =>
    request<Collection>(urls.collections(), postJson(body)),
  updateCollection: (id: number, body: { name?: string; description?: string; color?: string; source_ids?: number[] }) =>
    request<Collection>(urls.collection(id), { ...postJson(body), method: "PATCH" }),
  deleteCollection: (id: number) => request<void>(urls.collection(id), { method: "DELETE" }),
  setLawRefs: (findingId: number, law_refs: string[]) =>
    request<Finding>(`/api/findings/${findingId}/laws`, postJson({ law_refs })),
  company: (name: string) => request<CompanyGraph>(`/api/companies/${encodeURIComponent(name)}`),
};
