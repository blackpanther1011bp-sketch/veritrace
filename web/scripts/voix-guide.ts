// La liste de ce que le guide peut dire : node scripts/voix-guide.ts marques.json > textes.json, puis scripts/voix-guide.py l'enregistre.
import { readFileSync, writeFileSync } from "node:fs";
import { empreinte, tous } from "../src/guide/enregistres.ts";

const [marques, sortie] = process.argv.slice(2);
const noms = JSON.parse(readFileSync(marques, "utf8")) as string[];
writeFileSync(sortie, JSON.stringify(Object.fromEntries(["homme", "femme"].map((s) => [s, Object.fromEntries(tous(noms, s).map((t) => [empreinte(t), t]))]))));
