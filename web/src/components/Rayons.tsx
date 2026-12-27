// Tableau des études, carte « Par marque et par type » : ce que les visiteurs regardent, rayon par rayon.

import { useState } from "react";
import { nombre, type Etudes } from "../lib/etudesCalc";
import { regrouper, SEUIL_AFFICHAGE } from "../lib/rayons";
import { Fiabilite } from "./Graphiques";

const part = (v: number | null) => (v === null ? "—" : `${v} %`);

export function ParRayon({ e }: { e: Etudes }) {
  const [tri, setTri] = useState<"type" | "marque">("type");
  const [accord, setAccord] = useState(false);
  const rayons = accord ? e.rayons_accord : e.rayons;
  const groupes = rayons ? regrouper(rayons.lignes, (l) => l[tri]) : [];
  return (
    <section className="card et-carte et-large" aria-labelledby="et-rayons">
      <div className="et-tete">
        <h2 id="et-rayons">Par marque et par type</h2>
        {rayons && <Fiabilite n={rayons.vues} proportion={false} />}
      </div>
      <p className="et-sous">
        Fiches vues, reliées au registre officiel. Les pourcentages apparaissent à partir de {SEUIL_AFFICHAGE} vues.
        {rayons ? ` ${nombre(rayons.vues_accord)} vue${rayons.vues_accord < 2 ? "" : "s"} avec l'accord du visiteur : seules celles-là peuvent entrer dans une étude vendue.` : ""}
      </p>
      <div className="et-filtres">
        <div className="segmented et-tri" role="group" aria-label="Regrouper">
          {(["type", "marque"] as const).map((c) => (
            <button key={c} type="button" className={c === tri ? "seg seg-on" : "seg"} aria-pressed={c === tri} onClick={() => setTri(c)}>
              {c === "type" ? "Par type" : "Par marque"}
            </button>
          ))}
        </div>
        <label className="check-row">
          <input type="checkbox" checked={accord} onChange={(ev) => setAccord(ev.target.checked)} /> Avec accord seulement
        </label>
      </div>
      {!rayons && <p className="et-vide">Cette partie demande la dernière version du serveur.</p>}
      {rayons && groupes.length === 0 && <p className="et-vide">{accord ? "Aucune vue avec accord sur cette période." : "Aucune fiche vue sur cette période."}</p>}
      {groupes.length > 0 && (
        <div className="et-table-scroll" tabIndex={0} role="region" aria-label="Fiches vues par marque et par type">
          <table className="et-table et-rayons">
            <caption className="et-sr">Fiches vues {tri === "type" ? "par type de vêtement" : "par marque"}</caption>
            <thead>
              <tr>
                <th scope="col">{tri === "type" ? "Type de vêtement" : "Marque"}</th>
                <th scope="col" className="num">
                  Vues
                </th>
                <th scope="col" className="num">
                  Regardent une alternative
                </th>
                <th scope="col" className="num">
                  Ouvrent le détail
                </th>
              </tr>
            </thead>
            <tbody>
              {groupes.slice(0, 20).map((g) => (
                <tr key={g.cle}>
                  <td>{g.cle}</td>
                  <td className="num">{nombre(g.vues)}</td>
                  <td className="num">{part(g.alternatives)}</td>
                  <td className="num">{part(g.detail)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {groupes.length > 20 && <p className="et-sous">Les 20 premiers sur {nombre(groupes.length)}.</p>}
    </section>
  );
}
