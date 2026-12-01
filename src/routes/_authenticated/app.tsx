import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toPng } from "html-to-image";
import {
  Sparkles,
  Wand2,
  Image as ImageIcon,
  Upload,
  Download,
  Plus,
  Trash2,
  Copy,
  AlignLeft,
  AlignCenter,
  AlignRight,
  ArrowUp,
  ArrowDown,
  Loader2,
  Type,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  CalendarDays,
  Palette,
  MessageSquareText,
  Check,
  Hash,
  Frame,
} from "lucide-react";
import { SlideCanvas } from "@/components/SlideCanvas";
import { AccountButton } from "@/components/AccountButton";
import { useAccess } from "@/hooks/use-access";

import { EditorialCalendar } from "@/components/EditorialCalendar";
import { StrategyModal, type StrategyAnswers } from "@/components/StrategyModal";
import {
  FONTS,
  OVERLAYS,
  PRESET_COLORS,
  blankSlide,
  type Slide,
} from "@/lib/slide-types";
import { editImage, generateCarousel, generateCaption, generatePostImage, getImageStatus, IMAGE_NOT_CONFIGURED_MESSAGE } from "@/lib/ai.functions";
import { consumeQuota, getQuotaBalance, type QuotaBalance } from "@/lib/quota.functions";

type EditorTab = "text" | "style" | "image" | "copy";
const STRATEGY_KEY = "postly:strategy-seen";

export const Route = createFileRoute("/_authenticated/app")({
  head: () => ({
    meta: [
      { title: "Editor — Postly" },
      { name: "description", content: "Crie e edite posts, carrosséis e um calendário editorial de 30 dias no Postly." },
      { property: "og:title", content: "Editor — Postly" },
      { property: "og:description", content: "Posts, carrosséis, stories diários e estratégias de conteúdo com IA." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: GuardedEditor,
});

function GuardedEditor() {
  const { allowed, loading } = useAccess();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!allowed) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-6">
        <div className="max-w-md w-full bg-card border border-border rounded-2xl p-8 text-center shadow-soft">
          <h1 className="text-xl font-bold">Acesso pendente de aprovação</h1>
          <p className="text-sm text-muted-foreground mt-2">
            Seu e-mail ainda não foi liberado pelo administrador. Assim que for aprovado, o
            editor abre automaticamente.
          </p>
          <div className="mt-5 flex items-center justify-center">
            <AccountButton />
          </div>
        </div>
      </div>
    );
  }

  return <Editor />;
}

const CANVAS_PX = 1080;

function Editor() {
  const [prompt, setPrompt] = useState("");
  const [slideCount, setSlideCount] = useState(3);
  const [generating, setGenerating] = useState(false);
  const [genImageId, setGenImageId] = useState<string | null>(null);
  const [editImagePrompt, setEditImagePrompt] = useState("");
  const [tab, setTab] = useState<"creator" | "calendar">("creator");
  const [slides, setSlides] = useState<Slide[]>([blankSlide("Bem-vindo ao Postly ✨")]);
  const [activeId, setActiveId] = useState(slides[0].id);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [editorTab, setEditorTab] = useState<EditorTab>("text");
  const [caption, setCaption] = useState("");
  const [captionKeywords, setCaptionKeywords] = useState<string[]>([]);
  const [captionHashtags, setCaptionHashtags] = useState<string[]>([]);
  const [captionLoading, setCaptionLoading] = useState(false);
  const [copied, setCopied] = useState(false);
  const [strategyOpen, setStrategyOpen] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!localStorage.getItem(STRATEGY_KEY)) setStrategyOpen(true);
  }, []);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const canvasRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const callGenerate = useServerFn(generateCarousel);
  const callGenImage = useServerFn(generatePostImage);
  const callEditImage = useServerFn(editImage);
  const callGenCaption = useServerFn(generateCaption);
  const callConsumeQuota = useServerFn(consumeQuota);
  const callGetQuota = useServerFn(getQuotaBalance);
  const [quota, setQuota] = useState<QuotaBalance | null>(null);
  const callImageStatus = useServerFn(getImageStatus);
  const [imageConfigured, setImageConfigured] = useState<boolean | null>(null);
  const [imageNotice, setImageNotice] = useState<string | null>(null);

  useEffect(() => {
    void callImageStatus()
      .then((r) => setImageConfigured(r.configured))
      .catch(() => setImageConfigured(null));
  }, [callImageStatus]);

  useEffect(() => {
    void callGetQuota()
      .then(setQuota)
      .catch(() => {});
  }, [callGetQuota]);

  const makeCaption = useCallback(
    async (slidesForCaption: Slide[]) => {
      setCaptionLoading(true);
      setError(null);
      try {
        const texts = slidesForCaption
          .map((s) => [s.title, s.text].filter(Boolean).join(" — "))
          .filter(Boolean);
        const { caption, keywords, hashtags } = await callGenCaption({
          data: { prompt, slides: texts },
        });
        setCaption(caption);
        setCaptionKeywords(keywords);
        setCaptionHashtags(hashtags);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Erro ao gerar legenda");
      } finally {
        setCaptionLoading(false);
      }
    },
    [callGenCaption, prompt],
  );

  const copyCaption = useCallback(() => {
    const full = [caption.trim(), captionHashtags.join(" ")].filter(Boolean).join("\n\n");
    navigator.clipboard?.writeText(full);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }, [caption, captionHashtags]);

  const active = useMemo(
    () => slides.find((s) => s.id === activeId) ?? slides[0],
    [slides, activeId],
  );

  const update = (patch: Partial<Slide>) =>
    setSlides((prev) => prev.map((s) => (s.id === active.id ? { ...s, ...patch } : s)));

  const onGenerate = async (overridePrompt?: string) => {
    const usePrompt = (overridePrompt ?? prompt).trim();
    if (!usePrompt) return;
    setGenerating(true);
    setError(null);
    try {
      const q = await callConsumeQuota({ data: { quotaType: "content" } });
      setQuota(q);
      if (!q.allowed) {
        setError(q.reason ?? "Limite de criações atingido neste ciclo de 30 dias.");
        return;
      }
      const { slides: aiSlides } = await callGenerate({
        data: { prompt: usePrompt, slideCount },
      });
      // Build placeholders quickly so user sees structure
      const newSlides: Slide[] = aiSlides.map((s) => ({
        ...blankSlide(s.text, s.title),
        imagePrompt: s.imagePrompt,
      }));
      setSlides(newSlides);
      setActiveId(newSlides[0].id);

      // Gera as imagens de todos os slides em paralelo, aplicando cada uma assim que fica pronta
      if (imageConfigured === false) {
        setImageNotice(IMAGE_NOT_CONFIGURED_MESSAGE);
      } else await Promise.allSettled(
        newSlides.map(async (s) => {
          try {
            const r = await callGenImage({ data: { prompt: s.imagePrompt } });
            if (r.notConfigured || !r.imageUrl) {
              setImageConfigured(false);
              setImageNotice(r.message ?? IMAGE_NOT_CONFIGURED_MESSAGE);
              return;
            }
            const imageUrl = r.imageUrl;
            setSlides((prev) => prev.map((sl) => (sl.id === s.id ? { ...sl, imageUrl } : sl)));
          } catch {
            /* mantém o slide sem imagem */
          }
        }),
      );

      // Generate SEO caption with hashtags
      void makeCaption(newSlides);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao gerar conteúdo");
    } finally {
      setGenerating(false);
    }
  };

  const onStrategyFinish = (_answers: StrategyAnswers, brief: string) => {
    setPrompt(brief);
    setStrategyOpen(false);
    if (typeof window !== "undefined") localStorage.setItem(STRATEGY_KEY, "1");
    void onGenerate(brief);
  };

  const regenImage = async () => {
    if (!active) return;
    if (imageConfigured === false) {
      setImageNotice(IMAGE_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setGenImageId(active.id);
    setError(null);
    try {
      const q = await callConsumeQuota({ data: { quotaType: "content" } });
      setQuota(q);
      if (!q.allowed) {
        setError(q.reason ?? "Limite de criações atingido neste ciclo de 30 dias.");
        return;
      }
      const promptToUse = editImagePrompt.trim() || active.imagePrompt || active.text;
      const r = await callGenImage({ data: { prompt: promptToUse } });
      if (r.notConfigured || !r.imageUrl) {
        setImageConfigured(false);
        setImageNotice(r.message ?? IMAGE_NOT_CONFIGURED_MESSAGE);
        return;
      }
      const imageUrl = r.imageUrl;
      setSlides((prev) =>
        prev.map((s) => (s.id === active.id ? { ...s, imageUrl, imagePrompt: promptToUse } : s)),
      );
      setEditImagePrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao gerar imagem");
    } finally {
      setGenImageId(null);
    }
  };

  const remixImage = async () => {
    if (!active?.imageUrl || !editImagePrompt.trim()) return;
    if (imageConfigured === false) {
      setImageNotice(IMAGE_NOT_CONFIGURED_MESSAGE);
      return;
    }
    setGenImageId(active.id);
    setError(null);
    try {
      const q = await callConsumeQuota({ data: { quotaType: "content" } });
      setQuota(q);
      if (!q.allowed) {
        setError(q.reason ?? "Limite de criações atingido neste ciclo de 30 dias.");
        return;
      }
      const r = await callEditImage({
        data: { prompt: editImagePrompt, imageUrl: active.imageUrl },
      });
      if (r.notConfigured || !r.imageUrl) {
        setImageConfigured(false);
        setImageNotice(r.message ?? IMAGE_NOT_CONFIGURED_MESSAGE);
        return;
      }
      const imageUrl = r.imageUrl;
      setSlides((prev) => prev.map((s) => (s.id === active.id ? { ...s, imageUrl } : s)));
      setEditImagePrompt("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao editar imagem");
    } finally {
      setGenImageId(null);
    }
  };

  const onUpload = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        update({ imageUrl: reader.result });
      }
    };
    reader.readAsDataURL(file);
  };

  const addSlide = () => {
    const s = blankSlide("Novo slide");
    setSlides((prev) => [...prev, s]);
    setActiveId(s.id);
  };

  const duplicateSlide = () => {
    if (!active) return;
    const copy = { ...active, id: Math.random().toString(36).slice(2, 10) };
    setSlides((prev) => {
      const idx = prev.findIndex((s) => s.id === active.id);
      const next = [...prev];
      next.splice(idx + 1, 0, copy);
      return next;
    });
    setActiveId(copy.id);
  };

  const removeSlide = () => {
    if (slides.length <= 1) return;
    setSlides((prev) => {
      const next = prev.filter((s) => s.id !== active.id);
      setActiveId(next[0].id);
      return next;
    });
  };

  const exportAll = useCallback(async () => {
    setExporting(true);
    try {
      for (let i = 0; i < slides.length; i++) {
        const el = canvasRefs.current[slides[i].id];
        if (!el) continue;
        const dataUrl = await toPng(el, { cacheBust: true, pixelRatio: 1 });
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `post-${i + 1}.png`;
        a.click();
        await new Promise((r) => setTimeout(r, 200));
      }
    } finally {
      setExporting(false);
    }
  }, [slides]);

  const activeIndex = slides.findIndex((s) => s.id === active.id);

  return (
    <div className="min-h-screen flex flex-col">
      <StrategyModal
        open={strategyOpen}
        onClose={() => setStrategyOpen(false)}
        onFinish={onStrategyFinish}
      />

      {/* Hidden full-size canvases for export */}
      <div style={{ position: "fixed", left: -99999, top: 0 }} aria-hidden>
        {slides.map((s) => (
          <SlideCanvas
            key={s.id}
            slide={s}
            size={CANVAS_PX}
            ref={(el) => {
              canvasRefs.current[s.id] = el;
            }}
          />
        ))}
      </div>

      {/* Header */}
      <header className="flex items-center justify-between gap-4 px-6 py-4 bg-card border-b border-border">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-ig-gradient flex items-center justify-center shadow-soft">
            <Sparkles className="w-5 h-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold leading-tight">
              <span className="text-ig-gradient">Postly</span>
            </h1>
            <p className="text-xs text-muted-foreground -mt-0.5">
              Posts, carrosséis e estratégia com IA
            </p>
          </div>
        </div>

        <nav className="hidden sm:flex items-center gap-1 bg-secondary/60 rounded-xl p-1">
          <button
            onClick={() => setTab("creator")}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition ${
              tab === "creator"
                ? "bg-card shadow-soft text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5" /> Criativo
          </button>
          <button
            onClick={() => setTab("calendar")}
            className={`inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg transition ${
              tab === "calendar"
                ? "bg-card shadow-soft text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <CalendarDays className="w-3.5 h-3.5" /> Calendário editorial
          </button>
        </nav>

        <div className="flex items-center gap-2">
          <AccountButton />
          {tab === "creator" && (
            <>
              <button
                onClick={() => setStrategyOpen(true)}
                className="hidden sm:inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-secondary text-secondary-foreground text-sm font-semibold hover:bg-secondary/70"
              >
                <Sparkles className="w-4 h-4" /> Estratégia
              </button>
              <button
                onClick={exportAll}
                disabled={exporting}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-ig-gradient text-white text-sm font-semibold shadow-soft hover:opacity-95 disabled:opacity-60"
              >
                {exporting ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Download className="w-4 h-4" />
                )}
                Exportar {slides.length > 1 ? `${slides.length} slides` : "PNG"}
              </button>
            </>
          )}
        </div>

      </header>

      {/* Mobile tab switcher */}
      <nav className="sm:hidden flex items-center gap-1 bg-secondary/60 rounded-xl p-1 mx-4 mt-3">
        <button
          onClick={() => setTab("creator")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ${
            tab === "creator" ? "bg-card shadow-soft" : "text-muted-foreground"
          }`}
        >
          <LayoutGrid className="w-3.5 h-3.5" /> Criativo
        </button>
        <button
          onClick={() => setTab("calendar")}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 py-1.5 rounded-lg ${
            tab === "calendar" ? "bg-card shadow-soft" : "text-muted-foreground"
          }`}
        >
          <CalendarDays className="w-3.5 h-3.5" /> Calendário
        </button>
      </nav>

      {tab === "calendar" ? (
        <EditorialCalendar />
      ) : (


      <div className="flex-1 grid grid-cols-1 lg:grid-cols-[320px_1fr_340px] gap-4 p-4">
        {/* LEFT — generation */}
        <aside className="bg-card rounded-2xl shadow-card p-5 flex flex-col gap-4 h-fit lg:sticky lg:top-4">
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Sobre o que é o post?
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ex: 5 dicas para crescer no Instagram em 2026"
              rows={5}
              className="mt-2 w-full resize-none rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-ring/50"
            />
          </div>
          <div>
            <label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Quantos slides? <span className="text-foreground">{slideCount}</span>
            </label>
            <input
              type="range"
              min={1}
              max={10}
              value={slideCount}
              onChange={(e) => setSlideCount(Number(e.target.value))}
              className="mt-2 w-full accent-[color:var(--primary)]"
            />
          </div>
          <button
            onClick={() => onGenerate()}
            disabled={generating || !prompt.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-ig-gradient text-white px-4 py-3 font-semibold shadow-soft hover:opacity-95 disabled:opacity-60"
          >
            {generating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" /> Gerando...
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" /> Gerar com IA
              </>
            )}
          </button>
          {error && (
            <div className="text-xs text-destructive bg-destructive/10 border border-destructive/20 rounded-lg px-3 py-2">
              {error}
            </div>
          )}
          {imageNotice && (
            <div className="text-xs text-muted-foreground bg-secondary/60 border border-border rounded-lg px-3 py-2">
              {imageNotice}
            </div>
          )}
          {quota && (
            <p className="text-[11px] text-muted-foreground text-center">
              Saldo do ciclo (30 dias): {Math.max(0, quota.content_limit - quota.content_used)} de{" "}
              {quota.content_limit} conteúdos · {Math.max(0, quota.calendar_limit - quota.calendar_used)} de{" "}
              {quota.calendar_limit} calendários
            </p>
          )}

          <div className="border-t border-border pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
              Slides
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={addSlide}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-medium px-2 py-2 hover:bg-secondary/70"
              >
                <Plus className="w-3.5 h-3.5" /> Novo
              </button>
              <button
                onClick={duplicateSlide}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-medium px-2 py-2 hover:bg-secondary/70"
              >
                <Copy className="w-3.5 h-3.5" /> Duplicar
              </button>
              <button
                onClick={removeSlide}
                disabled={slides.length <= 1}
                className="inline-flex items-center justify-center rounded-lg bg-secondary text-destructive text-xs px-2 py-2 hover:bg-destructive/10 disabled:opacity-40"
                aria-label="Remover slide"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </aside>

        {/* CENTER — preview */}
        <main className="flex flex-col items-center justify-start gap-4">
          <PreviewFrame slide={active} loading={genImageId === active.id} onUpdate={update} />


          {/* Carousel strip */}
          <div className="w-full max-w-[540px] flex items-center gap-2">
            <button
              onClick={() => activeIndex > 0 && setActiveId(slides[activeIndex - 1].id)}
              disabled={activeIndex <= 0}
              className="p-2 rounded-lg bg-card shadow-card disabled:opacity-40"
              aria-label="Anterior"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex-1 flex gap-2 overflow-x-auto py-1">
              {slides.map((s, i) => (
                <button
                  key={s.id}
                  onClick={() => setActiveId(s.id)}
                  className={`relative shrink-0 w-16 h-16 rounded-lg overflow-hidden border-2 transition ${
                    s.id === active.id
                      ? "border-[color:var(--primary)] shadow-soft"
                      : "border-transparent"
                  }`}
                  style={{ background: s.imageUrl ? "#000" : s.bgColor }}
                >
                  {s.imageUrl && (
                    <img src={s.imageUrl} alt="" className="w-full h-full object-cover opacity-80" />
                  )}
                  <span className="absolute top-0.5 left-1 text-[10px] font-bold text-white drop-shadow">
                    {i + 1}
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={() =>
                activeIndex < slides.length - 1 && setActiveId(slides[activeIndex + 1].id)
              }
              disabled={activeIndex >= slides.length - 1}
              className="p-2 rounded-lg bg-card shadow-card disabled:opacity-40"
              aria-label="Próximo"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </main>

        {/* RIGHT — edit panel */}
        <aside className="bg-card rounded-2xl shadow-card p-5 flex flex-col gap-5 h-fit lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto">
          <div className="grid grid-cols-4 gap-1 bg-secondary/60 rounded-xl p-1">
            {(
              [
                { v: "text", label: "Texto", icon: <Type className="w-3.5 h-3.5" /> },
                { v: "style", label: "Estilo", icon: <Palette className="w-3.5 h-3.5" /> },
                { v: "image", label: "Imagem", icon: <ImageIcon className="w-3.5 h-3.5" /> },
                { v: "copy", label: "Legenda", icon: <MessageSquareText className="w-3.5 h-3.5" /> },
              ] as const
            ).map((t) => (
              <button
                key={t.v}
                onClick={() => setEditorTab(t.v)}
                className={`inline-flex flex-col items-center justify-center gap-1 py-2 rounded-lg text-[11px] font-semibold transition ${
                  editorTab === t.v
                    ? "bg-card shadow-soft text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {t.icon} {t.label}
              </button>
            ))}
          </div>

          {editorTab === "text" && (
          <div className="flex flex-col gap-5">
          <Section title="Título" icon={<Type className="w-3.5 h-3.5" />}>
            <label className="flex items-center gap-2 mb-2 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={active.showTitle}
                onChange={(e) => update({ showTitle: e.target.checked })}
                className="accent-[color:var(--primary)]"
              />
              <span className="text-xs text-muted-foreground">
                Incluir título no slide
              </span>
            </label>
            {active.showTitle && (
              <>
                <textarea
                  value={active.title}
                  onChange={(e) => update({ title: e.target.value })}
                  rows={2}
                  placeholder="Digite o título do slide..."
                  className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm font-bold outline-none focus:ring-2 focus:ring-ring/50"
                />
                <div className="flex items-center gap-2 mt-2">
                  <label className="text-xs text-muted-foreground">Tamanho</label>
                  <input
                    type="range"
                    min={32}
                    max={160}
                    value={active.titleSize}
                    onChange={(e) => update({ titleSize: Number(e.target.value) })}
                    className="flex-1 accent-[color:var(--primary)]"
                  />
                  <span className="text-xs tabular-nums w-8 text-right">{active.titleSize}</span>
                </div>
              </>
            )}
          </Section>

          <Section title="Texto">
            <textarea
              value={active.text}
              onChange={(e) => update({ text: e.target.value })}
              rows={3}
              placeholder="Digite o texto principal..."
              className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/50"
            />
            <div className="flex items-center gap-2 mt-2">
              <label className="text-xs text-muted-foreground">Tamanho</label>
              <input
                type="range"
                min={20}
                max={120}
                value={active.fontSize}
                onChange={(e) => update({ fontSize: Number(e.target.value) })}
                className="flex-1 accent-[color:var(--primary)]"
              />
              <span className="text-xs tabular-nums w-8 text-right">{active.fontSize}</span>
            </div>
          </Section>

          <Section title="@ do perfil">
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">
                @
              </span>
              <input
                type="text"
                value={active.handle.replace(/^@/, "")}
                onChange={(e) => update({ handle: e.target.value })}
                placeholder="seuperfil"
                className="w-full rounded-xl border border-input bg-background pl-7 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/50"
              />
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">
              Aparece no canto inferior esquerdo do slide.
            </p>
          </Section>


          <Section title="Fonte">
            <div className="grid grid-cols-2 gap-1.5">
              {FONTS.map((f) => {
                const isActive = active.fontFamily === f.value;
                return (
                  <button
                    key={f.label}
                    onClick={() => update({ fontFamily: f.value })}
                    className={`py-2 px-2 rounded-lg border flex items-center justify-center truncate ${
                      isActive
                        ? "border-[color:var(--primary)] bg-primary/5"
                        : "border-border hover:bg-secondary"
                    }`}
                    style={{ fontFamily: f.value }}
                  >
                    <span className="text-[14px] leading-none truncate">{f.label}</span>
                  </button>
                );
              })}
            </div>
          </Section>


          <Section title="Alinhamento">
            <div className="flex gap-1.5">
              {(
                [
                  { v: "left", icon: <AlignLeft className="w-4 h-4" /> },
                  { v: "center", icon: <AlignCenter className="w-4 h-4" /> },
                  { v: "right", icon: <AlignRight className="w-4 h-4" /> },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  onClick={() => update({ align: o.v })}
                  className={`flex-1 py-2 rounded-lg border flex items-center justify-center ${
                    active.align === o.v
                      ? "border-[color:var(--primary)] bg-primary/5"
                      : "border-border hover:bg-secondary"
                  }`}
                >
                  {o.icon}
                </button>
              ))}
            </div>
            <div className="flex gap-1.5 mt-1.5">
              {(
                [
                  { v: "top", icon: <ArrowUp className="w-4 h-4" />, label: "Topo" },
                  { v: "middle", icon: null, label: "Meio" },
                  { v: "bottom", icon: <ArrowDown className="w-4 h-4" />, label: "Base" },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  onClick={() => update({ vpos: o.v })}
                  className={`flex-1 py-1.5 rounded-lg border text-xs flex items-center justify-center gap-1 ${
                    active.vpos === o.v
                      ? "border-[color:var(--primary)] bg-primary/5"
                      : "border-border hover:bg-secondary"
                  }`}
                >
                  {o.icon} {o.label}
                </button>
              ))}
            </div>
          </Section>

          </div>
          )}

          {editorTab === "style" && (
          <div className="flex flex-col gap-5">
          <Section title="Estilo do criativo" icon={<Frame className="w-3.5 h-3.5" />}>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { v: "foto", label: "Foto" },
                  { v: "estudio", label: "Estúdio" },
                ] as const
              ).map((o) => (
                <button
                  key={o.v}
                  onClick={() => update({ design: o.v })}
                  className={`py-2 rounded-lg border text-xs font-semibold ${
                    active.design === o.v
                      ? "border-[color:var(--primary)] bg-primary/5"
                      : "border-border hover:bg-secondary"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground mt-1.5">
              Estúdio usa layout editorial (grade sutil, etiqueta e cantos) sem imagem de fundo.
            </p>
          </Section>

          {active.design === "estudio" && (
            <>
              <Section title="Etiqueta">
                <input
                  type="text"
                  value={active.label}
                  onChange={(e) => update({ label: e.target.value })}
                  placeholder="O DIAGNÓSTICO"
                  className="w-full rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/50"
                />
              </Section>

              <Section title="Cor de destaque">
                <ColorRow
                  value={active.accentColor}
                  onChange={(accentColor) => update({ accentColor })}
                />
              </Section>

              <Section title="Grade de fundo">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={active.grid}
                    onChange={(e) => update({ grid: e.target.checked })}
                    className="accent-[color:var(--primary)]"
                  />
                  <span className="text-xs text-muted-foreground">Mostrar grade sutil</span>
                </label>
              </Section>
            </>
          )}

          <Section title="Cor do texto">
            <ColorRow
              value={active.textColor}
              onChange={(textColor) => update({ textColor })}
            />
          </Section>

          <Section title="Cor de fundo">
            <ColorRow value={active.bgColor} onChange={(bgColor) => update({ bgColor })} />
            <p className="text-[11px] text-muted-foreground mt-1.5">
              Usado quando não há imagem.
            </p>
          </Section>

          <Section title="Sobreposição na imagem">
            <div className="grid grid-cols-2 gap-1.5">
              {OVERLAYS.map((o) => (
                <button
                  key={o.value}
                  onClick={() => update({ overlay: o.value })}
                  className={`text-xs px-2 py-1.5 rounded-lg border ${
                    active.overlay === o.value
                      ? "border-[color:var(--primary)] bg-primary/5"
                      : "border-border hover:bg-secondary"
                  }`}
                >
                  {o.label}
                </button>
              ))}
            </div>
          </Section>

          </div>
          )}

          {editorTab === "image" && (
          <div className="flex flex-col gap-5">
          <Section title="Imagem" icon={<ImageIcon className="w-3.5 h-3.5" />}>
            <textarea
              value={editImagePrompt}
              onChange={(e) => setEditImagePrompt(e.target.value)}
              placeholder="Descreva a imagem ou ajuste (ex: deixar com luz dourada)"
              rows={3}
              className="w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/50"
            />
            <div className="grid grid-cols-2 gap-1.5 mt-2">
              <button
                onClick={regenImage}
                disabled={genImageId === active.id}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-ig-gradient text-white text-xs font-semibold px-2 py-2 hover:opacity-95 disabled:opacity-60"
              >
                {genImageId === active.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                Gerar nova
              </button>
              <button
                onClick={remixImage}
                disabled={!active.imageUrl || !editImagePrompt.trim() || genImageId === active.id}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-medium px-2 py-2 hover:bg-secondary/70 disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Editar atual
              </button>
            </div>
            <button
              onClick={() => fileInputRef.current?.click()}
              className="mt-1.5 w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-xs font-medium px-2 py-2 hover:bg-secondary"
            >
              <Upload className="w-3.5 h-3.5" /> Fazer upload de imagem
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = "";
              }}
            />
            {active.imageUrl && (
              <button
                onClick={() => update({ imageUrl: null })}
                className="mt-1.5 w-full text-xs text-destructive hover:underline"
              >
                Remover imagem
              </button>
            )}
          </Section>
          </div>
          )}

          {editorTab === "copy" && (
          <div className="flex flex-col gap-5">
            <Section title="Legenda (SEO)" icon={<MessageSquareText className="w-3.5 h-3.5" />}>
              <p className="text-[11px] text-muted-foreground mb-2">
                Legenda otimizada para SEO com 5 hashtags, gerada pela IA.
              </p>
              <button
                onClick={() => makeCaption(slides)}
                disabled={captionLoading}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-ig-gradient text-white text-xs font-semibold px-2 py-2.5 hover:opacity-95 disabled:opacity-60"
              >
                {captionLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Wand2 className="w-3.5 h-3.5" />
                )}
                {caption ? "Gerar nova legenda" : "Gerar legenda"}
              </button>
              <textarea
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                rows={8}
                placeholder="A legenda gerada aparecerá aqui — edite à vontade."
                className="mt-2 w-full resize-none rounded-xl border border-input bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring/50"
              />
            </Section>

            {captionKeywords.length > 0 && (
              <Section title="Palavras-chave SEO">
                <div className="flex flex-wrap gap-1.5">
                  {captionKeywords.map((k) => (
                    <span
                      key={k}
                      className="text-[11px] px-2 py-1 rounded-full bg-secondary text-secondary-foreground"
                    >
                      {k}
                    </span>
                  ))}
                </div>
              </Section>
            )}

            <Section title="Hashtags" icon={<Hash className="w-3.5 h-3.5" />}>
              {captionHashtags.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {captionHashtags.map((h) => (
                    <span
                      key={h}
                      className="text-[11px] px-2 py-1 rounded-full bg-primary/10 text-foreground font-medium"
                    >
                      {h}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Gere a legenda para criar 5 hashtags.
                </p>
              )}
            </Section>

            {caption && (
              <button
                onClick={copyCaption}
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-secondary text-secondary-foreground text-xs font-semibold px-2 py-2.5 hover:bg-secondary/70"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Copiado!
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" /> Copiar legenda + hashtags
                  </>
                )}
              </button>
            )}
          </div>
          )}
        </aside>
      </div>
      )}
    </div>
  );
}

function Section({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div>
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2 flex items-center gap-1.5">
        {icon} {title}
      </p>
      {children}
    </div>
  );
}

function ColorRow({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {PRESET_COLORS.map((c) => (
        <button
          key={c}
          onClick={() => onChange(c)}
          className={`w-7 h-7 rounded-full border-2 transition ${
            value.toLowerCase() === c.toLowerCase()
              ? "border-[color:var(--primary)] scale-110"
              : "border-border"
          }`}
          style={{ background: c }}
          aria-label={c}
        />
      ))}
      <label className="relative w-7 h-7 rounded-full overflow-hidden border-2 border-border cursor-pointer">
        <input
          type="color"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          className="absolute inset-0 w-full h-full cursor-pointer opacity-0"
        />
        <div
          className="w-full h-full"
          style={{
            background:
              "conic-gradient(from 0deg, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)",
          }}
        />
      </label>
    </div>
  );
}

function PreviewFrame({ slide, loading, onUpdate }: { slide: Slide; loading: boolean; onUpdate: (patch: Partial<Slide>) => void }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const inner = innerRef.current;
    if (!container || !inner) return;
    const update = () => {
      const w = container.clientWidth;
      const scale = w / CANVAS_PX;
      inner.style.transform = `scale(${scale})`;
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(container);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full max-w-[540px] aspect-square rounded-3xl overflow-hidden shadow-soft bg-white"
    >
      <div
        ref={innerRef}
        style={{
          width: CANVAS_PX,
          height: CANVAS_PX,
          transformOrigin: "top left",
          position: "absolute",
          top: 0,
          left: 0,
        }}
      >
        <SlideCanvas slide={slide} size={CANVAS_PX} onMoveText={(element, offset) => onUpdate({ textOffsets: { ...slide.textOffsets, [element]: offset } })} />
      </div>
      {loading && (
        <div className="absolute inset-0 bg-black/40 flex items-center justify-center text-white text-sm font-medium z-10">
          <Loader2 className="w-5 h-5 animate-spin mr-2" /> Gerando imagem...
        </div>
      )}
    </div>
  );
}

