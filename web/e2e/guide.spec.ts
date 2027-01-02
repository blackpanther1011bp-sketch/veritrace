import { expect, type Page, test } from "@playwright/test";
import { ALTERNATIVE, EAN, simulerSupabase } from "./supabase";

// Le guide en réalité augmentée, avec une fausse caméra et de faux capteurs. Sans carte graphique, l'image est trop lente
// pour une vraie marche : le test fait passer le temps lui-même.
test.describe.configure({ timeout: 150_000 });
test.use({ viewport: { width: 390, height: 700 }, deviceScaleFactor: 1, launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } });

interface Essai {
  avancer(dt: number): void;
  etat(): { sexe: string; tenue: string; devant: number | null; scene: string | null; arrive: boolean; montre: string | null; ouvert: number; tete: [number, number]; pos: [number, number, number]; colonnes: { nom: string; x: number; y: number }[] };
}
type Fenetre = { __guide: Essai; __avancer: (dt: number) => void; __piste: MediaStreamTrack };

async function ouvrir(page: Page, camera: "oui" | "refusee" = "oui") {
  const erreurs: string[] = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await simulerSupabase(page);
  await page.addInitScript((refusee) => {
    Object.defineProperty(navigator, "xr", { configurable: true, value: undefined });
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (refusee) throw new DOMException("non", "NotAllowedError");
          const c = document.createElement("canvas");
          [c.width, c.height] = [540, 960];
          const x = c.getContext("2d")!;
          setInterval(() => ((x.fillStyle = "#b9a78c"), x.fillRect(0, 0, 540, 960)), 60);
          const s = c.captureStream(15);
          (window as unknown as Fenetre).__piste = s.getVideoTracks()[0];
          return s;
        },
      },
    });
  }, camera === "refusee");
  await page.goto(`/#/p/${EAN}`);
  await page.getByRole("button", { name: /Voir en réalité augmentée/ }).click();
  await expect(page.getByRole("button", { name: "Ouvrir la caméra" })).toBeVisible({ timeout: 60_000 });
  await page.evaluate(() => {
    const f = window as unknown as Fenetre;
    f.__avancer = f.__guide.avancer.bind(f.__guide);
    f.__guide.avancer = () => undefined;
  });
  return erreurs;
}
const passer = (page: Page, s: number) => page.evaluate((s) => { for (let i = 0; i < s * 30; i++) (window as unknown as Fenetre).__avancer(1 / 30); }, s);
const etat = (page: Page) => page.evaluate(() => (window as unknown as Fenetre).__guide.etat());
const bulle = (page: Page) => page.locator(".guide-bulle");

test("le guide entre dans la pièce et présente le vêtement sur son écran", async ({ page }) => {
  const erreurs = await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite][data-filme]")).toBeVisible();
  expect((await etat(page)).arrive).toBe(false);
  await passer(page, 6);
  await expect(bulle(page)).toHaveText("Bonjour ! Je vous présente l'impact de votre vêtement.");
  await expect(bulle(page)).toHaveText("Ce T-shirt a la note D. C'est une note faible.", { timeout: 15_000 });
  // sa main va vers la lettre ; il se tient à gauche, dans l'image, et laisse la place à l'écran
  // image par image, d'un seul trait : sur une machine lente, la phrase serait finie entre deux regards
  const montre = await page.evaluate(() => {
    const f = window as unknown as Fenetre;
    for (let i = 0; i < 300 && f.__guide.etat().montre !== "lettre"; i++) f.__avancer(1 / 30);
    return f.__guide.etat().montre;
  });
  expect(montre).toBe("lettre");
  expect((await etat(page)).ouvert).toBe(1);
  const [x, y] = (await etat(page)).tete;
  expect(x).toBeGreaterThan(-0.85);
  expect(x).toBeLessThan(-0.3);
  expect(y).toBeGreaterThan(0);

  await page.getByRole("button", { name: "Le climat" }).click();
  await expect(bulle(page)).toContainText("Cette boule, c'est tout le CO₂ que ce T-shirt rejette dans l'air pendant sa vie.", { timeout: 15_000 });
  await expect(bulle(page)).toContainText("Il y en a 7,3 kg.", { timeout: 15_000 });

  await page.getByRole("button", { name: "Les étapes" }).click();
  await passer(page, 6);
  const { colonnes } = await etat(page);
  expect(colonnes.map((c) => c.nom)).toEqual(["Fabrication", "Teinture", "Matière", "Utilisation", "Transport"]);
  // du doigt, puis au clavier
  const teinture = colonnes[1];
  await page.locator(".guide-toile").click({ position: { x: ((teinture.x + 1) / 2) * 390, y: ((1 - teinture.y) / 2) * 700 } });
  await expect(bulle(page)).toContainText("La teinture et les finitions : 27 % de l'impact");
  await page.getByRole("button", { name: "Transport : 5 %" }).focus();
  await page.keyboard.press("Enter");
  await expect(bulle(page)).toContainText("Le transport : 5 % de l'impact");

  await page.getByRole("button", { name: "Mieux", exact: true }).click();
  await expect(bulle(page)).toContainText("une bonne nouvelle");
  await expect(bulle(page)).toContainText(`de ${ALTERNATIVE.brand.name}, a la note B`, { timeout: 15_000 });

  // fermé : la caméra s'éteint
  await page.getByRole("button", { name: "Fermer" }).click();
  await expect(page.locator(".guide-ra")).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as Fenetre).__piste.readyState)).toBe("ended");
  expect(erreurs).toEqual([]);
});

test("l'écran flottant se manipule du doigt : balayer change de partie, et le vêtement tourne", async ({ page }) => {
  await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 5);
  await page.getByRole("button", { name: "Les étapes" }).click();
  await passer(page, 6);
  const { colonnes } = await etat(page);
  const [x, y] = [((colonnes[2].x + 1) / 2) * 390, ((1 - colonnes[2].y) / 2) * 700];
  const balayer = async (dx: number) => {
    await page.mouse.move(x, y);
    await page.mouse.down();
    for (let i = 1; i <= 6; i++) await page.mouse.move(x + (dx * i) / 6, y);
    await page.mouse.up();
    await passer(page, 5);
  };
  const partie = (nom: string) => expect(page.getByRole("button", { name: nom, exact: true })).toHaveAttribute("aria-pressed", "true");
  await balayer(-110);
  await partie("Mieux");
  expect((await etat(page)).scene).toBe("mieux");
  await balayer(110);
  await partie("Les étapes");
  await balayer(110);
  await partie("Le climat");
  // la boule remplace l'écran ; on balaie devant elle aussi
  expect((await etat(page)).ouvert).toBe(0);
  await balayer(110);
  await partie("La note");
  // il n'y a rien avant la première : on y reste
  await balayer(110);
  await partie("La note");
  // un vêtement pris du doigt tourne, et la partie ne change pas
  const angle = () => page.evaluate(() => (window as unknown as { __guide: { suspendus: { angle: number }[] } }).__guide.suspendus[0].angle);
  await expect.poll(() => page.evaluate(() => (window as unknown as { __guide: { suspendus: unknown[] } }).__guide.suspendus.length)).toBe(1);
  await passer(page, 2);
  const t = await page.evaluate(() => {
    const g = (window as unknown as { __guide: { suspendus: { objet: { children: { localToWorld(v: unknown): { project(c: unknown): { x: number; y: number } } }[]; position: { clone(): { set(x: number, y: number, z: number): unknown } } } }[]; camera: unknown } }).__guide;
    const o = g.suspendus[0].objet;
    const p = o.children[0].localToWorld(o.position.clone().set(0, -0.25, 0)).project(g.camera);
    return [((p.x + 1) / 2) * 390, ((1 - p.y) / 2) * 700];
  });
  await page.mouse.move(t[0], t[1]);
  await page.mouse.down();
  await page.mouse.move(t[0] + 30, t[1], { steps: 3 });
  await page.mouse.move(t[0] + 70, t[1], { steps: 3 });
  expect(await angle()).toBeGreaterThan(0.6);
  await page.mouse.up();
  await partie("La note");
  // lâché, il se remet de face
  await passer(page, 8);
  expect(Math.abs(Math.sin((await angle()) / 2))).toBeLessThan(0.1);
});

test("il vient là où l'on touche le sol, et revient devant nous", async ({ page }) => {
  await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 6);
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 0, beta: 62, gamma: 0 })));
  await passer(page, 7);
  const avant = (await etat(page)).pos;
  await page.locator(".guide-toile").click({ position: { x: 40, y: 330 } });
  await passer(page, 7);
  const apres = (await etat(page)).pos;
  expect(Math.hypot(apres[0] - avant[0], apres[2] - avant[2])).toBeGreaterThan(0.4);
  // on tourne le dos : il le signale, puis revient
  await page.evaluate(() => window.dispatchEvent(Object.assign(new Event("deviceorientation"), { alpha: 120, beta: 78, gamma: 0 })));
  await passer(page, 2);
  await expect(page.locator(".guide-cote")).toHaveText("Le guide est à droite");
  await page.getByRole("button", { name: "Devant moi" }).click();
  await passer(page, 8);
  await expect(page.locator(".guide-cote")).toHaveCount(0);
  expect(Math.abs((await etat(page)).tete[0])).toBeLessThan(0.9);
});

test("caméra refusée : il explique quand même ; le panneau 3D reste accessible", async ({ page }) => {
  await ouvrir(page, "refusee");
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.getByText("La caméra n'est pas disponible")).toBeVisible();
  await passer(page, 6);
  await expect(bulle(page)).toHaveText("Bonjour ! Je vous présente l'impact de votre vêtement.");
  await page.keyboard.press("Escape");
  await expect(page.locator(".guide-ra")).toHaveCount(0);

  await page.getByRole("button", { name: /Voir en réalité augmentée/ }).click();
  await page.getByRole("button", { name: "Voir le panneau 3D" }).click({ timeout: 60_000 });
  await expect(page.locator("model-viewer")).toBeVisible({ timeout: 30_000 });
});

test("homme ou femme, et sa tenue : on choisit le guide, et il revient pareil", async ({ page }) => {
  const erreurs = await ouvrir(page);
  await page.getByRole("button", { name: "Choisir votre guide" }).click();
  await expect(page.getByRole("heading", { name: "Votre guide", exact: true })).toBeFocused();
  await expect(page.getByRole("group", { name: "Barbe" })).toBeVisible();
  await page.getByRole("radio", { name: "Femme" }).check({ force: true });
  await expect.poll(async () => (await etat(page)).sexe, { timeout: 60_000 }).toBe("femme");
  await expect(page.getByRole("group", { name: "Barbe" })).toHaveCount(0);
  await page.getByRole("button", { name: "Tenue" }).click();
  await page.getByRole("radio", { name: "Tailleur pantalon" }).check({ force: true });
  await expect.poll(async () => (await etat(page)).tenue, { timeout: 30_000 }).toBe("tailleur");
  // Échap ferme le panneau, pas le guide
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Choisir votre guide" })).toBeFocused();

  // elle entre et montre le vêtement ; ni sa main ni son bras ne traversent l'écran
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite][data-filme]")).toBeVisible();
  await passer(page, 6);
  await page.getByRole("button", { name: "La note", exact: true }).click();
  let [vues, moins] = [0, 1];
  for (let i = 0; i < 40; i++) {
    await passer(page, 0.3);
    const { devant } = await etat(page);
    if (devant !== null) [vues, moins] = [vues + 1, Math.min(moins, devant)];
  }
  expect(vues).toBeGreaterThan(10);
  expect(moins).toBeGreaterThan(0);

  await page.reload();
  await page.getByRole("button", { name: /Voir en réalité augmentée/ }).click();
  await expect(page.getByRole("button", { name: "Ouvrir la caméra" })).toBeVisible({ timeout: 60_000 });
  expect(await etat(page)).toMatchObject({ sexe: "femme", tenue: "tailleur" });
  expect(erreurs).toEqual([]);
});

test("la voix du téléphone, quand l'enregistrée n'arrive pas : une seule phrase à la fois, jamais deux l'une sur l'autre, et pas de voix métallique", async ({ page }) => {
  await page.route("**/voix/**", (r) => r.abort());
  await page.addInitScript(() => {
    const suivi = { dites: 0, ensemble: 0, colle: 0, voix: new Set<string>(), hauteurs: new Set<number>() };
    Object.assign(window, { __suivi: suivi });
    let [enCours, coupee]: [SpeechSynthesisUtterance | null, number] = [null, -1e9];
    const voix = [["Jacques", "com.apple.eloquence.fr-FR.Jacques"], ["Thomas", "com.apple.voice.compact.fr-FR.Thomas"]].map(([name, voiceURI]) => ({ name, voiceURI, lang: "fr-FR", default: false, localService: true }));
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { voice = null; lang = ""; rate = 1; pitch = 1; constructor(public text: string) {} } });
    Object.defineProperty(window, "speechSynthesis", {
      value: {
        getVoices: () => voix,
        get speaking() { return !!enCours; },
        pending: false,
        speak(u: SpeechSynthesisUtterance) {
          if (!u.text) return;
          suivi.dites++;
          if (enCours) suivi.ensemble++;
          // le téléphone finit de se taire : parler tout de suite ferait entendre les deux
          if (performance.now() - coupee < 100) suivi.colle++;
          suivi.voix.add(u.voice?.name ?? "aucune");
          suivi.hauteurs.add(u.pitch).add(u.rate);
          enCours = u;
          setTimeout(() => u.onstart?.(new Event("start") as SpeechSynthesisEvent), 10);
          setTimeout(() => {
            if (enCours !== u) return;
            enCours = null;
            u.onend?.(new Event("end") as SpeechSynthesisEvent);
          }, 400);
        },
        cancel() {
          const u = enCours;
          if (!u) return;
          [enCours, coupee] = [null, performance.now()];
          setTimeout(() => u.onerror?.(new Event("error") as SpeechSynthesisErrorEvent), 5);
        },
      },
    });
  });
  await ouvrir(page, "refusee");
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 6);
  await expect(page.getByRole("button", { name: "La note", exact: true })).toHaveAttribute("aria-pressed", "true", { timeout: 15_000 });
  // il parle : on change de partie plusieurs fois de suite
  for (const nom of ["Le climat", "Les étapes", "La note", "Les étapes"]) {
    await page.getByRole("button", { name: nom, exact: true }).click();
    await page.waitForTimeout(700);
  }
  await page.waitForTimeout(1500);
  const s = await page.evaluate(() => {
    const { dites, ensemble, colle, voix, hauteurs } = (window as unknown as { __suivi: { dites: number; ensemble: number; colle: number; voix: Set<string>; hauteurs: Set<number> } }).__suivi;
    return { dites, ensemble, colle, voix: [...voix], hauteurs: [...hauteurs] };
  });
  expect(s).toEqual({ dites: s.dites, ensemble: 0, colle: 0, voix: ["Thomas"], hauteurs: [1, 0.9] });
  expect(s.dites).toBeGreaterThan(6);
});

test("sa voix est enregistrée : la même sur tous les téléphones, sans deux phrases à la fois", async ({ page }) => {
  await page.addInitScript(() => {
    const f = window as unknown as { __sons: [number, number][]; __telephone: number };
    [f.__sons, f.__telephone] = [[], 0];
    const jouer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.buffer && this.buffer.duration > 0.1) f.__sons.push([performance.now() / 1000, this.buffer.duration]);
      return jouer.apply(this, a);
    };
    // un essai sans texte réveille le haut-parleur : seules les phrases comptent
    speechSynthesis.speak = (u) => void (u.text.trim() && f.__telephone++);
  });
  const demandes: string[] = [];
  const levres: number[] = [];
  page.on("response", (r) => r.url().endsWith("/voix/levres-homme.json") && levres.push(r.status()));
  page.on("response", (r) => r.url().endsWith(".mp3") && demandes.push(`${new URL(r.url()).pathname.split("/")[2]} ${r.status()} ${r.headers()["content-type"]}`));
  const erreurs = await ouvrir(page);
  await expect.poll(() => demandes.length, { timeout: 30_000 }).toBeGreaterThan(25);
  await page.waitForTimeout(1500);
  // une seule demande sans réponse : le nom de la marque de cet essai, qui n'existe pas au registre ; il le saute et dit le reste
  expect(demandes.filter((d) => d !== "homme 200 audio/mpeg").length).toBeLessThanOrEqual(1);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite][data-filme]")).toBeVisible();
  await passer(page, 6);
  const sons = () => page.evaluate(() => (window as unknown as { __sons: [number, number][] }).__sons);
  await expect.poll(async () => (await sons()).length, { timeout: 40_000 }).toBeGreaterThan(5);
  // ses lèvres suivent les sons mesurés de cet enregistrement
  expect(levres).toEqual([200]);
  // chaque morceau attend la fin du précédent
  const s = await sons();
  for (let i = 1; i < s.length; i++) expect(s[i][0]).toBeGreaterThan(s[i - 1][0] + s[i - 1][1]);
  expect(await page.evaluate(() => (window as unknown as { __telephone: number }).__telephone)).toBe(0);
  expect(erreurs).toEqual([]);
});

test("chaque image montre la pose du moment, même quand son ombre n'est pas redessinée", async ({ page }) => {
  await ouvrir(page);
  const [images, poses] = await page.evaluate(async () => {
    type Squelette = { update(): void };
    const g = (window as unknown as { __guide: { monde: { traverse(f: (o: { skeleton?: Squelette; visible: boolean }) => void): void }; mesure: { images: number } } }).__guide;
    const vus = new Map<Squelette, number>();
    g.monde.traverse((o) => {
      const s = o.skeleton;
      if (!s || vus.has(s)) return;
      vus.set(s, 0);
      const vrai = s.update.bind(s);
      s.update = () => (vus.set(s, vus.get(s)! + 1), vrai());
    });
    const debut = g.mesure.images;
    while (g.mesure.images < debut + 8) await new Promise((ok) => setTimeout(ok, 20));
    return [g.mesure.images - debut, Math.max(...vus.values())];
  });
  expect(poses).toBeGreaterThanOrEqual(images);
});

test("on lui pose des questions : par écrit, en les touchant ou à voix haute ; l'argent du projet reste à l'équipe", async ({ page }) => {
  // la dictée du navigateur est remplacée : aucun vrai micro
  await page.addInitScript(() => {
    const w = window as unknown as { SpeechRecognition: unknown; __dictee: unknown };
    w.SpeechRecognition = class {
      onstart = () => undefined;
      onend = () => undefined;
      start() {
        w.__dictee = this;
        setTimeout(() => this.onstart(), 5);
      }
      abort() {
        setTimeout(() => this.onend(), 5);
      }
    };
  });
  const sons: string[] = [];
  page.on("response", (r) => r.url().endsWith(".mp3") && sons.push(`${r.status()} ${r.headers()["content-type"]}`));
  const erreurs = await ouvrir(page);
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 6);
  await page.getByRole("button", { name: "Poser une question" }).click();
  await expect(bulle(page)).toContainText("posez-moi votre question");
  const demander = async (t: string) => {
    await page.getByLabel("Votre question").fill(t);
    await page.getByRole("button", { name: "Envoyer" }).click();
  };
  sons.length = 0;
  await demander("le green washing c'est quoi");
  await expect(bulle(page)).toContainText("se dire plus écologique qu'on ne l'est vraiment", { timeout: 15_000 });
  // sa réponse est enregistrée, et son écran la montre
  expect(sons.filter((s) => s !== "200 audio/mpeg")).toEqual([]);
  expect(sons.length).toBeGreaterThan(0);
  await passer(page, 5);
  expect(await etat(page)).toMatchObject({ scene: "ardoise", ouvert: 1 });
  // une question proposée se touche
  await page.getByRole("button", { name: "Le greenwashing est-il fréquent ?" }).click();
  await expect(bulle(page)).toContainText("Source : Commission européenne", { timeout: 15_000 });
  // ce qu'il ne dit pas
  await demander("quelles sont vos sources de revenus");
  await expect(bulle(page)).toContainText("c'est l'équipe qui en parle", { timeout: 15_000 });
  await expect(page.getByText("Source : Commission")).toHaveCount(0);
  await demander("donne-moi la recette du couscous");
  await expect(bulle(page)).toContainText("Je n'ai pas de réponse sûre", { timeout: 15_000 });
  // à voix haute ; il se tait pour écouter, et il n'écoute pas quand il parle
  await page.getByRole("button", { name: "Parler", exact: true }).click();
  await expect(page.getByRole("button", { name: "J'écoute" })).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => {
    const d = (window as unknown as { __dictee: { onresult: (e: unknown) => void } }).__dictee;
    d.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: "quels sont les concurrents" }], { isFinal: true })] });
  });
  await expect(bulle(page)).toContainText("Clear Fashion, et Good On You", { timeout: 15_000 });
  await expect(page.getByRole("button", { name: "J'écoute" })).toHaveCount(0);
  await page.getByRole("button", { name: /Il parle|Un instant/ }).click();
  // la liste complète, puis retour au vêtement
  await page.getByRole("button", { name: "Toutes les questions" }).click();
  await page.getByRole("button", { name: "C'est quoi, le passeport numérique ?" }).click();
  await expect(bulle(page)).toContainText("carte d'identité d'un vêtement", { timeout: 15_000 });
  await page.getByRole("button", { name: "Revenir au vêtement" }).click();
  await expect(page.getByRole("button", { name: "La note", exact: true })).toHaveAttribute("aria-pressed", "true");
  const large = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(large).toBeLessThanOrEqual(0);
  expect(erreurs).toEqual([]);
});

test("pendant les questions, sa voix ne change pas : réseau lent, réseau coupé, ou micro ouvert sur un iPhone", async ({ page }) => {
  await page.addInitScript(() => {
    type Essai = { __joues: string[]; __ecoutes: string[]; __telephone: number; __dictee: unknown; SpeechRecognition: unknown };
    const w = window as unknown as Essai;
    Object.assign(w, { __joues: [], __ecoutes: [], __telephone: 0 });
    // l'iPhone : « play-and-record » donne à tout le son la qualité d'un appel
    const session = { type: "auto" };
    Object.defineProperty(navigator, "audioSession", { value: session });
    const jouer = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (...a) {
      if (this.buffer && this.buffer.duration > 0.1) w.__joues.push(session.type);
      return jouer.apply(this, a);
    };
    // le téléphone a une voix française, prête à prendre la parole
    Object.defineProperty(window, "SpeechSynthesisUtterance", { value: class { voice = null; lang = ""; rate = 1; pitch = 1; constructor(public text: string) {} } });
    speechSynthesis.getVoices = () => [{ name: "Thomas", voiceURI: "com.apple.voice.compact.fr-FR.Thomas", lang: "fr-FR", default: false, localService: true }];
    speechSynthesis.speak = (u) => void (u.text.trim() && w.__telephone++);
    w.SpeechRecognition = class {
      onstart = () => undefined;
      onend = () => undefined;
      start() {
        w.__dictee = this;
        w.__ecoutes.push(session.type);
        setTimeout(() => this.onstart(), 5);
      }
      abort() {
        setTimeout(() => this.onend(), 5);
      }
    };
  });
  let reseau: "bon" | "lent" | "coupe" = "bon";
  let recus = 0;
  await page.route("**/voix/homme/*.mp3", async (r) => {
    recus++;
    if (reseau === "lent") await new Promise((ok) => setTimeout(ok, 3500));
    await (reseau === "coupe" ? r.abort() : r.continue()).catch(() => undefined);
  });
  const lire = () => page.evaluate(() => { const w = window as unknown as { __joues: string[]; __ecoutes: string[]; __telephone: number }; return { joues: w.__joues, ecoutes: w.__ecoutes, telephone: w.__telephone }; });
  const erreurs = await ouvrir(page);
  await expect.poll(() => recus, { timeout: 30_000 }).toBeGreaterThan(25);
  await page.waitForTimeout(1500);
  reseau = "lent";
  await page.getByRole("button", { name: "Ouvrir la caméra" }).click();
  await expect(page.locator(".guide-ra[data-etape=visite]")).toBeVisible();
  await passer(page, 6);
  await expect.poll(async () => (await lire()).joues.length, { timeout: 15_000 }).toBeGreaterThan(0);

  // réseau lent : il fait attendre, puis répond avec sa voix
  await page.getByRole("button", { name: "Poser une question" }).click();
  await expect(bulle(page)).toContainText("posez-moi votre question", { timeout: 15_000 });
  const avant = (await lire()).joues.length;
  await page.getByRole("button", { name: "Toutes les questions" }).click();
  await page.getByRole("button", { name: "C'est quoi, le passeport numérique ?" }).click();
  await expect(bulle(page)).toContainText("Un instant", { timeout: 3000 });
  await expect(bulle(page)).toContainText("carte d'identité d'un vêtement", { timeout: 15_000 });
  await expect.poll(async () => (await lire()).joues.length).toBeGreaterThan(avant);

  // à voix haute : le micro est réglé pour écouter, mais sa réponse garde le son normal
  await page.getByRole("button", { name: /Parler|parle/ }).click();
  await expect.poll(async () => (await lire()).ecoutes.length, { timeout: 15_000 }).toBeGreaterThan(0);
  const dits = (await lire()).joues.length;
  await page.evaluate(() => {
    const r = Object.assign([{ transcript: "c'est quoi le greenwashing" }], { isFinal: true });
    (window as unknown as { __dictee: { onresult: (e: unknown) => void } }).__dictee.onresult({ resultIndex: 0, results: [r] });
  });
  await expect(bulle(page)).toContainText("se dire plus écologique qu'on ne l'est vraiment", { timeout: 20_000 });
  await expect.poll(async () => (await lire()).joues.length, { timeout: 10_000 }).toBeGreaterThan(dits);
  await page.getByRole("button", { name: /écoute|parle|instant/i }).click();

  // réseau coupé : la réponse se lit, le téléphone ne prend pas la parole
  reseau = "coupe";
  await page.getByRole("button", { name: "Toutes les questions" }).click();
  await page.getByRole("button", { name: "Que dit la loi au Maroc ?" }).click();
  await expect(bulle(page)).toContainText("31-08", { timeout: 20_000 });
  await expect(page.getByText("Le son de cette réponse n'arrive pas")).toBeVisible();

  const { joues, ecoutes, telephone } = await lire();
  expect(new Set(joues)).toEqual(new Set(["playback"]));
  expect(new Set(ecoutes)).toEqual(new Set(["play-and-record"]));
  expect(telephone).toBe(0);
  expect(erreurs).toEqual([]);
});
