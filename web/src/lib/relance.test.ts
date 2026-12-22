// node --experimental-strip-types --test src/lib/relance.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { avecRelance, estLecture } from "./relance.ts";

const DELAIS = { second: 40, pause: 5, limite: 160 };
const attendre = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** Serveur simulé : une réaction par demande ; « perdue » ne répond jamais. */
function serveur(...reactions: ("perdue" | "coupure" | { status: number; ms?: number })[]) {
  const etat = { demandes: 0, annulees: 0 };
  const demande = async (signal: AbortSignal) => {
    const n = etat.demandes++;
    const r = reactions[Math.min(n, reactions.length - 1)];
    signal.addEventListener("abort", () => etat.annulees++);
    if (r === "coupure") throw new TypeError("Failed to fetch");
    if (r === "perdue") return new Promise<Response>((_, reject) => signal.addEventListener("abort", () => reject(new DOMException("annulée", "AbortError"))));
    await attendre(r.ms ?? 1);
    return new Response(`réponse ${n + 1}`, { status: r.status });
  };
  return { etat, demande };
}

test("réponse normale : une seule demande", async () => {
  const s = serveur({ status: 200 });
  assert.equal(await (await avecRelance(s.demande, DELAIS)).text(), "réponse 1");
  await attendre(60);
  assert.equal(s.etat.demandes, 1);
});

test("première réponse perdue : la seconde demande suffit, la première est annulée", async () => {
  const s = serveur("perdue", { status: 200 });
  assert.equal(await (await avecRelance(s.demande, DELAIS)).text(), "réponse 2");
  assert.equal(s.etat.demandes, 2);
  assert.ok(s.etat.annulees >= 1);
});

test("réseau lent : la première réponse, arrivée pendant la relance, est gardée", async () => {
  const s = serveur({ status: 200, ms: 60 }, "perdue");
  assert.equal(await (await avecRelance(s.demande, DELAIS)).text(), "réponse 1");
});

test("coupure ou erreur 503 passagère : relance après une courte pause", async () => {
  assert.equal((await avecRelance(serveur("coupure", { status: 200 }).demande, DELAIS)).status, 200);
  assert.equal((await avecRelance(serveur({ status: 503 }, { status: 200 }).demande, DELAIS)).status, 200);
});

test("panne durable : deux demandes au plus, puis l'erreur", async () => {
  const s = serveur({ status: 500 });
  assert.equal((await avecRelance(s.demande, DELAIS)).status, 500);
  const c = serveur("coupure");
  await assert.rejects(avecRelance(c.demande, DELAIS), /Failed to fetch/);
  await attendre(60);
  assert.deepEqual([s.etat.demandes, c.etat.demandes], [2, 2]);
});

test("hors ligne : échec immédiat, sans relance", async () => {
  const s = serveur("coupure");
  await assert.rejects(avecRelance(s.demande, DELAIS, () => false), /Failed to fetch/);
  assert.equal(s.etat.demandes, 1);
});

test("jamais de réponse : délai maximal respecté", async () => {
  const debut = Date.now();
  await assert.rejects(avecRelance(serveur("perdue").demande, DELAIS), { name: "TimeoutError" });
  assert.ok(Date.now() - debut < 260);
});

test("une demande refusée (400) n'est pas relancée", async () => {
  const s = serveur({ status: 400 });
  assert.equal((await avecRelance(s.demande, DELAIS)).status, 400);
  assert.equal(s.etat.demandes, 1);
});

test("seules les lectures sont relancées, jamais les écritures", () => {
  const u = "https://x.supabase.co/rest/v1";
  assert.equal(estLecture(`${u}/rpc/get_product`, "POST"), true);
  assert.equal(estLecture(`${u}/passports?id=eq.1`), true);
  for (const chemin of ["events", "product_reports", "product_submissions", "contact_messages", "rpc/autre_fonction"]) assert.equal(estLecture(`${u}/${chemin}`, "POST"), false);
});
