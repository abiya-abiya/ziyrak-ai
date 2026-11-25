# Ziyrak AI

AI review of digital-platform offers and contracts against Uzbek law, built for the Competition Committee hackathon (Track 5, AI for Digital Markets).

Ziyrak AI takes a platform's public offer, seller agreement or privacy policy (a URL or a file), splits it into clauses, finds the matching articles in five Uzbek laws, and flags unfair clauses with a category, the violated article, a severity and a short rationale. It tracks new editions of each document and checks the rule that a dominant platform must publish changes at least 15 days before they take effect. The inspector confirms or rejects every finding, and the confirmed ones become a directive draft (DOCX). The system only proposes; the inspector decides.

## How it works

```
URL or file ──> text ──> clauses ──> triage (Claude Haiku) ──> law retrieval (BM25 + anchors)
                                              │                              │
                                              └──> classify (Claude Sonnet) <┘
                                                         │
                         validation: only retrieved articles, only profile categories, exact quote
                                                         │
                       findings ──> inspector review ──> directive draft (DOCX)
versions ──> diff + 15-day notice check
```

- **Core** (`ziyrak/`, framework-free Python): ingestion, segmentation, 1995→2026 alphabet conversion, version diff, document profiles, law corpus and retrieval, LLM layer with response recording and replay, analysis pipeline, directive generator, benchmark.
- **Backend** (`backend/`, Django + Django REST Framework): storage, REST API, OpenAPI schema for the Fair Tech integration, admin, background analysis.
- **Frontend** (`frontend/`, React + Vite + Tailwind): document list, the annotated document reader with findings and review, version diff with the 15-day check, directive preview, statistics. All visible Uzbek text uses the 2026 alphabet.

## Quick start

Requirements: Python 3.11+, Node 20+.

```bash
python -m venv .venv
.venv/Scripts/activate            # Windows; on macOS/Linux: source .venv/bin/activate
pip install -e ".[dev]"
cp .env.example .env              # add ANTHROPIC_API_KEY to use Claude; leave it empty for the free keyword mode

cd frontend && npm install && npm run build && cd ..
cd backend
python manage.py migrate
python manage.py seed_demo --analyze   # loads the demo documents and analyzes them
python manage.py runserver             # open http://127.0.0.1:8000
```

For UI development run `npm run dev` in `frontend/` (http://127.0.0.1:5173, API calls are proxied to Django).

### LLM modes

| Mode | When | Cost |
|---|---|---|
| Keyword mode | no `ANTHROPIC_API_KEY`, or `ZIYRAK_FAKE_LLM=1` | free; profile keywords, used as the benchmark baseline |
| Claude | key set in `.env` | Haiku triages every clause, Sonnet classifies the suspicious ones; a typical offer costs a few cents |

Models are pinned in `ziyrak/config.py` (`claude-haiku-5-5`, `claude-sonnet-5-5`). Every Claude answer is saved under `data/runs/`, so repeated analysis of the same text costs nothing and a benchmark run can be replayed offline.

## Collections of legal sources

Every document is checked only against the laws of its **collection**.

- **Legal sources** are laws, regulations or internal rules split into articles. The five built-in laws are imported on first use. New sources come from a lex.uz link, a PDF/DOCX/TXT file or pasted text; the text is split by "N-modda" or "Статья N" headings (numbered headings or 1500-character chunks otherwise).
- **Collections** are saved, named sets of sources ("Kolleksiyalar" page). Choose one when adding a document, or create a new one in the same dialog; the next documents can reuse it.
- Clauses that contradict a provided article but fit none of the 12 categories are reported as "Boşqa qoidabuziliş" (`X_other_violation`).

The app shows its data as an investigation board: documents, clauses and law articles are cards, and a red string ties each unfair clause to the article it breaks (Hujjatlar map, Kolleksiyalar, Tahlil "Taxta" view, Özgarişlar edition chain).

### Backgrounds

Every app page opens with a night band that carries its subject as a small 3D object (three.js): sheets of paper for Hujjatlar, a network of laws for Kolleksiyalar, a lens for Tahlil, a timeline of editions for Özgarişlar, the khatam seal for Körsatma, a bar chart for Statistika and towers for a company. The page body sits on a slow mesh of brand colours with fine grain. The landing page keeps its first screen; its later sections get the mesh, a dot field and corner glows, and the closing section shows the network and the seal over a grid floor. three.js loads only when the page is idle (or, on the landing page, when the reader scrolls near it), draws only while on screen, stays still for readers who prefer reduced motion, and falls back to the drawn motif without WebGL.

Every graph (the desk on Tahlil and company pages, the documents map, collections and editions) sits on a night sky in its page's colours: a slow nebula, two layers of stars that drift slower than the graph when it pans and zooms, a faint girih, a soft light under the pointer, grain and a vignette. The graph's own fine dot grid and saffron registration crosses move one to one with the cards.

### Inspector's desk

The Tahlil "Taxta" view and the company page (`/kompaniya/<name>`) are interactive radial boards:

- **Analysis:** the document is the root, the laws of its collection form the first ring (clean laws included), and the clauses that break each law form the second ring. A clause hangs under the first law it cites; further laws are joined by quiet dashed strings, labelled with the article numbers.
- **Company:** company, then its documents, then the laws each document breaks, then the clauses. Busy laws start folded (`+N`).
- **Decide on the board:** select a card and use its toolbar. Confirmed clauses turn green, rejected ones red; undecided ones keep their severity colour.
- **Link any two cards:** press "Ulaş" on a card and click the other card, or drag from the yellow "+" port on its edge. A clause and a law become a citation (pick the article); any other pair is the inspector's own string on the board.
- **Strings:** click a string or its article label to select it; the hit line is wide at any zoom. A card's "Iplar" list shows its strings, each with select and cut. Cutting a citation drops that law's articles from the finding, with undo in the toast.
- **Rings or tree:** "Halqa" lays the board out in rings around the root. "Daraxt" grows a tree from the root to the right, one column per generation (the yellow arrow turns it downward, one row per generation). "Ildiz" on any card makes it the root of either view; a clause always hangs under its first cited law.
- **Arrange:** drag cards, fold or unfold a law, pin sticky notes, filter by decision. "Asl holga" restores the original layout. Layout, notes and the inspector's strings are kept in the browser per board; decisions and citations are saved on the server.
- **Zoom and full size:** inside the page the wheel scrolls the page and Ctrl + wheel (or a pinch) zooms; on the full-size desk the wheel zooms. Wheel zoom glides softly around the pointer, about 20% per notch, and quick notches add up. The zoom bar has −, the scale (click: show all), + and the full-size toggle; keys: `+`, `-`, `0`, `F`, `Esc`. Zoomed out, cards switch to big-type faces.

## API

The REST API is under `/api/`; the interactive OpenAPI page is at `/api/docs/` and the schema at `/api/schema/`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/documents` | add a document from `url` or `file` (exactly one), optional `collection` |
| GET | `/api/documents` | list documents with the latest version |
| POST | `/api/documents/{id}/versions` | add a version from text (`effective_date` optional) |
| POST | `/api/documents/{id}/refresh` | fetch the URL again |
| GET | `/api/documents/{id}/diff?from_id&to_id` | clause-level diff and 15-day notice |
| POST | `/api/versions/{id}/analyze` | start the analysis (`?sync=1` waits) |
| GET | `/api/versions/{id}/findings` | findings with clause text and cited articles |
| POST | `/api/findings/{id}/review` | `{"decision": "confirmed" \| "rejected" \| "pending", "note": ""}` |
| POST | `/api/findings/{id}/laws` | replace the cited articles `{"law_refs": ["competition:18"]}` |
| GET | `/api/companies/{name}` | a company's documents with their latest findings |
| GET | `/api/versions/{id}/directive.docx` | directive draft |
| GET | `/api/stats` | totals per category, company, severity, decision, and the benchmark |
| GET/POST | `/api/sources` | list legal sources / add one from `url`, `file` or `text` |
| GET/DELETE | `/api/sources/{id}` | articles of a source / delete an uploaded source |
| GET/POST | `/api/collections` | list / create `{name, description, source_ids}` |
| GET/PATCH/DELETE | `/api/collections/{id}` | collection with its sources and documents |

## Benchmark

`data/gold/clauses.jsonl` has 200 labelled clauses (97 synthetic with known labels, 103 real clauses labelled as a draft and waiting for the lawyer's review; see `data/gold/README.md`).

```bash
python scripts/bench.py --baseline          # keyword baseline, free
python scripts/bench.py --run               # Claude run, costs money, records answers in data/runs/
python scripts/bench.py --replay data/runs/<run>   # recompute from recorded answers, no API calls
```

Results are written to `docs/benchmark.md` and `docs/benchmark.json` and shown on the Statistics page. Current keyword baseline: precision 0.44, recall 0.54, F1 0.49.

## Data

- **Laws** (`data/laws/`): official Uzbek (Latin) texts from lex.uz, split into articles by `scripts/build_law_corpus.py`: Competition (O‘RQ-850), Consumer rights (221-I), E-commerce (O‘RQ-792), Advertising (O‘RQ-776), Personal data (O‘RQ-547).
- **Documents** (`data/docs/`): public offers and policies, with older editions from the Internet Archive, collected by `scripts/collect_docs.py`. The seller agreement of "Namuna Market" is a synthetic sample: the company does not exist.
- **Watcher**: `python scripts/watch.py` checks the URLs in `data/watchlist.yaml` and stores new editions; schedule it daily.

## Tests

```bash
pytest -q                 # core, API, store, benchmark, watcher, UI alphabet check
cd frontend && npm test   # UI logic
```

Tests never call the paid API.

## Layout

```
ziyrak/      core package          backend/   Django project (config/, core/)
frontend/    React app             scripts/   corpus, collection, benchmark, watcher
data/        laws, documents, gold docs/      benchmark, roadmap, rules
tests/       pytest suite
```

## Privacy and limits

- No personal data is needed for the analysis; demo documents are public or synthetic.
- API keys live only in `.env` (git-ignored).
- Findings are proposals. Each one shows the quoted clause and the cited article text, and nothing reaches a directive without the inspector's decision.
- Demo build: the API has no login and `DEBUG` is on by default. Run it only on a trusted machine or network; Fair Tech single sign-on is in the roadmap.
- With `DJANGO_DEBUG=0`, restart the server after `npm run build`; in debug mode new UI files are picked up automatically.

See `docs/roadmap.md` for the deployment plan.

---

## Qisqaça (özbekça)

Ziyrak AI raqamli platformalarning ofertalari va şartnomalarini Özbekiston qonunlari bilan soliştiradi. Hujjat bandlarga ajratiladi, har bir band uçun mos qonun moddasi topiladi, AI adolatsiz bandlarni toifa, modda, jiddiylik va asos bilan belgilaydi. Tizim hujjatning yangi tahrirlarini kuzatadi va ustun mavqedagi platforma şartlar özgarişini 15 kun oldin eʼlon qilganini tekşiradi. Inspektor har bir topilmani tasdiqlaydi yoki rad etadi, tasdiqlanganlari körsatma loyihasiga (DOCX) kiradi. Tahlil "Taxta"da inspektorning iş stoli bor: ildiz hujjat, undan kolleksiya qonunlari, ulardan şu qonunga zid bandlar; kartalarni surib, iplarni uzib yoki yangi ip tortib, qarorni töğridan töğri taxtada qabul qiliş mumkin. Har bir kompaniyaning hujjatlari ham şunday grafda körinadi. Yakuniy qaror doim inspektorda.

Işga tuşiriş: yuqoridagi "Quick start" bölimidagi buyruqlar. API kaliti bölmasa, tizim bepul kalit söz rejimida işlaydi.

Ziyrak AI team
