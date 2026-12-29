import assert from "node:assert/strict";
import { test } from "node:test";
import { type Encart, ENCARTS, encartDuMoment } from "./encarts.ts";

const base: Encart = { ...ENCARTS[0], exemple: false, lien: "https://exemple.fr" };
const jour = (s: string) => new Date(`${s}T12:00:00Z`);

test("encart : un vêtement noté C, D ou E n'est jamais montré, même payé", () => {
  for (const grade of ["C", "D", "E"] as const) assert.equal(encartDuMoment([{ ...base, grade }]), null);
  for (const grade of ["A", "B"] as const) assert.equal(encartDuMoment([{ ...base, grade }])?.grade, grade);
});

test("encart : seulement entre le premier et le dernier jour payés", () => {
  const e = [{ ...base, debut: "2027-08-01", fin: "2027-08-31" }];
  assert.equal(encartDuMoment(e, jour("2027-07-31")), null);
  assert.ok(encartDuMoment(e, jour("2027-08-01")));
  assert.ok(encartDuMoment(e, jour("2027-08-31")));
  assert.equal(encartDuMoment(e, jour("2027-09-01")), null);
});

test("encart : l'exemple laisse sa place dès qu'une vraie marque paie", () => {
  assert.equal(encartDuMoment()?.id, "exemple");
  assert.equal(encartDuMoment([...ENCARTS, { ...base, id: "vraie" }])?.id, "vraie");
});

test("encart : trois marques ont la même part de la journée", () => {
  const liste = ["a", "b", "c"].map((id) => ({ ...base, id }));
  const vues: Record<string, number> = {};
  for (let h = 0; h < 24; h++) {
    const id = encartDuMoment(liste, new Date(Date.UTC(2027, 7, 1, h)))!.id;
    vues[id] = (vues[id] ?? 0) + 1;
  }
  assert.deepEqual(vues, { a: 8, b: 8, c: 8 });
});
