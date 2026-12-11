"use client";
// Building blocks of the Settings page, also used by the first-run steps (/welcome).
import { Icon, type IconName } from "@/components/Icon";
import { useEffect, useState } from "react";
import Anthropic from "@anthropic-ai/sdk";
import { Avatar, type AvatarState } from "@/components/Avatar";
import { useApp } from "@/components/AppProvider";
import { loadImage } from "@/lib/analyze";
import {
  client,
  MODEL_IDS,
  MODEL_INFO,
  MODELS,
  type ModelId,
} from "@/lib/claude";
import { LANGS, t as strings, type Lang } from "@/lib/i18n";
import { makeAvatar } from "@/lib/segment";
import { PRESETS, presetOf, presetPath, presetUrl } from "@/lib/presets";
import {
  isVideoPath,
  makeVideoAvatar,
  MAX_SECONDS,
  type VideoAvatar,
} from "@/lib/videoAvatar";
import { drawAvatar } from "@/lib/drawAvatar";
import type { AvatarStyle } from "@/lib/store";

export const card = "rounded-xl border border-edge bg-surface p-5 sm:p-6";
export const label = "text-[15px] font-semibold tracking-[-0.01em] text-ink";
export const field =
  "w-full rounded-lg border border-edge bg-surface px-3 py-2 text-sm outline-none transition-[border-color,box-shadow] placeholder:text-muted focus:border-mint focus:ring-4 focus:ring-mint/15";
export const btn =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-edge bg-surface px-3 text-sm font-medium transition-colors hover:bg-sunken disabled:opacity-50";
export const primary =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg bg-mint px-3.5 text-sm font-semibold text-white transition-colors hover:bg-mint-dark disabled:opacity-50";

// ---------- avatar ----------

type Tab = "draw" | "photo" | "video" | "preset";
type Preview =
  | { kind: "photo"; url: string; png: Blob }
  | { kind: "preset"; id: string }
  | { kind: "video"; main: VideoAvatar; talk: VideoAvatar | null }
  | { kind: "drawn"; svg: string; url: string };

const TABS: [Tab, string, IconName][] = [
  ["draw", "Créer avec Claude", "wand"],
  ["preset", "Avatars prêts", "sparkle"],
  ["photo", "Photo", "camera"],
  ["video", "Vidéo", "video"],
];

/** With onDone (first-run steps), the main button saves and moves on, or just moves on when nothing changed. */
export function AvatarEditor({ onDone }: { onDone?: () => void } = {}) {
  const { profile, avatar, store, saveProfile, refreshAvatar, key } = useApp();
  const [tab, setTab] = useState<Tab>(
    presetOf(profile.avatarPath)
      ? "preset"
      : isVideoPath(profile.avatarPath)
        ? "video"
        : profile.avatarPath?.endsWith(".svg") || !profile.avatarPath
          ? "draw"
          : "photo",
  );
  const [prompt, setPrompt] = useState("");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [source, setSource] = useState<HTMLImageElement | null>(null);
  const [removeBg, setRemoveBg] = useState(true);
  const [clips, setClips] = useState<{ main?: File; talk?: File }>({});
  const [style, setStyle] = useState<AvatarStyle>(profile.avatar);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [demo, setDemo] = useState<AvatarState>("idle");

  function show(next: Preview | null) {
    setPreview((old) => {
      if (
        (old?.kind === "photo" || old?.kind === "drawn") &&
        old.url !== (next as { url?: string } | null)?.url
      )
        URL.revokeObjectURL(old.url);
      return next;
    });
  }

  // ---- drawn by Claude
  async function draw(adjust: boolean) {
    const description = prompt.trim();
    if (!description) return setError("Décris ton avatar en quelques mots.");
    if (!key)
      return setError("Ajoute d’abord ta clé API (Réglages → Clé API).");
    setError("");
    setBusy(
      adjust
        ? "Claude retouche ton avatar…"
        : "Claude dessine ton avatar… (20 à 60 s)",
    );
    const res = await drawAvatar({
      key,
      description,
      previous: adjust && preview?.kind === "drawn" ? preview.svg : undefined,
    });
    setBusy("");
    if (!res.ok) {
      return setError(
        res.error === "badKey"
          ? "Clé API refusée par Anthropic."
          : res.error === "noCredit"
            ? "Ton compte Anthropic n’a plus de crédit. Ajoute du crédit sur platform.claude.com (Billing), puis réessaie."
            : res.error === "rateLimit"
              ? "Trop de demandes, réessaie dans un instant."
              : res.error === "refused"
                ? "Claude ne peut pas dessiner cette demande. Décris un autre personnage."
                : `Le dessin n’a pas abouti (${res.detail || "erreur"}). Réessaie.`,
      );
    }
    const url = URL.createObjectURL(
      new Blob([res.svg], { type: "image/svg+xml" }),
    );
    show({ kind: "drawn", svg: res.svg, url });
    setPrompt("");
  }

  // ---- photo
  async function process(img: HTMLImageElement, bg: boolean) {
    setError("");
    setBusy(bg ? "Je détoure la photo…" : "Préparation…");
    try {
      const out = await makeAvatar(img, bg);
      show({ kind: "photo", ...out });
    } catch (e) {
      setError(
        `Détourage impossible (${e instanceof Error ? e.message : e}). Essaie sans détourage ou avec un PNG transparent.`,
      );
    } finally {
      setBusy("");
    }
  }

  async function pick(file?: File) {
    if (!file) return;
    if (file.type.startsWith("video/")) {
      setTab("video");
      return pickClip("main", file);
    }
    if (file.size > 15 * 1024 * 1024)
      return setError("Image trop lourde (15 Mo max).");
    try {
      const img = await loadImage(file);
      setTab("photo");
      setSource(img);
      // a PNG that already has transparency is kept as is
      const keep =
        file.type === "image/png" || file.type === "image/webp"
          ? await hasTransparency(img)
          : false;
      setRemoveBg(!keep);
      await process(img, !keep);
    } catch {
      setError("Je n’arrive pas à lire cette image.");
    }
  }

  // ---- video
  async function cut(file: File, bg: boolean, label: string) {
    return makeVideoAvatar(file, bg, (p, step) =>
      setBusy(
        step === "analyse"
          ? `${label} : je repère la personne…`
          : `${label} : détourage ${Math.round(p * 100)} %`,
      ),
    );
  }

  async function makeClips(
    next: { main?: File; talk?: File },
    bg: boolean,
    only?: "main" | "talk",
  ) {
    setError("");
    if (!next.main) {
      setError(
        "Commence par la vidéo « au repos » : c’est elle qui tourne en boucle.",
      );
      return;
    }
    try {
      const cur = preview?.kind === "video" ? preview : null;
      const main =
        only === "talk" && cur
          ? cur.main
          : await cut(next.main, bg, "Vidéo au repos");
      const talk = next.talk
        ? only === "main" && cur?.talk
          ? cur.talk
          : await cut(next.talk, bg, "Vidéo quand il parle")
        : null;
      if (cur && cur.main !== main) URL.revokeObjectURL(cur.main.url);
      if (cur?.talk && cur.talk !== talk) URL.revokeObjectURL(cur.talk.url);
      show({ kind: "video", main, talk });
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(
        m === "browser"
          ? "Ce navigateur ne sait pas enregistrer de vidéo. Essaie avec Chrome, Edge ou un Safari récent."
          : `Je n’arrive pas à traiter cette vidéo (${m}). Essaie un MP4 ou un WebM court.`,
      );
    } finally {
      setBusy("");
    }
  }

  async function pickClip(which: "main" | "talk", file?: File) {
    if (!file) return;
    if (file.size > 100 * 1024 * 1024)
      return setError("Vidéo trop lourde (100 Mo max).");
    const next = { ...clips, [which]: file };
    setClips(next);
    await makeClips(next, removeBg, which);
  }

  // ---- save
  async function save() {
    setBusy("Enregistrement…");
    setError("");
    try {
      let avatarPath = profile.avatarPath;
      let talkPath = profile.avatar.talkPath ?? null;
      if (preview?.kind === "preset") {
        avatarPath = presetPath(preview.id);
        talkPath = null;
      } else if (preview?.kind === "photo") {
        avatarPath = (await store.uploadAvatar(preview.png)).main;
        talkPath = null;
      } else if (preview?.kind === "drawn") {
        avatarPath = (
          await store.uploadAvatar(
            new Blob([preview.svg], { type: "image/svg+xml" }),
          )
        ).main;
        talkPath = null;
      } else if (preview?.kind === "video") {
        const up = await store.uploadAvatar(
          preview.main.blob,
          preview.talk?.blob,
        );
        avatarPath = up.main;
        talkPath = up.talk;
      }
      const next = { ...style, talkPath };
      await saveProfile({ avatarPath, avatar: next });
      await refreshAvatar(avatarPath, talkPath);
      setStyle(next);
      show(null);
      setSource(null);
      setClips({});
      onDone?.();
    } catch (e) {
      const m = e instanceof Error ? e.message : String(e);
      setError(
        /mime|size|exceeded|too large/i.test(m)
          ? `Fichier refusé par le serveur (${m}). Essaie une vidéo plus courte.`
          : m,
      );
    } finally {
      setBusy("");
    }
  }

  async function resetToDefault() {
    setBusy("…");
    const style0: AvatarStyle = {
      scale: 1,
      flip: false,
      motion: "calm",
      talkPath: null,
    };
    await saveProfile({ avatarPath: null, avatar: style0 });
    await refreshAvatar(null);
    setStyle(style0);
    show(null);
    setSource(null);
    setClips({});
    setBusy("");
  }

  const changed =
    !!preview || JSON.stringify(style) !== JSON.stringify(profile.avatar);
  const shown =
    preview?.kind === "photo" || preview?.kind === "drawn"
      ? { src: preview.url, kind: "image" as const, talkSrc: null }
      : preview?.kind === "preset"
        ? { src: presetUrl(preview.id), kind: "image" as const, talkSrc: null }
        : preview?.kind === "video"
          ? {
              src: preview.main.url,
              kind: "video" as const,
              talkSrc: preview.talk?.url ?? null,
            }
          : { src: avatar.url, kind: avatar.kind, talkSrc: avatar.talkUrl };
  const currentPreset =
    preview?.kind === "preset"
      ? preview.id
      : !preview
        ? presetOf(profile.avatarPath)
        : null;

  return (
    <section className={`${card} grid gap-6 md:grid-cols-[300px_1fr]`}>
      <div
        className="relative flex h-[380px] items-end justify-center overflow-hidden rounded-xl bg-paper"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void pick(e.dataTransfer.files?.[0]);
        }}
      >
        <Avatar
          {...shown}
          style={style}
          state={demo}
          height={330}
          alt="Avatar"
        />
        {busy && (
          <div className="absolute inset-0 grid place-items-center bg-paper/85 px-6 text-center text-sm font-semibold text-link">
            {busy}
          </div>
        )}
      </div>
      <div className="space-y-4">
        <div>
          <h2 className={label}>Avatar</h2>
          <div
            role="tablist"
            className="mt-3 inline-flex flex-wrap gap-0.5 rounded-lg bg-sunken p-1 text-sm"
          >
            {TABS.map(([id, text, icon]) => (
              <button
                key={id}
                role="tab"
                aria-selected={tab === id}
                onClick={() => setTab(id)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md px-3 font-medium transition-colors ${
                  tab === id
                    ? "bg-surface text-ink shadow-[0_1px_2px_rgb(0_0_0/0.08)] ring-1 ring-edge"
                    : "text-muted hover:text-ink"
                }`}
              >
                <Icon name={icon} size={16} />
                {text}
              </button>
            ))}
          </div>
        </div>

        {tab === "draw" && (
          <div className="space-y-2">
            <p className="text-sm text-muted">
              Décris ton personnage : Claude le dessine pour toi, animé (il
              cligne des yeux et bouge avec l’assistant). Avec ta clé API,
              environ 0,05 $ par dessin.
            </p>
            <textarea
              className={`${field} min-h-[72px] text-sm`}
              maxLength={600}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder={
                preview?.kind === "drawn"
                  ? "Ce qu’il faut changer : « cheveux plus courts », « veste bleue », « ajoute des lunettes »…"
                  : "Ex. : un jeune architecte marocain, chemise blanche, lunettes rondes, tient un rouleau de plans"
              }
            />
            <div className="flex flex-wrap gap-2">
              <button
                className={primary}
                disabled={!!busy || !prompt.trim()}
                onClick={() => draw(false)}
              >
                <Icon name="wand" size={16} />
                {preview?.kind === "drawn"
                  ? "Dessiner un nouveau"
                  : "Dessiner mon avatar"}
              </button>
              {preview?.kind === "drawn" && (
                <button
                  className={btn}
                  disabled={!!busy || !prompt.trim()}
                  onClick={() => draw(true)}
                >
                  <Icon name="review" size={16} />
                  Retoucher celui-ci
                </button>
              )}
            </div>
          </div>
        )}

        {tab === "preset" && (
          <div>
            <p className="text-sm text-muted">
              Des personnages dessinés pour StudioAI, prêts à l’emploi. Ils
              clignent des yeux et bougent avec l’assistant.
            </p>
            <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  onClick={() => show({ kind: "preset", id: p.id })}
                  aria-pressed={currentPreset === p.id}
                  className={`flex flex-col items-center rounded-xl border p-1.5 pt-2 text-xs ${currentPreset === p.id ? "border-mint bg-accent-soft font-semibold ring-1 ring-mint" : "border-edge hover:bg-sunken"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={presetUrl(p.id)} alt="" className="h-20 w-auto" />
                  {p.name}
                </button>
              ))}
            </div>
          </div>
        )}

        {tab === "photo" && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Choisis une photo (de toi, d’un personnage, d’une mascotte…). Le
              fond est retiré directement dans ton navigateur : la photo n’est
              envoyée nulle part avant que tu enregistres.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`${primary} cursor-pointer`}>
                <Icon name="camera" size={16} />
                Choisir une photo
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
                  className="hidden"
                  onChange={(e) => pick(e.target.files?.[0])}
                />
              </label>
              {source && (
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={removeBg}
                    onChange={(e) => {
                      setRemoveBg(e.target.checked);
                      void process(source, e.target.checked);
                    }}
                  />
                  Retirer le fond
                </label>
              )}
            </div>
          </div>
        )}

        {tab === "video" && (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              Comme dans l’app Alee : une courte vidéo de toi ou d’un personnage
              (filmée ou générée par IA), {MAX_SECONDS} s max. Le fond est
              retiré image par image dans ton navigateur, puis l’avatar tourne
              en boucle. Ajoute une 2ᵉ vidéo si tu veux qu’il change de geste
              quand il parle.
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {(
                [
                  ["main", "1. Au repos (en boucle)", "obligatoire"],
                  ["talk", "2. Quand il parle", "facultatif"],
                ] as const
              ).map(([which, title, note]) => (
                <label
                  key={which}
                  className="cursor-pointer rounded-xl border border-dashed border-edge p-3 text-sm hover:bg-paper"
                >
                  <span className="font-semibold">{title}</span>{" "}
                  <span className="text-xs text-muted">· {note}</span>
                  <span className="mt-1 block truncate text-xs text-muted">
                    {clips[which]?.name || "MP4, WebM ou MOV"}
                  </span>
                  <input
                    type="file"
                    accept="video/mp4,video/webm,video/quicktime"
                    className="hidden"
                    onChange={(e) => pickClip(which, e.target.files?.[0])}
                  />
                </label>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={removeBg}
                onChange={(e) => {
                  setRemoveBg(e.target.checked);
                  if (clips.main) void makeClips(clips, e.target.checked);
                }}
              />
              Retirer le fond (décoche si ta vidéo a déjà un fond uni que tu
              veux garder)
            </label>
            <p className="text-xs text-muted">
              Astuce : une personne en entier, caméra fixe, fond simple. Le
              traitement dure à peu près la longueur de la vidéo ; garde
              l’onglet ouvert.
            </p>
          </div>
        )}

        {profile.avatarPath && (
          <button
            className={`${btn} text-xs`}
            onClick={resetToDefault}
            disabled={!!busy}
          >
            Revenir à Alee
          </button>
        )}

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <div className={label}>
              Taille · {Math.round(style.scale * 100)} %
            </div>
            <input
              type="range"
              min={0.6}
              max={1.4}
              step={0.05}
              value={style.scale}
              onChange={(e) =>
                setStyle({ ...style, scale: Number(e.target.value) })
              }
              className="mt-2 w-full accent-mint"
            />
          </div>
          <div>
            <div className={label}>Animation</div>
            <select
              value={style.motion}
              onChange={(e) =>
                setStyle({
                  ...style,
                  motion: e.target.value as AvatarStyle["motion"],
                })
              }
              className={`${field} mt-1`}
            >
              <option value="calm">Calme</option>
              <option value="lively">Vivante</option>
              <option value="still">Immobile</option>
            </select>
          </div>
          <label className="flex items-center gap-2 pt-5 text-sm">
            <input
              type="checkbox"
              checked={style.flip}
              onChange={(e) => setStyle({ ...style, flip: e.target.checked })}
            />
            Miroir (regarde vers la bulle)
          </label>
        </div>

        <div>
          <div className={label}>Tester les réactions</div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {(
              [
                ["idle", "Repos"],
                ["hover", "Survol"],
                ["thinking", "Réfléchit"],
                ["talking", "Parle"],
                ["happy", "Content"],
                ["oops", "Oups"],
              ] as [AvatarState, string][]
            ).map(([s, l]) => (
              <button
                key={s}
                onClick={() => {
                  setDemo(s);
                  if (s === "happy" || s === "oops")
                    setTimeout(() => setDemo("idle"), 800);
                }}
                className={`rounded-full border px-2.5 py-1 ${demo === s ? "border-mint bg-mint text-white" : "border-edge hover:bg-paper"}`}
              >
                {l}
              </button>
            ))}
          </div>
        </div>

        {error && <p className="text-sm text-high">{error}</p>}
        <div className="flex gap-2">
          {onDone ? (
            <button
              className={primary}
              disabled={!!busy}
              onClick={changed ? save : onDone}
            >
              {changed
                ? "Enregistrer et continuer"
                : profile.avatarPath
                  ? "Continuer avec cet avatar"
                  : "Garder l’avatar par défaut"}
            </button>
          ) : (
            <button
              className={primary}
              disabled={!changed || !!busy}
              onClick={save}
            >
              Enregistrer l’avatar
            </button>
          )}
          {changed && (
            <button
              className={btn}
              onClick={() => {
                show(null);
                setSource(null);
                setClips({});
                setStyle(profile.avatar);
              }}
            >
              Annuler
            </button>
          )}
        </div>
      </div>
    </section>
  );
}

async function hasTransparency(img: HTMLImageElement) {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = Math.max(1, Math.round((64 * img.height) / img.width));
  const x = c.getContext("2d", { willReadFrequently: true })!;
  x.drawImage(img, 0, 0, c.width, c.height);
  const d = x.getImageData(0, 0, c.width, c.height).data;
  let clear = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) clear++;
  return clear > d.length / 4 / 20;
}

// ---------- assistant ----------

export function AssistantCard() {
  const { profile, saveProfile } = useApp();
  const [name, setName] = useState(profile.assistantName);
  const [greeting, setGreeting] = useState(profile.greeting);
  const [saved, setSaved] = useState(false);
  const t = strings(profile.language);

  async function save(patch: Parameters<typeof saveProfile>[0]) {
    await saveProfile(patch);
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
  }

  return (
    <section className={`${card} space-y-4`}>
      <div className="flex items-center justify-between">
        <h2 className={label}>Assistant</h2>
        {saved && <span className="text-xs text-link">Enregistré</span>}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <div className="text-sm font-semibold">Nom</div>
          <input
            className={`${field} mt-1`}
            maxLength={30}
            value={name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => save({ assistantName: name.trim() || "Alee" })}
          />
        </div>
        <div>
          <div className="text-sm font-semibold">Phrase d’accueil</div>
          <input
            className={`${field} mt-1`}
            maxLength={120}
            value={greeting}
            placeholder={t.greet.replace("{name}", name || "Alee")}
            onChange={(e) => setGreeting(e.target.value)}
            onBlur={() => save({ greeting: greeting.trim() })}
          />
        </div>
        <div>
          <div className="text-sm font-semibold">Langue des réponses</div>
          <select
            className={`${field} mt-1`}
            value={profile.language}
            onChange={(e) => save({ language: e.target.value as Lang })}
          >
            {LANGS.map((l) => (
              <option key={l.id} value={l.id}>
                {l.label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <div className="text-sm font-semibold">Modèle par défaut</div>
          <ModelPicker
            value={profile.model}
            onChange={(model) => save({ model })}
          />
        </div>
      </div>
      <p className="text-xs text-muted">
        Prix Anthropic par million de jetons (entrée / sortie), payés avec ta
        propre clé. Le bouton « réfléchir » passe une question au modèle du
        dessus. Les avis design utilisent Opus 5.5 (analyse approfondie, environ
        0,10 $ par avis) ; les dessins d’avatar, Sonnet 5.5.
      </p>
    </section>
  );
}

/** Every public Claude model, with its price, so each user picks what fits their budget. */
export function ModelPicker({
  value,
  onChange,
}: {
  value: ModelId;
  onChange: (m: ModelId) => void;
}) {
  return (
    <>
      <select
        className={`${field} mt-1`}
        value={value}
        onChange={(e) => onChange(e.target.value as ModelId)}
      >
        {MODEL_IDS.map((m) => (
          <option key={m} value={m}>
            {MODEL_INFO[m].label} — {MODEL_INFO[m].note}
          </option>
        ))}
      </select>
      <span className="mt-1 block text-xs text-muted">
        Prix : {MODEL_INFO[value].price} par million de jetons (entrée / sortie)
      </span>
    </>
  );
}

// ---------- API key ----------

/** With onDone (first-run steps), a verified key moves on automatically. */
export function KeyCard({ onDone }: { onDone?: () => void } = {}) {
  const { key, setKey, keyOnServer } = useApp();
  const [value, setValue] = useState("");
  const [state, setState] = useState<
    "" | "testing" | "ok" | "bad" | "error" | "removed"
  >("");

  // local mode shows the key itself in the field; with an account the browser only knows its last 4 characters
  useEffect(() => setValue(keyOnServer ? "" : key), [key, keyOnServer]);

  async function save(k: string) {
    setState("testing");
    try {
      if (!keyOnServer) await client(k).models.retrieve(MODELS.haiku); // free call, checks the key
      await setKey(k); // with an account, the server checks it with Anthropic before storing it
      setState("ok");
      if (keyOnServer) setValue("");
      return true;
    } catch (e) {
      const refused =
        e instanceof Anthropic.AuthenticationError ||
        e instanceof Anthropic.PermissionDeniedError ||
        (e as { code?: string })?.code === "invalid_key";
      setState(refused ? "bad" : "error");
      return false;
    }
  }

  return (
    <section id="key" className={`${card} space-y-3`}>
      <h2 className={label}>Clé API Anthropic</h2>
      <p className="text-sm text-muted">
        {keyOnServer ? (
          <>
            Ta propre clé paie tes réponses. Elle est gardée{" "}
            <b>chiffrée dans ton compte</b> (Supabase Vault) et{" "}
            <b>ne revient jamais dans ton navigateur</b> : chaque appel passe
            par notre fonction serveur, qui l’ajoute. Personne ne peut la
            réafficher, pas même toi : pour la changer, colles-en une nouvelle.
          </>
        ) : (
          <>
            Les réponses passent par ta propre clé, directement de ton
            navigateur vers Anthropic. Elle est gardée{" "}
            <b>uniquement sur cet appareil</b>.
          </>
        )}{" "}
        Crée-la sur{" "}
        <a
          className="text-link underline"
          href="https://platform.claude.com/settings/keys"
          target="_blank"
          rel="noreferrer noopener"
        >
          platform.claude.com
        </a>{" "}
        et fixe-lui une limite de dépenses.
      </p>
      {keyOnServer && key && (
        <p className="text-sm">
          Clé enregistrée : <span className="font-mono">{key}</span>
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          type="password"
          autoComplete="off"
          spellCheck={false}
          className={`${field} min-w-0 flex-1 font-mono text-sm`}
          placeholder={
            keyOnServer && key
              ? "Coller une nouvelle clé pour la remplacer"
              : "sk-ant-…"
          }
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            setState("");
          }}
        />
        <button
          className={primary}
          disabled={!value.trim() || state === "testing"}
          onClick={async () => {
            if ((await save(value.trim())) && onDone) setTimeout(onDone, 700);
          }}
        >
          Vérifier et enregistrer
        </button>
        {key && (
          <button
            className={btn}
            onClick={async () => {
              setValue("");
              try {
                await setKey("");
                setState("removed");
              } catch {
                setState("error");
              }
            }}
          >
            Supprimer la clé
          </button>
        )}
      </div>
      <p className="text-sm">
        {state === "testing" && (
          <span className="text-muted">Vérification auprès d’Anthropic…</span>
        )}
        {state === "ok" && (
          <span className="text-link">
            Clé valide, enregistrée{" "}
            {keyOnServer ? "dans ton compte, chiffrée" : "sur cet appareil"} ✓
          </span>
        )}
        {state === "bad" && (
          <span className="text-high">Clé refusée par Anthropic.</span>
        )}
        {state === "error" && (
          <span className="text-high">
            Impossible de joindre le serveur (réseau ?). Réessaie.
          </span>
        )}
        {state === "removed" && (
          <span className="text-muted">Clé supprimée.</span>
        )}
        {!state && !keyOnServer && key && (
          <span className="text-muted">
            Une clé est enregistrée sur cet appareil.
          </span>
        )}
      </p>
      {onDone && key && state !== "testing" && (
        <button className={primary} onClick={onDone}>
          Continuer avec la clé enregistrée
        </button>
      )}
      <p className="text-xs text-muted">
        Coût indicatif : ~0,002 $ par message (Haiku), ~0,05 $ par dessin
        d’avatar, ~0,10 $ par avis design (Opus).
      </p>
    </section>
  );
}

// ---------- account ----------

export function AccountCard({
  kind,
  email,
}: {
  kind: "supabase" | "local";
  email: string | null;
}) {
  const { store } = useApp();
  const [busy, setBusy] = useState(false);
  return (
    <section className={`${card} space-y-3`}>
      <h2 className={label}>Compte</h2>
      {kind === "local" ? (
        <p className="text-sm text-muted">
          Mode local : pas de compte, ton avatar et tes avis sont enregistrés
          dans ce navigateur uniquement.
        </p>
      ) : (
        <p className="text-sm">
          Connecté avec <b>{email}</b>. Ton avatar, tes réglages et tes avis te
          suivent sur tous tes appareils.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        {kind === "supabase" && (
          <button className={btn} onClick={() => store.signOut()}>
            Se déconnecter
          </button>
        )}
        <button
          className="rounded-xl border border-high/40 px-3 py-2 text-sm text-high hover:bg-high/5 disabled:opacity-50"
          disabled={busy}
          onClick={async () => {
            const what =
              kind === "supabase"
                ? "ton compte, ton avatar et tous tes avis"
                : "ton avatar, tes réglages et tous tes avis enregistrés ici";
            if (
              !confirm(`Supprimer définitivement ${what} ? C’est irréversible.`)
            )
              return;
            setBusy(true);
            try {
              await store.deleteEverything();
              location.href = "/";
            } finally {
              setBusy(false);
            }
          }}
        >
          {kind === "supabase" ? "Supprimer mon compte" : "Tout effacer"}
        </button>
      </div>
    </section>
  );
}
